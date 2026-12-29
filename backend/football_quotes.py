"""Bounded pre-match recovery for confirmed football fixtures lacking odds."""
import logging
import math
import os
import re
from datetime import datetime, timedelta, timezone

import httpx

import odds_service as odds
import stats_service as stats

log = logging.getLogger("winpulse.football_quotes")


def _team(value):
    # The two feeds can differ on club suffixes. Never use substring/fuzzy matching.
    key = odds._normalize_team_name(value)
    return {"alahlisaudifc": "alahli", "alnassrclub": "alnassr",
            "alnassrfc": "alnassr", "alnassrriyadh": "alnassr", "alahlijeddah": "alahli"}.get(key, key)


def _fixture_id(match, fixtures):
    kickoff = odds._result_dt(match["commence_time"])
    home, away = (_team(match[side + "_team"]) for side in ("home", "away"))
    if not home or not away or home == away:
        return None
    ids = set()
    for row in fixtures or ():
        fixture, teams = row.get("fixture") or {}, row.get("teams") or {}
        if (fixture.get("status") or {}).get("short") != "NS" or odds._result_dt(fixture.get("date")) != kickoff:
            continue
        if "saudi" in match["sport_key"] and (row.get("league") or {}).get("country") != "Saudi-Arabia":
            continue
        if (_team((teams.get("home") or {}).get("name")), _team((teams.get("away") or {}).get("name"))) == (home, away):
            ids.add(fixture.get("id"))
    return next(iter(ids)) if len(ids) == 1 else None


def _price(raw):
    try:
        price = float(raw)
        return price if math.isfinite(price) and price > 1 else None
    except (ValueError, TypeError):
        return None


def _sports_quotes(match, fixture_id, rows, now):
    """Only paired 90-minute lines, with the provider's original update time."""
    books = []
    for row in rows or ():
        fixture = row.get("fixture") or {}
        updated = odds._result_dt(row.get("update"))
        if (fixture.get("id") != fixture_id or not updated or not now - timedelta(hours=12) <= updated <= now
                or odds._result_dt(fixture.get("date")) != odds._result_dt(match["commence_time"])):
            continue
        for book in row.get("bookmakers") or ():
            if not book.get("name"):
                continue
            markets = []
            for bet in book.get("bets") or ():
                name = bet.get("name")
                if name not in ("Match Winner", "Both Teams Score", "Goals Over/Under"):
                    continue
                values = {}
                for item in bet.get("values") or []:
                    label = item.get("value")
                    price = _price(item.get("odd"))
                    values[label] = price if label not in values or values[label] == price else None
                if name == "Goals Over/Under":
                    # Preserve each complete full-time line on the original feed.
                    # Never infer the missing side or combine different thresholds.
                    outcomes = []
                    for point in (0.5, 1.5, 2.5, 3.5, 4.5, 5.5):
                        if all(values.get(f"{side} {point}") for side in ("Over", "Under")):
                            outcomes.extend({"name":side, "price":values[f"{side} {point}"], "point":point}
                                            for side in ("Over", "Under"))
                    if outcomes:
                        markets.append({"key":"totals", "outcomes":outcomes, "last_update":updated.isoformat()})
                    continue
                if name == "Match Winner":
                    key, labels = "h2h", {"Home": match["home_team"], "Draw": "Draw", "Away": match["away_team"]}
                else:
                    key, labels = "btts", {"Yes": "Yes", "No": "No"}
                if all(values.get(label) for label in labels):
                    outcomes = [{"name": title, "price": values[label]}
                                for label, title in labels.items()]
                    markets.append({"key": key, "outcomes": outcomes, "last_update": updated.isoformat()})
            if markets:
                books.append({"key": odds._normalize_bookmaker_key(book["name"]), "title": book["name"],
                              "markets": markets, "last_update": updated.isoformat()})
    return books


async def _fallback(db, match, now):
    # Share API-Sports limits, backoff and counters with the existing stats jobs.
    day = odds._result_dt(match["commence_time"]).astimezone(timezone.utc).date().isoformat()
    fixtures = await stats._as_request(db, "football", "/fixtures", {"date": day})
    fixture_id = _fixture_id(match, fixtures)
    if not fixture_id:
        log.warning("Football quotes %s: API-Sports fixtures=%s, no unique scheduled match",
                    match["id"], len(fixtures) if fixtures is not None else "unavailable")
        return []
    rows = await stats._as_request(db, "football", "/odds", {"fixture": fixture_id})
    books = _sports_quotes(match, fixture_id, rows, now)
    log.warning("Football quotes %s: API-Sports books=%d", match["id"], len(books))
    return books


async def _retry_batch(db, candidates):
    if not odds.ODDS_API_IO_KEY or int(os.getenv("ODDS_API_IO_MAX_CALLS", "92")) <= 0:
        return {}
    events = [{"id": match["id"][5:], "home": match["home_team"], "away": match["away_team"],
               "date": match["commence_time"]} for _, _, match in candidates]
    try:
        async with httpx.AsyncClient(timeout=12) as client:
            books = await odds._oaio_selected_bookmakers(client, db, purpose="repair")
            prices = await odds._secondary_prices(db, client, events, books, purpose="repair", all_markets=True)
    except Exception as exc:
        log.info("Secondary recovery deferred (%s)", type(exc).__name__)
        return {}
    result = {}
    for event in events:
        raw = odds._confirmed_prices(event, prices)
        if raw:
            converted = odds._convert_odds_api_io_event(raw, raw)
            result["oaio-" + event["id"]] = (converted or {}).get("bookmakers", [])
    return result


async def recover_football_quotes(db):
    now = datetime.now(timezone.utc)
    cache = await db.odds_cache.find_one({"_id": "all_matches"}, {"data": 1, "updated_at": 1, "montante_quotes_updated_at": 1}) or {}
    candidates = []
    for index, match in enumerate(cache.get("data") or []):
        kickoff = odds._result_dt(match.get("commence_time"))
        if (match.get("schedule_only") and not match.get("bookmakers") and re.fullmatch(r"oaio-\d+", str(match.get("id")))
                and str(match.get("sport_key")).startswith("soccer_") and kickoff
                and now + timedelta(minutes=2) < kickoff <= now + timedelta(hours=36)):
            candidates.append((kickoff, index, match))
    if not candidates:
        return []
    # Preserve urgent coverage and rotate the remaining slots on each half hour.
    ordered = sorted(candidates)
    urgent = [row for row in ordered if row[0] <= now + timedelta(hours=8)]
    later = ordered[len(urgent):]
    room = max(0, 10 - len(urgent))
    offset = (int(now.timestamp()) // 1800 * room) % max(1, len(later))
    candidates = urgent[:10] + (later[offset:] + later[:offset])[:room]
    prices = await _retry_batch(db, candidates)
    changes, recovered = {}, []
    for pos, (kickoff, index, match) in enumerate(candidates):
        try:
            books = prices.get(match["id"], [])
            source = "odds-api.io"
            if not books and pos == 0 and urgent and stats.API_SPORTS_KEY:
                books = await _fallback(db, match, now)
                source = "API-Sports"
            if not books or kickoff <= datetime.now(timezone.utc):
                continue
            enriched = {**match, "bookmakers": books, "quote_source": source}
            enriched.pop("schedule_only", None)
            odds._annotate_bookmakers([enriched])
            recovered.append(enriched)
            changes[f"data.{index}"] = enriched
        except Exception as exc:
            log.warning("Football quotes %s failed (%s)", match["id"], type(exc).__name__)
    if not recovered:
        return []
    # Keep other sports and concurrent refreshes intact. No upsert or full-cache overwrite.
    changes["montante_quotes_updated_at"] = datetime.now(timezone.utc).isoformat()
    result = await db.odds_cache.update_one({"_id": "all_matches", "updated_at": cache.get("updated_at"),
                                            "montante_quotes_updated_at": cache.get("montante_quotes_updated_at")},
                                            {"$set": changes})
    if not result.modified_count:
        return []
    log.warning("Football quotes restored for %s", [m["id"] for m in recovered])
    return recovered

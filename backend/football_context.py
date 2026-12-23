"""Pre-match football data. Only the scheduled worker talks to the feed."""
import asyncio
import logging
import os
from collections import Counter
from datetime import datetime, timedelta, timezone

import httpx

log = logging.getLogger("winpulse.football")
SIDES = ("home", "away")
FIELDS = ("id", "sport_key", "commence_time", "home_team", "away_team")
ALIASES = {"alahlisaudi": "alahlijeddah", "alnassrclub": "alnassr",
           "olympiakospiraeus": "olympiacos", "olympiakos": "olympiacos"}
STATE = "football_context_v2"


def utcnow():
    return datetime.now(timezone.utc)


def timestamp(value):
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt.astimezone(timezone.utc) if dt.tzinfo else None
    except (ValueError, OverflowError):
        return None


def identity(row):
    from stats_service import entity_name
    names = [entity_name(row.get(side + "_team") or "", "football") for side in SIDES]
    return tuple(ALIASES.get(name, name) for name in names)


def pair_events(matches, events):
    index = {}
    for event in events:
        if not isinstance(event, dict):
            continue
        if (event.get("status") not in ("upcoming", "notstarted") or event.get("replaced_by")
                or not event.get("id") or not timestamp(event.get("event_date"))
                or not all(event.get(side + "_team_id") for side in SIDES)
                or event["home_team_id"] == event["away_team_id"]):
            continue
        index.setdefault(identity(event), {})[event["id"]] = event
    for match in matches:
        names = identity(match)
        kickoff = timestamp(match["commence_time"])
        if not kickoff or not all(names) or names[0] == names[1]:
            continue
        candidates = [e for e in index.get(names, {}).values()
                      if abs(timestamp(e["event_date"]) - kickoff) <= timedelta(minutes=5)]
        if len(candidates) == 1:
            yield match, candidates[0]


def form(payload, team_id, now):
    if not payload or payload.get("team_id") != team_id:
        return None
    last = timestamp(payload.get("to_date"))
    row = payload.get("overall") or {}
    fields = ("matches", "won", "drawn", "lost", "goals_for", "goals_against")
    if (not last or not now - timedelta(days=120) < last < now
            or not all(type(row.get(k)) is int and row[k] >= 0 for k in fields)):
        return None
    n = row["matches"]
    if not 1 <= n <= 10 or row["won"] + row["drawn"] + row["lost"] != n:
        return None
    out = {k: row[k] for k in fields}
    out["last"] = last.isoformat()
    for key in ("total_shots", "shots_on_target", "corner_kicks", "ball_possession"):
        metric = (row.get("stats") or {}).get(key) or {}
        value, count = metric.get("average"), metric.get("matches")
        if (type(count) is int and 3 <= count <= n and type(value) in (float, int)
                and 0 <= value <= 100):
            out[key] = {"average": round(value, 2), "matches": count}
    return out


def squad(payload, event, now):
    if not payload or payload.get("event_id") != event["id"]:
        return None
    updated = timestamp(payload.get("updated_at"))
    if payload.get("updated_at") and not updated:
        return None
    if updated and not now - timedelta(hours=48) <= updated <= now + timedelta(minutes=1):
        return None
    sides = payload.get("lineups") or {}
    confirmed = payload.get("lineup_status") == "confirmed"
    result = {"checked_at": now.isoformat(), "source": "Bzzoiro"}
    for side in SIDES:
        team = sides.get(side) or {}
        if team and team.get("team_id") != event[side + "_team_id"]:
            return None
        starters = {p["id"]: p["name"][:80] for p in (team.get("players") or [])
                    if isinstance(p, dict) and p.get("id") and p.get("name")} if confirmed else {}
        reports = {}
        for player in (payload.get("unavailable_players") or {}).get(side) or []:
            if not isinstance(player, dict):
                continue
            status = player.get("status")
            if (player.get("id") and player["id"] not in starters and player.get("name")
                    and status in ("injured", "suspended", "doubtful")):
                reports[player["id"]] = {"name": player["name"][:80], "status": status}
        result[side] = {"reports": list(reports.values())[:30],
                        "starters": list(starters.values()) if len(starters) == 11 else []}
    return result if any(result[s]["reports"] or result[s]["starters"] for s in SIDES) else None


def signature(match):
    return {k: match.get(k) for k in FIELDS}


async def read_context(db, match):
    now = utcnow()
    kickoff = timestamp(match.get("commence_time"))
    if not kickoff or kickoff <= now:
        return None
    doc = await db.football_context.find_one({"_id": str(match.get("id")), "match": signature(match)})
    if not doc:
        return None
    result = {}
    squad_hours = 3 if kickoff - now <= timedelta(days=1) else 12
    for field, hours in (("form", 24), ("squad", squad_hours)):
        block = doc.get(field) or {}
        at = timestamp(block.get("checked_at"))
        if at and now - timedelta(hours=hours) < at <= now:
            result[field] = block
    return result or None


class FeedPaused(Exception):
    pass


async def refresh(db):
    token = os.environ.get("BSD_API_KEY", "").strip()
    now = utcnow()
    if not token:
        return
    state = await db.enrichment_state.find_one({"_id": STATE}) or {}
    if (timestamp(state.get("retry_at")) or now) > now:
        return
    projection = {"data." + k: 1 for k in FIELDS}
    cache = await db.odds_cache.find_one({"_id": "all_matches"}, projection) or {}
    matches = [m for m in cache.get("data", []) if m.get("id") and
               str(m.get("sport_key")).startswith("soccer_") and
               now < (timestamp(m.get("commence_time")) or now) < now + timedelta(days=7)]
    if not matches:
        return
    await db.football_context.delete_many({"expires_at": {"$lt": now}})
    docs = {d["_id"]: d async for d in db.football_context.find({}, {"match": 1, "retry_at": 1})}
    due = []
    for m in matches:
        prior = docs.get(str(m["id"]), {})
        if signature(m) != prior.get("match") or (timestamp(prior.get("retry_at")) or now) <= now:
            due.append(m)
    if not due:
        return
    due.sort(key=lambda m: timestamp(m["commence_time"]))
    # Reserve a maximum of 48 calls/run, including failed attempts and redeploys.
    quota = await db.enrichment_state.find_one_and_update(
        {"_id": STATE + "_budget_" + now.date().isoformat()}, {"$inc": {"reserved": 48}}, upsert=True)
    if quota and quota.get("reserved", 0) + 48 > 4800:
        return
    counts = Counter()
    retry = now + timedelta(minutes=12)
    async with httpx.AsyncClient(base_url="https://sports.bzzoiro.com/api/v2/",
                                 headers={"Authorization": "Token " + token}, timeout=6) as client:
        async def get(path, **params):
            nonlocal retry
            if counts["calls"] >= 48:
                raise FeedPaused
            counts["calls"] += 1
            await asyncio.sleep(.2)
            try:
                response = await client.get(path, params=params)
                code = response.status_code
                counts[str(code)] += 1
                if code in (401, 403, 429) or code >= 500:
                    seconds = response.headers.get("retry-after", "")
                    retry = utcnow() + timedelta(seconds=max(21600 if code in (401, 403) else 1800,
                        min(86400, int(seconds)) if seconds.isdigit() else 0))
                    raise FeedPaused
                data = response.json() if code == 200 else None
                return data if isinstance(data, dict) else None
            except (httpx.HTTPError, ValueError):
                counts["errors"] += 1
                if counts["errors"] >= 3:
                    raise FeedPaused
                return None

        try:
            days = sorted({timestamp(m["commence_time"]).date() for m in due})
            # Always check the nearest day and rotate the look-ahead window.
            if len(days) > 2:
                days = [days[0], days[1 + state.get("cycle", 0) % (len(days) - 1)]]
            events = []
            for day in days:
                for offset in range(0, 600, 200):
                    page = await get("events/", date_from=day.isoformat(), date_to=day.isoformat(),
                                     limit=200, offset=offset)
                    if not page or not page.get("results"):
                        break
                    events.extend(page["results"])
                    if offset + len(page["results"]) >= page.get("count", 0):
                        break
            pairs = list(pair_events(due, events))
            counts.update(events=len(events), paired=len(pairs), due=len(due))
            for match, event in pairs[:14]:
                try:
                    await store_match(db, match, event, get, docs, counts)
                except (KeyError, ValueError, TypeError, AttributeError):
                    counts["invalid"] += 1
        except FeedPaused:
            counts["paused"] += 1
        finally:
            log.warning("Football form feed %s", dict(counts))
            await db.enrichment_state.update_one({"_id": STATE}, {"$inc": {"cycle": 1}, "$set": {
                "counts": dict(counts), "checked_at": now.isoformat(), "retry_at": retry.isoformat()}}, upsert=True)


async def store_match(db, match, event, get, docs, counts):
    kickoff = timestamp(match["commence_time"])
    checked = utcnow()
    if min(timestamp(event["event_date"]), kickoff) <= checked:
        return
    remaining = kickoff - checked
    minutes = 14 if remaining < timedelta(hours=2) else 110 if remaining < timedelta(days=1) else 480
    changes = {"match": signature(match), "expires_at": kickoff,
               "retry_at": (checked + timedelta(minutes=minutes)).isoformat()}
    previous = docs.get(str(match["id"]), {})
    clear = set()
    if previous.get("match") != signature(match):
        clear.update(("form", "squad"))
    raw = await get(f"events/{event['id']}/lineups/")
    lineup = squad(raw, event, utcnow())
    if lineup:
        changes["squad"] = lineup
        counts["reports"] += sum(len(lineup[s]["reports"]) for s in SIDES)
        counts["elevens"] += sum(bool(lineup[s]["starters"]) for s in SIDES)
    elif raw and raw.get("event_id") == event["id"]:
        clear.add("squad")
    forms = {}
    for side in SIDES:
        tid = event[side + "_team_id"]
        data = await get(f"teams/{tid}/form/", last=10, date_to=checked.isoformat())
        forms[side] = form(data, tid, checked)
    if all(forms.values()):
        changes["form"] = {**forms, "source": "Bzzoiro", "checked_at": checked.isoformat()}
        counts["forms"] += 1
    if utcnow() < min(timestamp(event["event_date"]), kickoff):
        update = {"$set": changes}
        if clear - changes.keys():
            update["$unset"] = {k: "" for k in clear - changes.keys()}
        await db.football_context.update_one({"_id": str(match["id"])}, update, upsert=True)


def api_sports_reports(rows, mapping, now):
    """Keep availability only. Never persist medical reasons or profile photos."""
    out = {"source": "API-Football", "checked_at": now.isoformat(),
           "fixture_id": mapping["fixture_id"]}
    for side in SIDES:
        reports = {}
        for row in rows:
            fixture = row.get("fixture") or {}
            team = row.get("team") or {}
            player = row.get("player") or {}
            if (fixture.get("id") != mapping["fixture_id"] or team.get("id") != mapping[side + "_id"]
                    or not player.get("id") or not player.get("name")):
                continue
            status = {"Questionable": "doubtful", "Missing Fixture": "unavailable"}.get(player.get("type"))
            if status:
                reports[player["id"]] = {"name": player["name"][:80], "status": status}
        out[side] = {"reports": list(reports.values())[:30], "starters": []}
    return out

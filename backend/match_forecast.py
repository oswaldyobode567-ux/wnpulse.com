"""Public pre-match projections. Never feed these back into pricing or settlement."""
import logging
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from statistics import median


def timestamp(raw):
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def upcoming(match, now):
    start = timestamp(match.get("commence_time"))
    return (start and start > now and not any(match.get(k) for k in
            ("completed", "is_live", "is_finished", "archived", "cancelled", "postponed")))


def best_outcome(match, values, source, analysis=()):
    if not values or len(values) not in (2, 3) or any(
            type(n) not in (int, float) or not 0 <= n <= 100 for n in values
    ) or abs(sum(values)-100) > .02:
        return None
    # Compare a fixed set of meaningful scenarios. Do not maximize over
    # arbitrary alternative handicaps, near-certain team totals or push lines.
    sides = ("home", "draw", "away") if len(values) == 3 else ("home", "away")
    options = [(n, "h2h", side) for side, n in zip(sides, values)]
    if str(match.get("sport_key")).startswith("soccer_") and len(values) == 3:
        home, draw, away = values
        options.extend([(home + draw, "double_chance", "1X"), (away + draw, "double_chance", "X2")])
        for row in analysis:
            key, side = row.get("market"), row.get("pick_raw")
            if not ((key == "btts" and side in ("Yes", "No")) or
                    (key == "totals" and row.get("pick_point") == 2.5 and side in ("Over", "Under"))):
                continue
            n = row.get("estimated_win_probability")
            if type(n) in (float, int) and 0 < n < 100 and row.get("push_probability") == 0:
                options.append((n, key, side))
    n, key, side = max(options, key=lambda item: item[0])
    if not 0 < n < 100:
        return None
    result = dict(market=key, side=side, probability=round(n, 2), source=source)
    if key == "totals":
        result["point"] = 2.5
    return result


def consensus(match, now):
    """Remove margin per complete book, keeping two- and three-way markets separate."""
    teams = [match["home_team"], match["away_team"]]
    groups = {2: {}, 3: {}}
    for book in match.get("bookmakers") or []:
        name = book.get("key")
        if not name or book.get("synthetic"):
            continue
        for line in book.get("markets") or []:
            if line.get("key") != "h2h" or line.get("synthetic"):
                continue
            rows = line.get("outcomes") or []
            if len(rows) not in groups:
                continue
            labels = teams if len(rows) == 2 else [teams[0], "Draw", teams[1]]
            if len(rows) == 2 and str(match.get("sport_key")).startswith("soccer_"):
                continue
            prices = {}
            for row in rows:
                t = timestamp(row.get("_quote_updated_at") or line.get("last_update") or book.get("last_update"))
                price = row.get("price")
                if (not t or not timedelta(0) <= now-t <= timedelta(hours=6)
                        or type(price) not in (int, float) or not 1 < price < 1000):
                    break
                prices[row.get("name")] = 1 / price
            total = sum(prices.values())
            if set(prices) == set(labels) and .95 <= total <= 1.30:
                groups[len(rows)][name] = [prices[k]/total for k in labels]
    books = max(groups.values(), key=len)
    if len(books) < 2:
        return None
    weights = [median(column) for column in zip(*books.values())]
    forecast = best_outcome(match, [100*w/sum(weights) for w in weights], "market")
    if forecast:
        forecast["sample"] = len(books)
    return forecast


def recent_finals(data, now):
    leagues = defaultdict(list)
    seen = set()
    for row in data.values() if isinstance(data, dict) else ():
        if not isinstance(row, dict) or str(row.get("status")).lower() not in ("settled","finished","completed","ended"):
            continue
        when = timestamp(row.get("commence_time"))
        if not when or not now-timedelta(days=90) <= when < now:
            continue
        h, a = row.get("home_score"), row.get("away_score")
        if any(type(n) != int or n < 0 for n in (h, a)):
            continue
        home, away = (str(row.get(k) or "").strip().casefold() for k in ("home_team","away_team"))
        league = (row.get("sport"), row.get("sport_title"))
        if not all(isinstance(part, str) and part for part in league):
            continue
        identity = (league, when.date(), home, away)
        if not home or not away or home == away or identity in seen:
            continue
        seen.add(identity)
        leagues[league].append((when, home, away, h, a))
    for games in leagues.values():
        games.sort(reverse=True)
    return leagues


def form(match, leagues):
    sport = {"icehockey":"ice-hockey", "basketball":"basketball", "soccer":"football"}.get(
        str(match.get("sport_key")).split("_")[0])
    games = leagues.get((sport, match.get("sport_title")), [])
    # Estimate non-loss in football, outright wins for completed two-way games.
    if sport != "football":
        games = [g for g in games if g[3] != g[4]]
    if len(games) < 6:
        return None
    home, away = (match[k].strip().casefold() for k in ("home_team","away_team"))
    draws = sum(x == y for _, _, _, x, y in games)
    # Smooth league rate, then shrink each team's recent form toward that rate.
    baseline = (1 + sum(x > y for _, _, _, x, y in games)) / (2 + len(games) - draws)
    def record(team):
        return [(x > y if team == h else y > x) for _, h, a, x, y in games
                if team in (h, a) and x != y][:10]
    left, right = record(home), record(away)
    n = len(left) + len(right)
    p = (sum(left) + len(right) - sum(right) + 10 * baseline) / (n + 10)
    draw = (draws + 1)/(len(games) + 3) if sport == "football" else 0
    values = [100*p*(1-draw), 100*(1-p)*(1-draw)]
    if sport == "football":
        values.insert(1, 100*draw)
    forecast = best_outcome(match, values, "form" if n else "league")
    if forecast:
        forecast["sample"] = len(games)
    return forecast


def build(matches, predictions, outlook, finals, now):
    by_id = {p["match_id"]: p for p in predictions if p.get("match_id")}
    leagues = recent_finals(finals, now)
    forecasts = {}
    for match in matches:
        key = match.get("id")
        pred = by_id.get(key, {})
        if (not key or not upcoming(match, now) or pred.get("pick") or pred.get("locked")
                or pred.get("is_live") or pred.get("is_finished")
                or not match.get("home_team") or not match.get("away_team")):
            continue
        try:
            analysis = (pred.get("multi_market") or {}).get("analysis") or []
            forecast = (best_outcome(match, outlook(pred), "model", analysis)
                        or consensus(match, now) or form(match, leagues))
        except (ValueError, KeyError, TypeError, AttributeError):
            logging.getLogger("winpulse.stats").warning("Invalid forecast data for %s", key)
            continue
        if forecast:
            forecasts[key] = forecast
    return forecasts


def attach(pred, match, snapshot, now):
    forecast = snapshot.get("forecasts", {}).get(match.get("id"))
    if (forecast and not pred.get("locked") and not pred.get("pick") and not pred.get("has_prediction")
            and not pred.get("is_live") and not pred.get("is_finished") and upcoming(match, now)):
        pred.update(forecast=forecast, analysis_status="forecast")
    return pred

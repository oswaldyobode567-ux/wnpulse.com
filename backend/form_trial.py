"""Form-based estimates. No selections or odds are written to the catalogue."""
import math
from statistics import mean
from datetime import timedelta

from football_context import signature, timestamp

PROTOCOL = "football-bsd-form-1x2-v1"


def score_grid(home, away):
    """Independent Poisson goals. Six prior games temper small samples."""
    def rate(attack, defense, prior):
        total = attack["goals_for"] + defense["goals_against"]
        n = attack["matches"] + defense["matches"]
        return min(4.0, (total + 6 * 1.35) / (n + 6) * prior / 1.35)

    def poisson(mu):
        p = [math.exp(-mu)]
        for i in range(1, 21):
            p.append(p[-1] * mu / i)
        return p

    home_mean, away_mean = rate(home, away, 1.50), rate(away, home, 1.20)
    left, right = poisson(home_mean), poisson(away_mean)
    norm = sum(left) * sum(right)
    grid = [(h, a, first * second / norm) for h, first in enumerate(left) for a, second in enumerate(right)]
    return grid, home_mean, away_mean


def forecast(home, away):
    grid, _, _ = score_grid(home, away)
    probs = [0., 0., 0.]
    for h, a, p in grid:
        probs[0 if h > a else 1 if h == a else 2] += p
    return probs


def brier(probs, outcome):
    return sum((p - int(i == outcome)) ** 2 for i, p in enumerate(probs))


def market(match, now):
    from prediction_engine import _filtered_bookmakers, _fresh_football_quotes
    names = (match["home_team"], "Draw", match["away_team"])
    samples = []
    for book in _fresh_football_quotes({"bookmakers": _filtered_bookmakers(match)}, now):
        for row in book["markets"]:
            if row.get("key") != "h2h" or len(row["outcomes"]) != 3:
                continue
            prices = {o.get("name"): o.get("price") for o in row["outcomes"]}
            if not all(type(prices.get(k)) in (int, float) and 1 < prices[k] <= 1000 for k in names):
                continue
            odds = [1 / prices[k] for k in names]
            if 0.97 <= sum(odds) <= 1.20:
                samples.append([p / sum(odds) for p in odds])
                break
    if len(samples) >= 3:
        return [mean(col) for col in zip(*samples)]


def eligible_form(doc, now):
    data = doc.get("form") or {}
    checked = timestamp(data.get("checked_at"))
    if not checked or not now - timedelta(hours=24) < checked <= now:
        return None
    for side in ("home", "away"):
        row = data.get(side) or {}
        last = timestamp(row.get("last"))
        if row.get("matches", 0) < 6 or not last or not checked-timedelta(days=35) < last < checked:
            return None
    return data


def capture(match, doc, now):
    start = timestamp(match.get("commence_time"))
    if (not start or not now < start <= now + timedelta(hours=12) or doc.get("match") != signature(match)
            or match.get("is_live") or match.get("completed") or match.get("is_finished")):
        return None
    data = eligible_form(doc, now)
    if not data:
        return None
    baseline = market(match, now)
    if not baseline:
        return None
    model = forecast(data["home"], data["away"])
    # Fixed before any results. Reports are a subgroup for monitoring, not a goal penalty.
    squad = doc.get("squad") or {}
    when = timestamp(squad.get("checked_at"))
    reports = bool(when and now-timedelta(hours=3) < when <= now and
                   any((squad.get(s) or {}).get("reports") for s in ("home", "away")))
    return {"market": baseline, "form": model, "reports": reports,
            "blend": [0.8*m + 0.2*f for m, f in zip(baseline, model)]}


async def collect(db, matches, now, fixture_key):
    targets = {str(m["id"]): m for m in matches if m.get("id") and
               str(m.get("sport_key")).startswith("soccer_") and
               now < (timestamp(m.get("commence_time")) or now) <= now + timedelta(hours=12)}
    if not targets:
        return []
    rows = []
    async for doc in db.football_context.find({"_id": {"$in": list(targets)}}):
        match = targets[doc["_id"]]
        comparison = capture(match, doc, now)
        identity = fixture_key(match)
        if not comparison or not identity:
            continue
        rows.append({"_id": PROTOCOL + ":" + identity, "protocol": PROTOCOL,
                     "match_id": str(match["id"]), "sport_key": match["sport_key"],
                     "home_team": match["home_team"], "away_team": match["away_team"],
                     "commence_time": timestamp(match["commence_time"]).isoformat(),
                     "captured_at": now.isoformat(), "comparison": comparison, "state": "pending"})
        # Different immutable key so this observation never replaces the early snapshot.
        if timestamp(match["commence_time"]) <= now + timedelta(minutes=60):
            review = selection_review(doc, comparison, now)
            if not review["confirmed"] and timestamp(match["commence_time"]) > now + timedelta(minutes=20):
                continue  # wait for lineups, with a final window for missing data
            rows.append({**rows[-1], "_id": CLOSE_PROTOCOL + ":" + identity,
                         "protocol": CLOSE_PROTOCOL,
                         "comparison": {**comparison, "review": review, "reports": bool(review["reports"])}})
    return rows


def evaluate(comparison, home, away):
    outcome = 0 if home > away else 1 if home == away else 2
    return {key: brier(comparison[key], outcome) for key in ("market", "form", "blend")}


def summarize(rows):
    resolved = [r for r in rows if r.get("state") == "resolved" and r.get("evaluation")]
    def metrics(entries):
        return {key: round(mean(row["evaluation"][key] for row in entries), 5) if entries else None
                for key in ("market", "form", "blend")} | {"n": len(entries)}
    return {"tracked": len(rows), "all": metrics(resolved),
            "reported": metrics([r for r in resolved if r["comparison"]["reports"]])}


CLOSE_PROTOCOL = "football-bsd-lineups-1x2-v1"


def selection_review(doc, pair, now):
    """Predeclared screening rule. Availability can withhold an opinion, never change a score."""
    squad = doc.get("squad") or {}
    stamp = timestamp(squad.get("checked_at"))
    current = stamp and now-timedelta(minutes=75) < stamp <= now
    sides = [squad.get(s) or {} for s in ("home", "away")] if current else []
    confirmed = len(sides) == 2 and all(len(side.get("starters") or []) == 11 for side in sides)
    reports = sum(len(side.get("reports") or []) for side in sides)
    gap = max(abs(a-b) for a,b in zip(pair["form"], pair["market"]))
    def leader(vector):
        return vector.index(max(vector)) if vector.count(max(vector)) == 1 else None
    top = leader(pair["market"])
    agree = top is not None and top == leader(pair["form"])
    # These are trial thresholds, not a promise of performance.
    reason = ("disagreement" if not agree or gap > .10 else "lineups" if not confirmed
              else "availability" if reports else "aligned")
    return {"confirmed": confirmed, "reports": reports, "gap": round(100*gap, 1),
            "reason": reason, "retained": reason == "aligned"}


def comparison_panel(match, context, now):
    if not context:
        return None
    pair = capture(match, {**context, "match": signature(match)}, now)
    if not pair:
        return None
    return {**selection_review(context, pair, now),
            "checked_at": now.isoformat(),
            **{k: [round(x*100, 1) for x in pair[k]] for k in ("market", "form")}}


def closing_report(rows):
    report = summarize(rows)
    completed = [r for r in rows if r.get("state") == "resolved" and r.get("evaluation")]
    for field in ("confirmed", "retained"):
        selected = [r for r in completed if r["comparison"]["review"][field]]
        report[field] = summarize(selected)["all"]
    return report

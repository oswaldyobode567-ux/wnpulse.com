"""First pre-match projection per fixture and independent daily ticket ledger."""
from collections import defaultdict
from datetime import timedelta
from statistics import mean

from match_forecast import timestamp, upcoming
from prediction_engine import _score_market_mass

VERSION = "projection-1"
BANDS = (0, 60, 70, 75, 80, 85)
FIELDS = ("sport_key", "home_team", "away_team", "sport_title")


def records(matches, forecasts, now):
    result = {}
    for match in matches:
        key = match.get("id")
        f = forecasts.get(key)
        if not f or not upcoming(match, now):
            continue
        start = timestamp(match["commence_time"]).isoformat()
        identity = f"{VERSION}:{key}:{start}"
        result[identity] = dict({k: match.get(k) for k in FIELDS}, match_id=key, commence_time=start,
                                version=VERSION, forecast=dict(f), captured_at=now.isoformat(), result="pending")
    return result


def final(row, score, secondary):
    """Treat ambiguous settlement periods, conflicting teams and missing scores as unresolved."""
    start, captured = timestamp(row.get("commence_time")), timestamp(row.get("captured_at"))
    if not start or not captured or captured >= start:
        return None
    secondary_id = str(row["match_id"]).removeprefix("oaio-")
    raw = secondary.get(secondary_id) if str(row["match_id"]).startswith("oaio-") else None
    h, a = row["home_team"], row["away_team"]
    f = row["forecast"]
    if score and score.get("completed") is True and str(score.get("event_id")) == str(row["match_id"]):
        if score.get("sport_key") != row["sport_key"]:
            return None
        values = {s.get("name"):s.get("score") for s in score.get("scores") or []}
        pair = (values.get(h), values.get(a))
    elif raw and str(raw.get("status")).lower() in {"finished","settled","completed","ended"}:
        score = raw
        pair = (raw.get("home_score"), raw.get("away_score"))
    else:
        return None
    if (score.get("home_team") != h or score.get("away_team") != a
            or timestamp(score.get("commence_time")) != start):
        return None
    if f.get("regulation"):
        # A final score including overtime cannot resolve a regulation-only bet.
        return "ungraded"
    if not all(str(value).isascii() and str(value).isdigit() for value in pair):
        return None
    x, y = map(int, pair)
    if x == y and row["sport_key"].startswith(("basketball","icehockey","baseball","tennis","volleyball")):
        return None
    names = {"home":h, "away":a, "draw":"Draw"}
    mass = _score_market_mass([(x,y,1.)], f["market"], names.get(f["side"],f["side"]),
                              f.get("point"), names.get(f.get("team")), h, a)
    if mass is not None:
        return "won" if mass["win"] else "void" if mass["push"] else "lost"


async def settle(db, secondary, now):
    from pymongo import UpdateOne
    after = (now-timedelta(days=90)).isoformat()
    query = {"result":"pending", "commence_time":{"$gte":after,"$lt":now.isoformat()},
             "$or":[{"checked_at":{"$exists":False}},
                    {"checked_at":{"$lt":(now-timedelta(hours=2)).isoformat()}}]}
    rows = await db.projection_history.find(query).sort("checked_at",1).limit(500).to_list(length=500)
    # Include every saved window, including subsequent opportunities. Do not
    # let older tickets without confirmed scores starve the recent ones.
    tickets = await db.daily_selections.find({"result":"pending","captured_at":{"$gte":after}},
        {"legs":1,"leg_results":1,"captured_at":1}).to_list(length=None)
    ids = {row["match_id"] for row in rows}
    ids.update(leg["match_id"] for ticket in tickets for leg in ticket["legs"])
    if not ids:
        return
    scores = await db.scores_archive.find({"event_id":{"$in":list(ids)},"completed":True}).to_list(length=len(ids))
    indexed = {s["event_id"]:s for s in scores}
    def resolve(row):
        return final(row, indexed.get(row["match_id"]), secondary)
    ops = []
    for row in rows:
        result = resolve(row)
        values = {"checked_at":now.isoformat()}
        if result:
            values.update(result=result, resolved_at=now.isoformat())
        ops.append(UpdateOne({"_id":row["_id"],"result":"pending"},{"$set":values}))
    if ops:
        await db.projection_history.bulk_write(ops,ordered=False)
    for ticket in tickets:
        previous = ticket.get("leg_results") or []
        states = [resolve(dict(leg, captured_at=ticket["captured_at"])) or
                  (previous[i] if i < len(previous) else None)
                  for i,leg in enumerate(ticket["legs"])]
        result = ("lost" if "lost" in states else "pending" if None in states
                  else "won" if all(v=="won" for v in states) else "ungraded")
        if result == "pending" and any(states) and states != previous:
            await db.daily_selections.update_one({"_id":ticket["_id"], "result":"pending"},
                {"$set":{"leg_results":states}})
        elif result != "pending":
            await db.daily_selections.update_one({"_id":ticket["_id"],"result":"pending"},
                {"$set":{"result":result,"leg_results":states,"resolved_at":now.isoformat()}})


def summarize(rows):
    groups = defaultdict(list)
    for row in rows:
        f = row["forecast"]
        band = max(b for b in BANDS if b <= f["probability"])
        for axis, key in (("band",band),("source",f["source"]),("quality",f["quality"]),
                          ("sport",row["sport_key"].split("_")[0]),("market",f["market"])):
            groups[axis,key].append((f["probability"],row["result"]))
    report = defaultdict(list)
    for (axis,key), values in sorted(groups.items()):
        done = [(p,r) for p,r in values if r in ("won","lost")]
        won = sum(r=="won" for _,r in done)
        pending = sum(r=="pending" for _,r in values)
        report[axis].append(dict(key=key, won=won, lost=len(done)-won, pending=pending,
            excluded=len(values)-pending-len(done),
            predicted=round(mean(p for p,_ in done),1) if done else None,
            actual=round(100*won/len(done),1) if done else None,
            brier=round(mean((p/100-int(r=="won"))**2 for p,r in done),4) if done else None))
    return dict(report)

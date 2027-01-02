"""Model-based tickets with simultaneous, same-operator, exact-line prices."""
from collections import defaultdict
from datetime import timedelta, timezone
from itertools import combinations
from math import prod
from statistics import median

from football_context import signature
from match_forecast import timestamp, upcoming
from projection_review import FIELDS
import daily_review

ZONE = timezone(timedelta(hours=1))
MAX_AGE = timedelta(hours=3)
WINDOW = timedelta(hours=1)
MIN_LEG = 75
MIN_JOINT = .55
STRICT_AGE = timedelta(minutes=45)
TARGETS = {"1.5-2": .70, "2-3": .65, "3-4": .55}
SINGLE_MIN = 70
SOURCES = {"dixon_coles_pilot","recent_form_pilot","observed_score_scenarios_pilot",
           "observed_tennis_form_pilot","observed_volleyball_form_pilot"}


def squad_status(match, doc, now):
    if not str(match.get("sport_key")).startswith("soccer_"):
        return "unknown"
    if not doc or doc.get("match") != signature(match):
        return "unknown"
    squad = doc.get("squad") or {}
    stamp = timestamp(squad.get("checked_at"))
    if not stamp or not now-MAX_AGE <= stamp <= now:
        return "unknown"
    teams = [squad.get(s) or {} for s in ("home","away")]
    if any(t.get("reports") for t in teams):
        return "reported"
    return "confirmed" if all(len(t.get("starters") or []) == 11 for t in teams) else "unknown"


def contract(row):
    return (row.get("market"), row.get("pick_raw"), row.get("pick_point"), row.get("team"))


def prices(match, now, *, complete=False):
    index = defaultdict(dict)
    for book in match.get("bookmakers") or []:
        book_id = book.get("key")
        if not book_id or book.get("synthetic") or book.get("suspended"):
            continue
        for line in book.get("markets") or []:
            if line.get("synthetic") or line.get("suspended"):
                continue
            outcomes = line.get("outcomes") or []
            if line.get("key") == "h2h":
                expected = {match["home_team"], match["away_team"]}
                if match["sport_key"].startswith("soccer_"):
                    expected.add("Draw")
                if {o.get("name") for o in outcomes} != expected:
                    continue
            for outcome in outcomes:
                stamp = timestamp(outcome.get("_quote_updated_at",line.get("last_update") or book.get("last_update")))
                price = outcome.get("price")
                if (not stamp or not now-MAX_AGE <= stamp <= now or outcome.get("suspended")
                        or outcome.get("synthetic") or type(price) not in (int,float) or not 1 < price < (1000 if complete else 4)):
                    continue
                key = (line.get("key"),outcome.get("name"),outcome.get("point"),outcome.get("description"))
                entry = index[key].get(book_id)
                if not entry or stamp > entry[1]:
                    index[key][book_id] = (price,stamp,book.get("title") or book_id)
    return index


def consensus(match, key, index, now):
    """Remove margin within each book and exact line before taking the median."""
    market, raw, point, team = key
    home, away = match["home_team"], match["away_team"]
    if market in ("h2h","double_chance"):
        # The three double chances overlap. Derive them from mutually exclusive 1X2.
        sides = [home,away] + (["Draw"] if match["sport_key"].startswith("soccer_") else [])
        keys = [("h2h",side,None,None) for side in sides]
        if market == "double_chance":
            if len(keys) != 3:
                return {}
            chosen = {"1X":[0,2],"X2":[1,2],"12":[0,1]}[raw]
        else:
            chosen = [sides.index(raw)]
    else:
        if market == "spreads":
            other = (market,away if raw==home else home,-point,team)
        elif market == "btts":
            other = (market,"No" if raw=="Yes" else "Yes",point,team)
        else:
            other = (market,"Under" if raw=="Over" else "Over",point,team)
        keys, chosen = [key,other], [0]
    values = {}
    for book, quote in index.get(key,{}).items():
        rows = [index.get(k,{}).get(book) for k in keys]
        if not all(rows):
            continue
        stamps = [r[1] for r in rows]+[quote[1]]
        weights = [1/r[0] for r in rows]
        total = sum(weights)
        if not .98 <= total <= 1.25 or max(stamps)-min(stamps)>timedelta(minutes=10):
            continue
        values[book] = (100*sum(weights[i] for i in chosen)/total,min(stamps))
    fresh = {b:v for b,v in values.items() if v[1]>now-STRICT_AGE}
    sample = fresh if len(fresh)>=4 else values
    return dict(market_pct=round(median(v[0] for v in sample.values()),2) if len(sample)>=2 else None,
                market_books=len(sample), fresh_books=len(fresh),
                fresh_until=(sorted((v[1] for v in fresh.values()), reverse=True)[3]+STRICT_AGE).isoformat()
                    if len(fresh)>=4 else None)


def projection(match, row, minimum=MIN_LEG):
    key, raw, point, team = contract(row)
    # The engine tags ALL multi_market rows analysis_only to keep them out of
    # official results. Private tickets independently verify the exact current
    # contract and still require an available, priced selection.
    p = row.get("estimated_win_probability")
    if (type(p) not in (int,float) or not minimum <= p < 100
            or row.get("synthetic") or row.get("push_probability") != 0
            or row.get("probability_source") not in SOURCES or not row.get("selection_available")
            or row.get("quote_status") == "stale" or (row.get("evidence_team_games") or 0) < 6):
        return None
    names = {match["home_team"]:"home",match["away_team"]:"away"}
    f = dict(market=key,side=raw,source="model",probability=p)
    if key == "h2h" and raw in names and not match["sport_key"].startswith("americanfootball"):
        f["side"] = names[raw]
    elif key in ("spreads","totals","team_totals") and type(point) in (float,int) and point % 1 == .5:
        if key == "spreads" and raw in names:
            f["side"] = names[raw]
        elif key in ("totals","team_totals") and raw in ("Over","Under"):
            if key == "team_totals":
                if team not in names:
                    return None
                f["team"] = names[team]
        else:
            return None
        f["point"] = point
    elif not ((key=="btts" and raw in ("Yes","No")) or (key=="double_chance" and raw in ("1X","12","X2"))):
        return None
    return f


def shortlist(matches, inputs, docs, now, *, extended=False):
    day = now.astimezone(ZONE).date()
    models = {r["match_id"]:r.get("multi_market") or {} for r in inputs}
    by_book = defaultdict(list)
    stats = dict(matches=0, models=0, reports=0, confirmed=0, eligible=0, lines=0)
    for match in matches:
        start = timestamp(match.get("commence_time"))
        if not upcoming(match,now+timedelta(minutes=10)) or start.astimezone(ZONE).date()!=day:
            continue
        stats["matches"] += 1
        key = match["id"]
        model = models.get(key,{})
        if not model.get("analysis") or model.get("limited_sample") or (model.get("recent_evidence") or {}).get("cross_competition"):
            continue
        stats["models"] += 1
        squad = squad_status(match, docs.get(str(key)), now)
        if squad == "reported":
            stats["reports"] += 1
            continue
        stats["confirmed"] += int(squad=="confirmed")
        quotes = prices(match, now, complete=True)
        eligible = False
        for row in model["analysis"]:
            f = projection(match,row, SINGLE_MIN if extended else MIN_LEG)
            if not f or not row.get("pick"):
                continue
            stats["lines"] += 1
            books = quotes.get(contract(row),{})
            if len(books) < 2:
                continue
            p = f["probability"]
            typical = median(v[0] for v in books.values())
            # Reject large disagreements. Raw implied odds include the margin.
            if abs(100/typical-p) > 15:
                continue
            view = consensus(match, contract(row), quotes, now)
            for book,(odds,stamp,title) in books.items():
                if not 1.15 <= odds <= 2 or abs(100/odds-p)>15:
                    continue
                eligible = True
                leg = {k:match.get(k) for k in FIELDS}
                leg.update(match_id=key, commence_time=start.isoformat(), forecast=f,
                           pick=row["pick"], contract=list(contract(row)), odds=odds, quoted_at=stamp.isoformat(),
                           operator=title, books=len(books), squad=squad,
                           team_games=row["evidence_team_games"], consensus=view,
                           fresh=stamp>now-STRICT_AGE)
                by_book[book].append(leg)
        stats["eligible"] += int(eligible)
    return by_book, stats


def select(matches, inputs, docs, now):
    by_book, stats = shortlist(matches,inputs,docs,now)
    return choose(by_book,stats,reviewed=False)


def strict_leg(leg):
    info, view = leg["review"], leg.get("consensus",{})
    primary = leg["forecast"]["probability"]
    return bool(primary >= 82 and info["estimate"] >= 80 and not info["flags"]
                and abs(primary-info["second"]) <= 7 and leg.get("fresh")
                and view.get("fresh_books",0) >= 4 and view.get("market_pct") is not None
                and abs(view["market_pct"]-primary) <= 7)


def choose(by_book,stats,*,reviewed, by_size=False, required=frozenset()):
    def probability(leg):
        return leg["review"]["estimate"] if reviewed else leg["forecast"]["probability"]

    finalists = defaultdict(dict)
    def consider(book,group,band,odds,joint,strict):
        exposure = daily_review.dependence(group) if reviewed else 0
        warnings = daily_review.ranking_risk(group) if reviewed else 0
        # Ranking penalties do not modify displayed probabilities.
        rank = (strict, joint - .02*exposure - .01*warnings, joint,
                sum(l["squad"]=="confirmed" for l in group), min(l["books"] for l in group),
                len({l["sport_key"].split("_")[0] for l in group}), odds)
        shortlist = finalists[len(group) if by_size else band]
        key = tuple(sorted((l["match_id"],str(l["contract"])) for l in group))
        if key in shortlist and rank <= shortlist[key][0]:
            return
        if key not in shortlist and len(shortlist)>=5:
            weakest = min(shortlist, key=lambda k:shortlist[k][0])
            if rank <= shortlist[weakest][0]:
                return
            del shortlist[weakest]
        until = [timestamp(l["commence_time"]) for l in group]
        until.extend(timestamp(l["quoted_at"])+(STRICT_AGE if strict else MAX_AGE) for l in group)
        if strict:
            until.extend(timestamp(l["consensus"]["fresh_until"]) for l in group)
        shortlist[key] = (rank, dict(band=band, strict=strict, operator=group[0]["operator"], book=book,
            legs=list(group), odds=round(odds,4), probability=round(100*joint,2),valid_until=min(until).isoformat()))

    for book, pool in by_book.items():
        unique = {}
        for leg in sorted(pool,key=lambda l:(-probability(l),-l["books"],l["match_id"])):
            if reviewed and not required:
                consider(book,[leg],"single",leg["odds"],probability(leg)/100,False)
            if leg["forecast"]["probability"] < MIN_LEG:
                continue
            # Keep both the strongest line and strict alternatives per price bracket.
            strict = reviewed and strict_leg(leg)
            # Equal prices on two reviewed markets can have very different downside.
            unique.setdefault((leg["match_id"],round(leg["odds"],2),strict,
                               tuple(leg["contract"]) if reviewed else None),leg)
        legs = sorted(unique.values(),key=lambda l:(reviewed and strict_leg(l), probability(l)),reverse=True)
        if required:
            # One more independently reviewed fixture. Never change the existing
            # contracts or borrow a leg from a different operator.
            fixed = tuple(l for l in pool if daily_review.identity(l) in required)
            if (len(fixed) != len(required) or any(l["forecast"]["probability"] < MIN_LEG for l in fixed)):
                continue
            sizes = (len(fixed)+1,)
        else:
            fixed = ()
            sizes = (2,3,4)
        kickoffs = {l["match_id"]: timestamp(l["commence_time"]) for l in legs + list(fixed)}
        for size in sizes:
            # A four-leg ticket must still clear 55% jointly. Even its
            # strongest possible product can fail, so prune before enumeration.
            choices = legs if fixed else legs[:22 if size == 4 else 48]
            if size == 4 and not fixed:
                upper = sorted((probability(l)/100 for l in choices), reverse=True)[:4]
                if len(upper) < 4 or prod(upper) < MIN_JOINT:
                    continue
            for extra in combinations(choices, size-len(fixed)):
                group = fixed + extra
                starts = [kickoffs[l["match_id"]] for l in group]
                if max(starts) - min(starts) > WINDOW:
                    continue
                odds = round(prod(l["odds"] for l in group),8)
                if odds>4 or (not reviewed and odds<2) or len({l["match_id"] for l in group}) != size:
                    continue
                if len({l[k].strip().casefold() for l in group for k in ("home_team","away_team")}) != size*2:
                    continue
                joint = prod(probability(l)/100 for l in group)
                if joint < MIN_JOINT:
                    continue
                band = "1.5-2" if odds<2 else "2-3" if odds<=3 else "3-4"
                strict = (reviewed and odds>=1.5 and joint>=TARGETS[band]
                          and not daily_review.dependence(group) and all(strict_leg(l) for l in group))
                if odds<2 and not strict:
                    band = "short"
                consider(book,group,band,odds,joint,strict)

    def robust(candidate):
        rank,ticket=candidate
        if not reviewed:
            return rank
        ticket["review_version"]=daily_review.VERSION
        ticket["simulation"]=daily_review.simulate(ticket["legs"])
        downside=max(0,rank[2]-ticket["simulation"]["p10"]/100)
        return (rank[0],rank[1]-.5*downside, *rank[2:])

    if by_size:
        # Keep a viable triple visible even if a double has a higher hit rate.
        sizes = [size for size in (2,3,4) if size in finalists] or ([1] if 1 in finalists else [])
        return {size:max(finalists[size].values(), key=robust)[1] for size in sizes}, stats

    bands = [b for b in TARGETS if b in finalists]
    if "1.5-2" not in bands and "short" in finalists:
        # Never discard a stronger short double solely to reach 2.
        if not bands or max(v[0][1] for v in finalists["short"].values()) > max(
                v[0][1] for b in bands for v in finalists[b].values()):
            bands.insert(0,"short")
    if not bands and "single" in finalists:
        bands=["single"]
    return {b:max(finalists[b].values(),key=robust)[1] for b in bands},stats


def alternatives(inputs, tickets, matches):
    """Freeze what was actually modelled at selection time, even below the cutoff."""
    models = {r["match_id"]:r.get("multi_market") or {} for r in inputs}
    fixtures = {m["id"]:m for m in matches}
    for ticket in tickets.values():
        for leg in ticket["legs"]:
            scenarios = {}
            for row in models.get(leg["match_id"],{}).get("analysis") or []:
                if not projection(fixtures[leg["match_id"]],row,0) or not row.get("pick") or contract(row)==tuple(leg["contract"]):
                    continue
                scenarios[contract(row)] = dict(pick=row["pick"], probability=row["estimated_win_probability"],
                    odds=row.get("pick_odds"))
            leg["alternatives"]=sorted(scenarios.values(),key=lambda r:-r["probability"])


def watch(matches, forecasts, docs, details, now, inputs=()):
    """An unpriced trend, never a ticket. Exclude adverse signals on the fixture."""
    blocked = {d["match_id"] for d in details if d["decision"] not in ("history","accepted")}
    options = []
    models = {r["match_id"]:r.get("multi_market") or {} for r in inputs}
    for m in matches:
        key=m["id"]
        f=forecasts.get(key)
        if (key in blocked
                or not upcoming(m,now+timedelta(minutes=10))
                or timestamp(m["commence_time"]).astimezone(ZONE).date()!=now.astimezone(ZONE).date()
                or squad_status(m,docs.get(str(key)),now)=="reported"):
            continue
        if not f:
            model=models.get(key,{})
            if model.get("limited_sample") or (model.get("recent_evidence") or {}).get("cross_competition"):
                continue
            rows = (projection(m,row,0) for row in model.get("analysis") or [])
            f=max((r for r in rows if r),key=lambda r:r["probability"],default=None)
            if f:
                f["quality"]="partial"
        if not f or f.get("source") not in ("model","form","market"):
            continue
        options.append(dict(match_id=key,home_team=m["home_team"],away_team=m["away_team"],
                            commence_time=m["commence_time"],forecast=f))
    return max(options,key=lambda o:(o["forecast"].get("quality")!="limited",
                                     o["forecast"]["probability"]),default=None)


def performance(tickets, day):
    """First ticket per band per completed day. One hypothetical unit at recorded odds."""
    from datetime import date
    today=date.fromisoformat(day)
    output=[]
    for days in (30,60,90):
        rows=sorted((t for t in tickets if (today-timedelta(days=days)).isoformat()<=t["day"]<day),
                    key=lambda t:t["captured_at"])
        settled=[t for t in rows if t["result"] in ("won","lost")]
        total=len(settled)
        wins=run=longest=0
        units=0
        for t in settled:
            won=t["result"]=="won"
            wins+=won
            run=0 if won else run+1
            longest=max(longest,run)
            units+=t["odds"]*won-1
        output.append(dict(days=days,covered=len({t["day"] for t in rows}),won=wins,lost=total-wins,
            pending=sum(t["result"]=="pending" for t in rows),streak=longest,
            actual=round(100*wins/total,1) if total else None,
            estimated=round(sum(t["probability"] for t in settled)/total,1) if total else None,
            roi=round(100*units/total,1) if total else None))
    return output

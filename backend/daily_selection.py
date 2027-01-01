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
MIN_LEG = 75
MIN_JOINT = .55
BANDS = ("2-3","3-4")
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


def prices(match, now):
    index = defaultdict(dict)
    for book in match.get("bookmakers") or []:
        book_id = book.get("key")
        if not book_id or book.get("synthetic"):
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
                        or type(price) not in (int,float) or not 1 < price < 4):
                    continue
                key = (line.get("key"),outcome.get("name"),outcome.get("point"),outcome.get("description"))
                entry = index[key].get(book_id)
                if not entry or stamp > entry[1]:
                    index[key][book_id] = (price,stamp,book.get("title") or book_id)
    return index


def projection(match, row):
    key, raw, point, team = contract(row)
    p = row.get("estimated_win_probability")
    if (type(p) not in (int,float) or not MIN_LEG <= p < 100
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


def shortlist(matches, inputs, docs, now):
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
        quotes = prices(match, now)
        eligible = False
        for row in model["analysis"]:
            f = projection(match,row)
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
            for book,(odds,stamp,title) in books.items():
                if not 1.15 <= odds <= 2 or abs(100/odds-p)>15:
                    continue
                eligible = True
                leg = {k:match.get(k) for k in FIELDS}
                leg.update(match_id=key, commence_time=start.isoformat(), forecast=f,
                           pick=row["pick"], contract=list(contract(row)), odds=odds, quoted_at=stamp.isoformat(),
                           operator=title, books=len(books), squad=squad,
                           team_games=row["evidence_team_games"])
                by_book[book].append(leg)
        stats["eligible"] += int(eligible)
    return by_book, stats


def select(matches, inputs, docs, now):
    by_book, stats = shortlist(matches,inputs,docs,now)
    return choose(by_book,stats,reviewed=False)


def choose(by_book,stats,*,reviewed):
    def probability(leg):
        return leg["review"]["estimate"] if reviewed else leg["forecast"]["probability"]
    finalists = defaultdict(dict)
    for book, pool in by_book.items():
        # Bound work per operator while retaining multiple price points per fixture.
        unique = {}
        for leg in sorted(pool,key=lambda l:(-probability(l),-l["books"],l["match_id"])):
            unique.setdefault((leg["match_id"],round(leg["odds"],1)),leg)
        legs = list(unique.values())[:48]
        for size in (2,3,4):
            # A bounded shortlist also keeps four-leg searches inexpensive.
            for group in combinations(legs if size < 4 else legs[:22],size):
                odds = prod(l["odds"] for l in group)
                odds = round(odds,8)
                if not 2 <= odds <= 4 or len({l["match_id"] for l in group}) != size:
                    continue
                if len({l[k].strip().casefold() for l in group for k in ("home_team","away_team")}) != size*2:
                    continue
                joint = prod(probability(l)/100 for l in group)
                if joint < MIN_JOINT:
                    continue
                band = "2-3" if odds <= 3 else "3-4"
                exposure = daily_review.dependence(group) if reviewed else 0
                warnings = sum(len(l["review"]["flags"]) for l in group) if reviewed else 0
                # Ranking penalties only, never present them as calibrated probabilities.
                rank = (joint - .02*exposure - .01*warnings, joint, sum(l["squad"]=="confirmed" for l in group), min(l["books"] for l in group),
                        len({l["sport_key"].split("_")[0] for l in group}), odds)
                shortlist = finalists[band]
                signature_key = tuple(sorted((l["match_id"],str(l["contract"])) for l in group))
                if signature_key in shortlist and rank <= shortlist[signature_key][0]:
                    continue
                if len(shortlist)>=5 and signature_key not in shortlist:
                    weakest = min(shortlist, key=lambda k:shortlist[k][0])
                    if rank <= shortlist[weakest][0]:
                        continue
                    del shortlist[weakest]
                shortlist[signature_key] = (rank, dict(band=band, operator=group[0]["operator"], book=book,
                    legs=list(group), odds=round(odds,4), probability=round(100*joint,2),
                    valid_until=min(min(timestamp(l["commence_time"]),timestamp(l["quoted_at"])+MAX_AGE)
                                    for l in group).isoformat()))
    def robust(candidate):
        rank,ticket=candidate
        if not reviewed:
            return rank
        ticket["review_version"]=daily_review.VERSION
        ticket["simulation"]=daily_review.simulate(ticket["legs"])
        # Penalize sensitivity to sampling uncertainty, keeping the displayed
        # estimate and the ranking objective separate.
        downside=max(0,rank[1]-ticket["simulation"]["p10"]/100)
        return (rank[0]-.5*downside, *rank[1:])
    return {band:max(group.values(),key=robust)[1] for band,group in finalists.items()},stats

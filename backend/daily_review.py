"""Private second opinion on exact daily contracts. No dependency on primary model weights."""
import hashlib
import json
import random
from collections import defaultdict
from datetime import timedelta
from math import floor, prod
from statistics import median

from match_forecast import timestamp
from prediction_engine import _score_market_mass
from stats_service import entity_name, enrichment_sport, lookup_real_stats, COMPETITION_MAP
from football_context import signature
from projection_review import FIELDS

VERSION = "daily-form-v2"
DRAWS = 5000
SIDES = ("home", "away")


def identity(leg):
    fields = [leg["match_id"],leg["commence_time"],leg["sport_key"],leg["home_team"],leg["away_team"],leg["contract"]]
    return hashlib.sha256(json.dumps(fields,ensure_ascii=False).encode()).hexdigest()


def team_form(match, stats, history, now):
    sport = enrichment_sport(match)
    league = match["sport_key"]
    if sport == "football":
        if stats.get("history_cross_competition") or stats.get("estimated_ai"):
            return {}
        updated = timestamp(stats.get("updated_at"))
        if updated and updated > now:
            return {}
    rows = {}
    cutoff = min(now, timestamp(match["commence_time"]))
    for side in SIDES:
        team = entity_name(match[side+"_team"],sport)
        games = {}
        for row in (stats.get("history_"+side) or []) if sport=="football" else history:
            start = timestamp(row.get("date"))
            if not start or not cutoff-timedelta(days=180) <= start < cutoff or row.get("conflicting"):
                continue
            if sport=="football":
                x,y,venue = row.get("goals_for"),row.get("goals_against"),row.get("venue")
            else:
                observed = timestamp(row.get("score_observed_at") or row.get("first_observed_at"))
                if not observed or observed>cutoff or row.get("sport")!=sport or row.get("sport_key")!=league:
                    continue
                if sport=="tennis" and match.get("surface") and row.get("surface")!=match.get("surface"):
                    continue
                venue = next((v for v in SIDES if row.get(v+"_key")==team), None)
                if not venue:
                    continue
                x,y = row.get("score_"+venue), row.get("score_"+("home" if venue=="away" else "away"))
            key = row.get("_id") or row.get("id")
            if not key or venue not in SIDES or any(type(v) not in (int,float) or not 0<=v<=250 or v%1 for v in (x,y)):
                continue
            if sport=="football" and max(x,y)>20:
                continue
            game = (start,int(x),int(y),venue)
            if str(key) in games and games[str(key)]!=game:
                return {}
            games[str(key)] = game
        recent = sorted(games.items(),key=lambda g:g[1][0],reverse=True)[:10]
        if len(recent)<6 or cutoff-recent[0][1][0]>timedelta(days=35):
            return {}
        rows[side] = recent
    return rows


def open_fixture(samples):
    return any(sum(x+y >= 4 for _, (_,x,y,_) in games) >= .4*len(games)
               for games in samples.values() if games)


def replay(leg, samples):
    """Estimate a market from intact past score pairs, retaining intra-game dependence."""
    hits = {}
    narrow = set()
    market,raw,point,team = leg["contract"]
    goals = market == "totals" and leg["sport_key"].startswith("soccer_")
    for side in SIDES:
        for index,(key,(_,scored,conceded,venue)) in enumerate(samples[side]):
            pair = (scored,conceded) if side=="home" else (conceded,scored)
            mass = _score_market_mass([(*pair,1.)],market,raw,point,team,leg["home_team"],leg["away_team"])
            if not mass or mass["push"]:
                return None
            # How many recent wins would flip with a single adverse goal?
            if goals and mass["win"] and abs(scored+conceded-point) == .5:
                narrow.add(key)
            weight = 2 ** (-index/6) * (1.25 if venue==side else 1)
            if key in hits and hits[key][0]!=mass["win"]:
                return None
            hits[key]=(mass["win"], max(weight, hits.get(key,(0,0))[1]))
    total = sum(w for _,w in hits.values())
    effective = total**2 / sum(w*w for _,w in hits.values())
    rate = sum(hit*w for hit,w in hits.values())/total
    # Uniform beta prior, fractional effective counts for recency/venue weighting.
    a,b = 1+rate*effective,1+(1-rate)*effective
    return dict(second=round(100*a/(a+b),2), sample=len(hits), hits=int(sum(v[0] for v in hits.values())),
                alpha=a,beta=b, narrow_hits=len(narrow) if goals else None, goal_side=raw if goals else None)


def enrich_docs(matches, docs, mappings, rows, now):
    """Reuse verified provider mappings only. No additional feed requests."""
    fixtures = {str(m["id"]):m for m in matches}
    indexed = defaultdict(list)
    for row in rows:
        day, stamp = timestamp(row.get("date")),timestamp(row.get("observed_at"))
        if (row.get("status")!="FT" or row.get("period")!="regular_time" or not day or not stamp
                or not now-timedelta(days=180)<=day<stamp<=now):
            continue
        for side, other in (("home","away"),("away","home")):
            x,y = [(row.get(k) or {}).get("xg") for k in (side,other)]
            if all(type(n) in (float,int) and 0<=n<=30 for n in (x,y)):
                indexed[row["league_id"],row[side+"_id"]].append((day,x,y))
    for mapping in mappings:
        mid = mapping["_id"]
        match = fixtures.get(mid)
        day = timestamp(mapping.get("date"))
        if (not match or mapping.get("sport_key")!=match.get("sport_key") or not day
                or not mapping.get("fixture_id") or not timestamp(mapping.get("mapped_at"))
                or timestamp(mapping["mapped_at"])>now
                or abs(day-timestamp(match["commence_time"]))>timedelta(minutes=5)):
            continue
        doc = docs.get(mid,{})
        if doc.get("match")!=signature(match):
            doc = {"_id":mid,"match":signature(match)}
        docs[mid]=doc
        doc["metrics"]={}
        for side in SIDES:
            recent = sorted(indexed[mapping["league_id"],mapping[side+"_id"]], reverse=True)[:10]
            if len(recent)>=4:
                doc["metrics"][side]=dict(xg=round(sum(x for _,x,y in recent)/len(recent),2),
                    xga=round(sum(y for _,x,y in recent)/len(recent),2), xg_games=len(recent))
        for field in ("squad","lineups"):
            block = mapping.get(field) or {}
            stamp = timestamp(block.get("checked_at"))
            if not stamp or not now-timedelta(hours=3)<=stamp<=now or block.get("fixture_id")!=mapping["fixture_id"]:
                continue
            current = doc.get("squad") or {}
            prior = timestamp(current.get("checked_at"))
            if not prior or not now-timedelta(hours=3)<=prior<=now:
                current={}
            merged = {"checked_at":min(prior,stamp).isoformat() if current else stamp.isoformat()}
            for side in SIDES:
                team = dict(current.get(side) or {})
                if field=="lineups" and len(block.get(side) or [])==11 and (not team.get("starters") or stamp>=prior):
                    team["starters"]=block[side]
                if field=="squad" and (block.get(side) or {}).get("reports"):
                    team["reports"]=block[side]["reports"]
                merged[side]=team
            doc["squad"]=merged


def context(match, samples, table, doc, now, stats=None):
    kickoff = timestamp(match["commence_time"])
    profile = {}
    for side in SIDES:
        games = samples[side]
        profile[side] = dict(games=len(games), wins=sum(x>y for _,(_,x,y,_) in games),
            rest_hours=floor((kickoff-games[0][1][0]).total_seconds()/3600),
            last_away=sum(g[-1]=="away" for _,g in games[:3]))
        if match["sport_key"].startswith("soccer_"):
            venue = [x+y for _,(_,x,y,v) in games if v==side]
            profile[side].update(four_plus=sum(x+y>=4 for _,(_,x,y,_) in games),
                venue_n=len(venue),venue_total=round(sum(venue)/len(venue),2) if venue else None)
            if doc.get("match")==signature(match):
                profile[side].update(doc.get("metrics",{}).get(side,{}))
    standing = table.get("standings") or {}
    at = timestamp(standing.get("at"))
    if (at and now-timedelta(days=1)<at<=now and table.get("competition")
            and table["competition"]==COMPETITION_MAP.get(match["sport_key"])):
        for side in SIDES:
            profile[side]["position"]=(standing.get(side) or {}).get("position")
            profile[side]["points"]=(standing.get(side) or {}).get("points")
            ids = {key for key,_ in samples[side]}
            positions = [g["opponent_position"] for g in (stats or {}).get("history_"+side,[])
                         if str(g.get("id")) in ids and type(g.get("opponent_position")) is int]
            if len(positions)>=4:
                profile[side]["opponent_rank"]=round(sum(positions)/len(positions),1)
    squad = doc.get("squad") or {}
    checked = timestamp(squad.get("checked_at"))
    if checked and now-timedelta(hours=3)<=checked<=now and doc.get("match")==signature(match):
        if all(len((squad.get(s) or {}).get("starters") or [])==11 for s in SIDES):
            profile["lineup"] = hashlib.sha256(json.dumps(
                [sorted(squad[s]["starters"]) for s in SIDES]).encode()).hexdigest()
    return profile


def market_shift(prices, initial):
    # Compare identical operators and contracts. A new book is not a movement.
    changes = [100/price - 100/initial[key] for key,price in prices.items() if key in initial]
    return round(median(changes),2) if len(changes)>=2 else None


def error_key(leg):
    f = leg["forecast"]
    return (leg["sport_key"].split("_")[0],f["market"],f.get("side"),f.get("point"),
            f.get("team"),int(f["probability"]//10))


def prior_errors(rows,now):
    groups=defaultdict(list)
    seen=set()
    for row in rows:
        at=timestamp(row.get("resolved_at"))
        if (row.get("result") not in ("won","lost") or not at or not now-timedelta(days=90)<=at<now
                or row["forecast"].get("source")!="model"):
            continue
        if row.get("match_id"):
            key = row["match_id"],error_key(row)
            if key in seen:
                continue
            seen.add(key)
        groups[error_key(row)].append(row["forecast"]["probability"]-100*int(row["result"]=="won"))
    # Never increase confidence based on a retrospective fit.
    return {key:(len(values),round(max(0,sum(values)/(len(values)+30)),2) if len(values)>=30 else 0)
            for key,values in groups.items()}


def risk_flags(leg, info):
    flags=[]
    profile = info["context"]
    side = leg["forecast"]["side"]
    if side in ("1X","X2"):
        side = "home" if side=="1X" else "away"
    if side in SIDES:
        other = "away" if side=="home" else "home"
        a,b = profile[side],profile[other]
        if a.get("opponent_rank") and b.get("position") and a["opponent_rank"]-b["position"]>=6:
            flags.append("opposition")
        if a["rest_hours"]<72 and b["rest_hours"]-a["rest_hours"]>=36:
            flags.append("rest")
        if side=="away" and a["last_away"]==3:
            flags.append("away")
        if a.get("position") and b.get("position") and a["position"]-b["position"]>=6:
            flags.append("table")
    if leg["forecast"].get("market")=="totals" and leg.get("sport_key","").startswith("soccer_"):
        line=leg["forecast"]["point"]
        a,b = profile["home"], profile["away"]
        if side=="Under" and line in (3.5,4.5) and any(s["four_plus"]/s["games"]>=.4 for s in (a,b)):
            flags.append("open")
        if all(s.get("xg_games") for s in (a,b)):
            expected=(a["xg"]+b["xg"]+a["xga"]+b["xga"])/2
            if (side=="Under" and expected>=line) or (side=="Over" and expected<=line):
                flags.append("xg")
        if all(s["venue_n"]>=4 for s in (a,b)):
            venue=(a["venue_total"]+b["venue_total"])/2
            if (side=="Under" and venue>=line) or (side=="Over" and venue<=line):
                flags.append("venue")
    if info.get("lineup_change"):
        flags.append("lineup")
    return flags


def assess(leg,samples,profile,prices,opening,errors):
    if not samples:
        return {"decision":"history"}
    info = replay(leg,samples)
    if not info:
        return {"decision":"history"}
    primary = leg["forecast"]["probability"]
    n, penalty = errors.get(error_key(leg),(0,0))
    info.update(context=profile,shift=market_shift(prices,opening.get("prices",{})),
                lineup_change=bool(opening.get("lineup") and profile.get("lineup") and
                                   opening["lineup"]!=profile["lineup"]),
                historical_n=n, penalty=penalty)
    info["flags"]=risk_flags(leg,info)
    info.update(leg.get("consensus",{}))
    fair=info.get("market_pct")
    if fair is not None and primary-fair>7:
        info["flags"].append("market")
    conservative = min(primary-penalty, (primary+info["second"])/2)
    info["estimate"]=round(max(0,conservative),2)
    if info["shift"] is not None and info["shift"]<=-5:
        decision="movement"
    elif fair is not None and primary-fair>15:
        decision="consensus"
    elif "lineup" in info["flags"] or len(info["flags"])>=2:
        decision="context"
    elif abs(primary-info["second"])>12 or info["second"]<65:
        decision="disagreement"
    elif info["estimate"]<70:
        decision="calibration"
    else:
        decision="accepted"
    info["decision"]=decision
    return info


def check_pool(pool,matches,docs,now,stats_map,observed,tables,openings,closed):
    fixtures={m["id"]:m for m in matches}
    errors=prior_errors(closed,now)
    unique={}
    quotes=defaultdict(dict)
    for book,legs in pool.items():
        for leg in legs:
            key=identity(leg)
            unique.setdefault(key,leg)
            quotes[key][book]=leg["odds"]
    checks,records,first={}, {}, {}
    samples_by_match={}
    profiles={}
    for key,leg in unique.items():
        match=fixtures[leg["match_id"]]
        mid=match["id"]
        if mid not in samples_by_match:
            stats=lookup_real_stats(stats_map,match["home_team"],match["away_team"]) or {}
            samples_by_match[mid]=team_form(match,stats,observed,now)
            profiles[mid]=context(match,samples_by_match[mid],tables.get(mid,{}),docs.get(str(mid),{}),now,stats) if samples_by_match[mid] else {}
        samples=samples_by_match[mid]
        profile=profiles[mid]
        if key not in openings:
            first[key]=dict(prices=quotes[key],lineup=profile.get("lineup"),commence_time=leg["commence_time"],
                            captured_at=now.isoformat(), expires_at=timestamp(leg["commence_time"])+timedelta(days=2))
        info=assess(leg,samples,profile,quotes[key],openings.get(key,{}),errors)
        checks[key]=info
        if info.get("second") is not None:
            records[VERSION+":"+key]=dict({k:leg[k] for k in FIELDS},match_id=mid,version=VERSION,
                commence_time=leg["commence_time"],forecast=leg["forecast"],captured_at=now.isoformat(),
                decision=info["decision"],second=info["second"],estimate=info["estimate"],result="pending",
                market_pct=info.get("market_pct"),odds=median(quotes[key].values()),flags=info["flags"])
    passed=defaultdict(list)
    for book,legs in pool.items():
        for leg in legs:
            key=identity(leg)
            info=checks[key]
            if info["decision"]=="accepted":
                passed[book].append(dict(leg,review=info))
    details=[dict(identity=k,match_id=l["match_id"],home_team=l["home_team"],away_team=l["away_team"],
                  pick=l["pick"],primary=l["forecast"]["probability"],**checks[k]) for k,l in unique.items()]
    return passed,details,first,records


def ranking_risk(group):
    # A sensitivity check for close rankings only. Do not present a hypothetical
    # extra goal as an observed failure or alter the saved probability.
    penalty = 0.
    for leg in group:
        view = leg["review"]
        penalty += len(view["flags"])
        if view.get("narrow_hits") and view.get("sample"):
            penalty += 5 * view["narrow_hits"] / view["sample"]
    return penalty


def dependence(group):
    # Shared league + market exposes legs to the same model error. Do not
    # invent a measured correlation coefficient for pairs without joint data.
    return len(group)-len({(l["sport_key"],l["forecast"]["market"]) for l in group})


def simulate(legs):
    # Parametric bootstrap for uncertainty of the form estimate, not 5,000 new matches.
    rng=random.Random("|".join(sorted(identity(l) for l in legs)))
    draws=[]
    for _ in range(DRAWS):
        joint=1.
        for leg in legs:
            review=leg["review"]
            primary=leg["forecast"]["probability"]/100
            form=rng.betavariate(review["alpha"],review["beta"])
            joint *= max(0,min(primary-review["penalty"]/100,(primary+form)/2))
        draws.append(joint)
    draws.sort()
    return dict(draws=DRAWS, p10=round(100*draws[DRAWS//10],1),p90=round(100*draws[9*DRAWS//10],1),
                primary=round(100*prod(l["forecast"]["probability"]/100 for l in legs),2),
                lower_bound=round(max(0,sum(l["review"]["estimate"] for l in legs)-100*(len(legs)-1)),2),
                shared=dependence(legs))


def compare(rows):
    report=[]
    for group in ("accepted","rejected"):
        sample=[r for r in rows if (r["decision"]=="accepted")== (group=="accepted")]
        done=[r for r in sample if r["result"] in ("won","lost")]
        line=dict(group=group, resolved=len(done), pending=sum(r["result"]=="pending" for r in sample))
        if done:
            def loss(f):
                return round(sum((f(r)/100-int(r["result"]=="won"))**2 for r in done)/len(done),4)
            line.update(actual=round(100*sum(r["result"]=="won" for r in done)/len(done),1),
                        primary=loss(lambda r:r["forecast"]["probability"]),
                        secondary=loss(lambda r:r["second"]), combined=loss(lambda r:r["estimate"]))
        report.append(line)
    return report

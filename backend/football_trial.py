"""Private, prospective football ranking. Never writes to the official ledger."""
from collections import defaultdict
from datetime import timedelta
import logging

import prediction_engine as engine
from ranking_evaluation import (MAX_QUOTE_AGE, MIN_BOOKS, MIN_ODDS, _evaluate_line, _freeze,
                                comparison_prices, contract, summarize)

PROTOCOL = "football-probability-by-line-v1"
MARKETS = {"h2h", "double_chance", "draw_no_bet", "spreads", "totals", "team_totals", "btts"}
MIN_HISTORY = 30
dt = engine._hybrid_dt


def _basis(match, stats, now):
    league = match["sport_key"]
    report = stats.get("__hybrid_models__", {}).get(league) or {}
    trained = dt(report.get("as_of"))
    model = report.get("model")
    if (model and report.get("version") == engine.HYBRID_VERSION and report.get("status") == "shadow_ready"
            and report.get("fixtures", 0) >= engine.HYBRID_MIN_FIXTURES and trained
            and timedelta(0) < now-trained <= timedelta(days=7)
            and (dt(model.get("trained_until")) or now) < now):
        teams = [match["home_team"], match["away_team"]]
        n = min(model["counts"].get(engine._hybrid_team(team), 0) for team in teams)
        grid = engine._hybrid_grid(model, *teams) if n >= 6 else None
        if grid:
            return grid[0], "dixon_coles_pilot"
    recent = engine._verified_recent_score_grid(match, stats, now)
    if not recent:
        return None
    (grid, _, _), evidence = recent
    if evidence.get("limited_sample") or evidence.get("cross_competition"):
        return None
    return grid, "recent_form_pilot"


def segment(match, line):
    """Compare like for like, including side, team, direction and threshold."""
    def side(name):
        return "home" if name == match["home_team"] else "away" if name == match["away_team"] else name
    market, raw, point, team = contract(line)
    return (match["sport_key"], market, side(raw), point, side(team), line.get("probability_source"))


def history(rows, cutoff):
    # Only use this trial's immutable observations. Do not mix in retrospectively
    # chosen winning alternatives from the public results page.
    groups = defaultdict(list)
    seen = set()
    for doc in rows:
        start, captured, settled = (dt(doc.get(k)) for k in ("commence_time","captured_at","resolved_at"))
        if (doc.get("protocol") != PROTOCOL or doc.get("state") != "resolved"
                or not all((start,captured,settled)) or not captured < start < settled < cutoff
                or cutoff-start > timedelta(days=90)):
            continue
        for line in doc["evaluation"].get("lines", []):
            key = tuple(line["segment"])
            identity = (doc["match_id"], key)
            if identity in seen:
                continue
            seen.add(identity)
            groups[key].append(line)
    return {key: {"n":len(group), "bias":sum(r["p"] - 100*(r["result"]=="won") for r in group)}
            for key,group in groups.items()}


def _correction(sample):
    # Penalize overconfidence only. Shrink toward zero with 60 neutral games,
    # never boost a forecast or change the public model's raw probabilities.
    if not sample or sample["n"] < MIN_HISTORY:
        return 0
    return round(max(0, min(4, sample["bias"]/(sample["n"]+60))), 2)


def _compatible(lines, grid, match):
    if len({r["market"] for r in lines}) < len(lines):
        return False
    # Test joint feasibility and reject nested/equivalent wins (e.g. home
    # victory and home +1.5). These are separate forecasts, never a parlay.
    outcomes = []
    for line in lines:
        won = set()
        for h,a,p in grid:
            if p < 1e-8:
                continue
            value = engine._score_market_mass([(h,a,1.)], *contract(line), match["home_team"], match["away_team"])
            if value and value["win"]:
                won.add((h,a))
        if not won or any(won <= prior or prior <= won for prior in outcomes):
            return False
        outcomes.append(won)
    return bool(set.intersection(*outcomes))


def assess(match, stats, now, prior, *, display_only=False):
    start = dt(match.get("commence_time"))
    if (not str(match.get("sport_key")).startswith("soccer_") or not start or start <= now
            or not match.get("id") or not match.get("home_team") or not match.get("away_team")
            or match["home_team"] == match["away_team"]
            or any(match.get(k) for k in ("schedule_only","is_live","is_finished","completed"))):
        return None
    basis = _basis(match, stats, now)
    if not basis:
        return None
    grid, source = basis
    prices, _ = comparison_prices(match, now, "football", MARKETS)
    lines, qualified = [], []
    for key, q in prices.items():
        if q["num_books"] < MIN_BOOKS or q["pick_odds"] < MIN_ODDS:
            continue
        mass = engine._score_market_mass(grid, *key, match["home_team"], match["away_team"])
        if not mass:
            continue
        win, push = round(100*mass["win"],2), round(100*mass["push"],2)
        if push >= 100:
            continue
        row = dict(q, probability_source=source, estimated_win_probability=win,
                   estimated_loss_probability=round(100-win-push,2), push_probability=push,
                   probability_basis="unconditional")
        stamp = engine._quote_timestamp_for(match, row)
        if not stamp or not 0 <= (now-stamp).total_seconds() <= MAX_QUOTE_AGE:
            continue
        sample = prior.get(segment(match,row))
        penalty = _correction(sample)
        row.update(quote_updated_at=stamp.isoformat(), sample=sample["n"] if sample else 0,
                   adjusted=round(win-penalty,2))
        lines.append(row)
        if display_only:
            continue
        if abs(100*win/(100-push) - q["model_probability"]) > 20:
            continue
        # Apply the same minimum odds, win, evidence, settlement and conservative
        # return tests to the reduced probability. Never relax the existing gates.
        reason, _ = _evaluate_line(dict(row, estimated_win_probability=row["adjusted"]), match, now)
        if not reason:
            qualified.append(row)
    if not lines:
        return None
    qualified.sort(key=lambda r:(-r["adjusted"], -r["num_books"],
                    -((r["adjusted"]-2)*r["pick_odds"]+r["push_probability"]), str(contract(r))))
    choices = []
    for row in qualified:
        if not choices or _compatible(choices+[row], grid, match):
            choices.append(row)
        if len(choices)==3:
            break
    return {"lines":lines, "choices":choices}


def freeze(match, official, review, now):
    def compact(row):
        return {k:row.get(k) for k in ("market","pick","pick_raw","team","pick_point","pick_odds",
                "estimated_win_probability","push_probability","probability_source","sample","adjusted",
                "quote_updated_at","num_books")}
    baseline = None
    if official.get("pick"):
        captured = dt(official.get("official_frozen_at"))
        if not official.get("is_primary_official") or not captured or captured > now:
            return None
        baseline = _freeze(official, match)
        if not baseline:
            return None
    choices = [compact(row) for row in review["choices"]]
    return {"baseline":baseline, "challenger":choices[0] if choices else None, "choices":choices,
            "lines":[compact(row) for row in review["lines"]]}


def collect(matches, predictions, stats, now, prior, identity):
    by_id = {p["match_id"]:p for p in predictions if p.get("match_id")}
    rows = []
    for match in matches:
        start = dt(match.get("commence_time"))
        if not start or not now < start <= now+timedelta(hours=12) or match.get("id") not in by_id:
            continue
        try:
            review = assess(match, stats, now, prior)
            if not review:
                continue
            pair = freeze(match, by_id[match["id"]], review, now)
            key = identity(match)
            if key and pair:
                rows.append(dict(_id=PROTOCOL+":"+key, protocol=PROTOCOL, match_id=match["id"],
                    home_team=match["home_team"],away_team=match["away_team"],sport_key=match["sport_key"],
                    captured_at=now.isoformat(),commence_time=start.isoformat(),state="pending",comparison=pair))
        except (ValueError,TypeError,KeyError,ArithmeticError) as exc:
            logging.getLogger(__name__).warning("Football trial skipped %s",type(exc).__name__)
    return rows


def settle(record, home, away):
    pair = record["comparison"]
    def score(line):
        return engine.settle_comparison_candidate(line,home,away,record["home_team"],record["away_team"])
    result = {"final_score":f"{home}-{away}", "lines":[], "same_selection":False}
    for arm in ("baseline","challenger"):
        row = pair[arm]
        result[arm] = score(row) if row else None
        if row and not result[arm]:
            return None
    if result["baseline"] and result["challenger"]:
        result["same_selection"] = contract(pair["baseline"]) == contract(pair["challenger"])
    for row in pair["lines"]:
        outcome = score(row)
        if outcome:
            result["lines"].append(dict(segment=list(segment(record,row)), p=row["estimated_win_probability"],
                                        result=outcome["result"], net=outcome["unit_return"]-1))
    return result


def display_lines(review):
    """Read-only lines for the paid analysis board, without source identities."""
    return [{**{k:row[k] for k in ("market","pick","pick_point","team","pick_odds","quote_updated_at",
               "estimated_win_probability","push_probability","estimated_loss_probability")},
             "analysis_only":True, "selection_available":False, "verified_price":True}
            for row in review["lines"]]


def report(rows, now):
    resolved = [r for r in rows if r.get("state")=="resolved" and r.get("evaluation")]
    paired = [r for r in resolved if all(r["evaluation"].get(k) for k in ("baseline","challenger"))]
    metrics = summarize(paired)
    groups = defaultdict(list)
    for row in resolved:
        for line in row["evaluation"].get("lines",[]):
            groups[tuple(line["segment"])].append(line)
    segments = []
    for key, values in sorted(groups.items(),key=lambda x:(-len(x[1]),str(x[0]))):
        n = len(values)
        wins = sum(r["result"]=="won" for r in values)
        refunds = sum(r["result"]=="void" for r in values)
        segments.append(dict(league=key[0],market=key[1],side=key[2],point=key[3],team=key[4],source=key[5],
            n=n,wins=wins,void=refunds,roi=round(100*sum(r["net"] for r in values)/n,2),
            mean_p=round(sum(r["p"] for r in values)/n,2),observed=round(100*wins/n,2)))
    upcoming = []
    for row in reversed(rows):
        if row["state"]!="pending" or dt(row["commence_time"]) <= now:
            continue
        pair = row["comparison"]
        upcoming.append({**{k:row[k] for k in ("home_team","away_team","commence_time","captured_at","sport_key")},
                         "baseline":(pair["baseline"] or {}).get("pick"), "choices":pair["choices"],
                         "compared":len(pair["lines"])})
    return dict(protocol=PROTOCOL,automatic_promotion=False,tracked=len(rows),resolved=len(resolved),
                paired=len(paired),changed=metrics["different_choices"],arms=metrics["arms"],
                interval=metrics["paired_roi_interval"],identical=metrics["identical_market_count"],probability_metrics=metrics["probability_metrics"],min_history=MIN_HISTORY,
                challenger_only=sum(bool(r["evaluation"]["challenger"]) and not r["evaluation"]["baseline"] for r in resolved),
                baseline_only=sum(bool(r["evaluation"]["baseline"]) and not r["evaluation"]["challenger"] for r in resolved),
                segments=segments,upcoming=upcoming)

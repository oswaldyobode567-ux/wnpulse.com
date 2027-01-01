"""Prospective comparison of a stricter ranking against WinPulse's published pick.

One unit is hypothetical and used only for comparing published prices.
Nothing in this module can publish, change or settle a customer's picks.
"""
import math

from prediction_engine import _hybrid_dt, _quote_timestamp_for, settle_comparison_candidate


PROTOCOL = "paired-football-selective-v2-20261110"
PRICE_PROTOCOL = "paired-football-price-first-v1"
MIN_ODDS = 1.20
MIN_WIN = 65.0
MIN_BOOKS = 3
MAX_QUOTE_AGE = 90 * 60
MIN_EVIDENCE = 100
PICK_FIELDS = (
    "market", "pick", "pick_raw", "pick_point", "team", "pick_odds",
    "best_bookmaker", "estimated_win_probability", "estimated_loss_probability",
    "push_probability", "probability_basis", "probability_source", "num_books",
)


def _number(value):
    try:
        n = float(value)
        return n if not isinstance(value, bool) and math.isfinite(n) else None
    except (ValueError, TypeError, OverflowError):
        return None


def _probabilities(row):
    # Confidence or a percentage conditional on refund is not a win probability.
    win = _number(row.get("estimated_win_probability"))
    push = _number(row.get("push_probability"))
    if push is None and row.get("market") in {"h2h", "double_chance", "btts"}:
        push = 0.0
    if win is None or push is None or not (0 <= win <= 100 and 0 <= push <= 100 - win + 1e-8):
        return None
    return win, push


def _freeze(row, match):
    if not row.get("pick") or not settle_comparison_candidate(
        row, 0, 0, match["home_team"], match["away_team"],
    ):
        return None
    return {key: row.get(key) for key in PICK_FIELDS}


# Ordered checks let the UI explain where the last remaining line failed.
# Selection and diagnostics use the same path, including the payout guard.
_CHECKS = ("evidence", "consistency", "probability", "odds", "sources", "return", "settlement", "freshness")


def _evaluate_line(row, match, now):
    if (row.get("synthetic") or row.get("analysis_only") or row.get("selection_available") is False
            or row.get("quote_status") == "stale"):
        return "evidence", None
    probabilities = _probabilities(row)
    if not probabilities:
        return "evidence", None
    win, push = probabilities
    odds = _number(row.get("pick_odds")) or 0
    books = _number(row.get("num_books")) or 0
    if win < MIN_WIN:
        return "probability", None
    if odds < MIN_ODDS:
        return "odds", None
    if books < MIN_BOOKS:
        return "sources", None
    # Refunds return the stake. Apply the same two-point safety margin.
    conservative_return = ((win - 2.0) * odds + push) / 100 - 1
    if conservative_return < 0:
        return "return", None
    frozen = _freeze(row, match)
    if not frozen:
        return "settlement", None
    quote_at = _quote_timestamp_for(match, row)
    if not quote_at or not 0 <= (now - quote_at).total_seconds() <= MAX_QUOTE_AGE:
        return "freshness", None
    frozen.update(quote_updated_at=quote_at.isoformat(), num_books=int(books),
                  estimated_win_probability=win, push_probability=push,
                  estimated_loss_probability=max(0.0, 100 - win - push),
                  probability_basis="unconditional")
    return None, (win, min(books, 8), conservative_return, str(frozen["pick"]), frozen)


def select_candidate(markets, match, now, *, price_first=False):
    eligible = []
    for row in markets:
        _, candidate = _evaluate_line(row, match, now)
        if candidate:
            eligible.append(candidate)
    if not eligible:
        return None
    if price_first:
        return max(eligible, key=lambda item: (item[2], item[0], item[1], item[3]))[-1]
    return max(eligible, key=lambda item: item[:-1])[-1]


def comparison_forecast(prediction, match, now, *, price_first=False):
    kickoff = _hybrid_dt(match.get("commence_time"))
    official_at = _hybrid_dt(prediction.get("official_frozen_at"))
    if (not prediction.get("is_primary_official") or not match.get("id")
            or not str(match.get("sport_key") or "").startswith("soccer_")
            or not kickoff or not official_at or not official_at <= now < kickoff
            or prediction.get("is_live") or prediction.get("is_finished")
            or match.get("is_live") or match.get("completed") or match.get("is_finished")
            or not match.get("home_team") or not match.get("away_team")):
        return None
    baseline = _freeze(prediction, match)
    if not baseline:
        return None
    return {
        "version": PRICE_PROTOCOL if price_first else PROTOCOL, "captured_at": now.isoformat(), "baseline": baseline,
        "challenger": select_candidate(prediction.get("markets") or [], match, now, price_first=price_first),
    }


def _paired_roi_interval(rows):
    """Bootstrap paired ROI differences by match day to preserve daily clusters."""
    import random
    blocks = {}
    for row in rows:
        value = row.get("evaluation") or {}
        stamp = _hybrid_dt(row.get("commence_time"))
        if row.get("state") != "resolved" or not value.get("challenger") or not stamp:
            continue
        gap = value["challenger"]["unit_return"] - value["baseline"]["unit_return"]
        blocks.setdefault(stamp.date(), []).append(gap)
    if len(blocks) < 10:
        return None
    days = [(sum(values), len(values)) for values in blocks.values()]
    rng = random.Random(260113)
    samples = []
    for _ in range(1000):
        draw = rng.choices(days, k=len(days))
        samples.append(100 * sum(total for total, _ in draw) / sum(n for _, n in draw))
    samples.sort()
    return {"low": round(samples[25], 2), "high": round(samples[974], 2), "days": len(days),
            "matches": sum(n for _, n in days)}


def summarize(rows):
    settled = [r["evaluation"] for r in rows if r.get("state") == "resolved" and r.get("evaluation")]
    both = [v for v in settled if v.get("challenger")]
    same_target = [v for v in both if v.get("same_selection") and all(
        "brier" in v[arm] and "log_loss" in v[arm] for arm in ("baseline", "challenger")
    )]
    def metrics(values, events):
        n = len(values)
        won = sum(v["result"] == "won" for v in values)
        lost = sum(v["result"] == "lost" for v in values)
        net = sum(v["unit_return"] - 1 for v in values)
        return dict(bets=n, won=won, lost=lost, void=n-won-lost,
                    win_rate=round(100*won/(won+lost), 2) if won+lost else None,
                    roi=round(100*net/n, 2) if n else None,
                    net_per_100_events=round(100*net/events, 2) if events else None)
    arms = {a: metrics([v[a] for v in settled if v.get(a)], len(settled))
            for a in ("baseline", "challenger")}
    paired = {a: metrics([v[a] for v in both], len(both)) for a in arms}
    competitions = {}
    for row in rows:
        value = row.get("evaluation") or {}
        if row.get("state") != "resolved" or not value.get("challenger") or not row.get("sport_key"):
            continue
        competitions.setdefault(row["sport_key"], []).append(value)
    by_competition = [
        {"competition": key, "paired": len(values),
         **{arm: metrics([value[arm] for value in values], len(values)) for arm in arms}}
        for key, values in sorted(competitions.items(), key=lambda item: (-len(item[1]), item[0]))
    ]
    return {
        "by_competition": by_competition,
        "paired_roi_interval": _paired_roi_interval(rows),
        "protocol": PROTOCOL, "observed": len(rows), "resolved": len(settled),
        "pending": len(rows)-len(settled), "paired": len(both),
        "passed": len(settled)-len(both),
        "coverage": round(100*len(both)/len(settled), 1) if settled else None,
        "different_choices": sum(not v["same_selection"] for v in both),
        "min_review_pairs": MIN_EVIDENCE, "arms": arms, "same_event_arms": paired,
        "identical_market_count": len(same_target),
        "probability_metrics": {
            a: {m: round(sum(v[a][m] for v in same_target)/len(same_target), 5) if same_target else None
                for m in ("brier", "log_loss")} for a in arms
        },
        "automatic_promotion": False,
    }


def compare_premier_league_selection(official, observed):
    """Score the same pre-match 1X2 selection against all three forecasts."""
    if observed.get("sport_key") != "soccer_epl" or official.get("sport_key") != "soccer_epl":
        return None
    if not official.get("is_primary_official") or not official.get("match_id"):
        return None
    if str(official["match_id"]) != str(observed.get("match_id")):
        return None

    snapshot = official.get("official_snapshot")
    if not isinstance(snapshot, dict) or snapshot.get("market") != "h2h":
        return None
    kickoff = _hybrid_dt(observed.get("commence_time"))
    published_at = _hybrid_dt(official.get("official_frozen_at"))
    observed_at = _hybrid_dt(observed.get("captured_at"))
    if not (kickoff and published_at and observed_at and max(published_at, observed_at) < kickoff):
        return None
    if _hybrid_dt(snapshot.get("commence_time")) != kickoff:
        return None
    if any(snapshot.get(side) != observed.get(side) for side in ("home_team", "away_team")):
        return None

    selected = snapshot.get("pick_raw") or snapshot.get("team") or snapshot.get("pick")
    if not isinstance(selected, str):
        return None
    result = (observed.get("evaluation") or {}).get("outcome")
    outcomes = {observed.get("home_team"), observed.get("away_team"), "Draw"}
    if selected not in outcomes or result not in outcomes:
        return None
    if official.get("result") != ("won" if selected == result else "lost"):
        return None
    official_probability = _number(snapshot.get("estimated_win_probability"))
    if official_probability is None or not 0 <= official_probability <= 100:
        return None
    if snapshot.get("probability_basis") not in (None, "unconditional"):
        return None
    probabilities = {"official": official_probability / 100}
    for name, field in (("score_model", "sport_probabilities"), ("market", "market_probabilities")):
        distribution = observed.get(field)
        if not isinstance(distribution, dict) or outcomes != distribution.keys():
            return None
        values = {key: _number(value) for key, value in distribution.items()}
        if any(value is None or not 0 <= value <= 1 for value in values.values()):
            return None
        if not math.isclose(sum(values.values()), 1, abs_tol=0.001):
            return None
        probabilities[name] = values[selected]
    won = selected == result
    return {
        "match_id": str(official["match_id"]),
        "selection": selected,
        "won": won,
        "probabilities": probabilities,
        "brier": {name: (probability - won) ** 2 for name, probability in probabilities.items()},
    }


async def premier_league_archive_report(db, start, end):
    """Read the recorded forecasts without changing any publication state."""
    scope = {
        "sport_key": "soccer_epl",
        "commence_time": {"$gte": start.isoformat(), "$lte": end.isoformat()},
    }
    observed = await db.observed_forecasts.find(
        {**scope, "evaluation.outcome": {"$exists": True}}, {"_id": 0}
    ).sort([("captured_at", 1), ("_id", 1)]).limit(1000).max_time_ms(5000).to_list(length=1000)
    by_fixture = {}
    for forecast in observed:
        match_id = forecast.get("match_id")
        kickoff = _hybrid_dt(forecast.get("commence_time"))
        captured = _hybrid_dt(forecast.get("captured_at"))
        if match_id and kickoff and captured and captured < kickoff:
            by_fixture.setdefault((str(match_id), kickoff), forecast)

    paired = {}
    if by_fixture:
        ids = sorted({match_id for match_id, _ in by_fixture})
        official = await db.predictions_history.find(
            {**scope, "match_id": {"$in": ids}, "is_primary_official": True,
             "official_snapshot.market": "h2h"},
            {"_id": 0, "match_id": 1, "sport_key": 1, "official_snapshot": 1,
             "is_primary_official": 1, "official_frozen_at": 1, "result": 1},
        ).sort([("official_frozen_at", 1), ("_id", 1)]).limit(1000).max_time_ms(5000).to_list(length=1000)
        for selection in official:
            snapshot = selection.get("official_snapshot") or {}
            key = (str(selection.get("match_id")), _hybrid_dt(snapshot.get("commence_time")))
            if key in by_fixture and key not in paired:
                row = compare_premier_league_selection(selection, by_fixture[key])
                if row:
                    paired[key] = row

    count = len(paired)
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "settled_observations": len(by_fixture),
        "comparable_matches": count,
        "brier": {
            name: round(sum(row["brier"][name] for row in paired.values()) / count, 5) if count else None
            for name in ("official", "score_model", "market")
        },
        "automatic_promotion": False,
    }


def contract(r):
    return r.get("market"), r.get("pick_raw"), r.get("pick_point"), r.get("team")


def comparison_prices(match, now, family, allowed):
    """Identical full-time contracts with paired prices and original timestamps."""
    from prediction_engine import (_fresh_football_quotes, _quoted_market_candidates,
                                   _canonical_market_key, _SUPPORTED_QUOTED_MARKETS, _filtered_bookmakers)
    home, away, sport = match["home_team"], match["away_team"], match["sport_key"]
    books = _fresh_football_quotes({**match, "bookmakers": _filtered_bookmakers(match)}, now)
    # Enforce the trial's shorter freshness window for every contributing price.
    for b in books:
        for m in b["markets"]:
            def recent(o):
                at = _hybrid_dt(o.get("_quote_updated_at", m.get("last_update") or b.get("last_update")))
                return at and 0 <= (now-at).total_seconds() <= MAX_QUOTE_AGE
            m["outcomes"] = [o for o in m["outcomes"] if recent(o)]
    received = {_canonical_market_key(m["key"]) for b in match.get("bookmakers", [])
                for m in b.get("markets", []) if m.get("key")}
    # Football 1X2 requires the draw in each operator's complete market.
    if family == "football":
        for b in books:
            b["markets"] = [m for m in b["markets"] if m.get("key") != "h2h" or
                {o.get("name") for o in m["outcomes"]} == {home,away,"Draw"}]
    prices = {contract(q):q for market in sorted(received & allowed & set(_SUPPORTED_QUOTED_MARKETS))
              for q in _quoted_market_candidates(market, books, home, away, sport_key=sport)}
    return prices, received


def multisport_trial(match, prediction, now):
    """Experimental comparison only. Compare like-for-like lines, never fill empty ranks."""
    kickoff = _hybrid_dt(match.get("commence_time"))
    if not kickoff or now >= kickoff or not match.get("id") or any(
            x.get(k) for x in (match, prediction) for k in ("is_live", "is_finished")):
        return None
    home, away = match.get("home_team"), match.get("away_team")
    if not home or not away or home == away:
        return None
    sport = str(match.get("sport_key") or "")
    model = prediction.get("multi_market") or {}
    if model.get("limited_sample") or (model.get("recent_evidence") or {}).get("cross_competition"):
        return None
    families = {"soccer": "football", "basketball": "basketball", "icehockey": "hockey",
                "americanfootball": "american_football", "baseball": "baseball", "tennis": "tennis", "volleyball":"volleyball"}
    family = families.get(sport.split("_")[0])
    if not family or model.get("metric_family", family) != family:
        return None
    allowed = {"h2h", "spreads", "totals", "team_totals"}
    sources = {"observed_score_scenarios_pilot"}
    if family == "football":
        allowed |= {"draw_no_bet", "double_chance", "btts"}
        sources = {"recent_form_pilot", "dixon_coles_pilot"}
    elif family in ("tennis","volleyball"):
        allowed, sources = {"h2h"}, {f"observed_{family}_form_pilot"}
    elif family == "american_football":
        allowed.remove("h2h")
    prices, received = comparison_prices(match, now, family, allowed)
    ranked, checked, conflict, failed = {}, {}, set(), {}
    for r in (model.get("analysis") or []) + (prediction.get("markets") or []) + (model.get("choices") or []):
        key = contract(r)
        q = prices.get(key)
        if not q or r.get("synthetic") or r.get("probability_source") not in sources:
            continue
        if (_number(r.get("evidence_team_games")) or 0) < 6:
            continue
        probs = _probabilities(r)
        if not probs or probs[1] >= 100:
            continue
        if key in checked and checked[key] != probs:
            conflict.add(key)
        checked[key] = probs
        win,push = probs
        # Compare conditional probabilities only on equivalent refund rules.
        implied = q["model_probability"]
        if abs(100*win/(100-push) - implied) > 20:
            failed[key] = "consistency"
            continue
        candidate = dict(q, estimated_win_probability=win, push_probability=push,
                         probability_source=r["probability_source"], probability_basis="unconditional")
        reason, evaluated = _evaluate_line(candidate, match, now)
        if reason:
            failed[key] = reason
        if evaluated:
            frozen = evaluated[-1]
            frozen["market_probability"] = round(implied*(100-push)/100, 2)
            ranked[key] = {**q, **frozen, "quote_status":"fresh",
                           "evidence_team_games":r["evidence_team_games"]}
    ordered = sorted((v for k,v in ranked.items() if k not in conflict),
                     key=lambda v:(-v["estimated_win_probability"],-v["num_books"],str(contract(v))))
    failures = [reason for k,reason in failed.items() if k not in conflict]
    blocker = None if ordered or not checked else max(failures, key=_CHECKS.index, default="evidence")
    return {"match_id":match["id"], "sport_key":sport, "captured_at":now.isoformat(),
            "blocker":blocker,
            "commence_time":kickoff.isoformat(), "received":sorted(received),
            "unsupported":sorted(received-allowed), "quoted_lines":len(prices),
            "compared_markets":sorted({key[0] for key in checked}),
            "compared_lines":len(checked), "conflicting_lines":len(conflict),
            "ranked":ordered, "selection":ordered[0] if ordered else None,
            "evaluation_only":True}

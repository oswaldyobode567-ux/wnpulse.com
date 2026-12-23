"""Descriptive audit of frozen pre-match selections, independent of the winners showcase."""
from collections import defaultdict
from math import isfinite, sqrt

from conversion_metrics import record_published_roi, published_roi


def probability(row):
    # A ranking score or conditional market probability isn't a win forecast.
    frozen = row.get("official_snapshot")
    source = frozen if row.get("is_primary_official") and isinstance(frozen, dict) else row
    value = source.get("estimated_win_probability")
    if value is None and source.get("probability_basis") == "unconditional":
        value = source.get("model_probability")
    if type(value) in (float, int) and isfinite(value) and 0 <= value <= 100:
        return value


def wilson(wins, n):
    z = 1.96
    p = wins / n
    center = p + z*z/(2*n)
    radius = z * sqrt((p*(1-p)+z*z/(4*n))/n)
    return [round(100*(center+sign*radius)/(1+z*z/n), 1) for sign in (-1, 1)]


def summarize(official):
    bands, groups = defaultdict(list), defaultdict(list)
    forecasts = []
    for row in official:
        result = row.get("result")
        if result not in ("won", "lost", "void", "pending"):
            continue
        key = (row.get("sport_key") or "unknown", row.get("market") or "unknown")
        groups[key].append(row)
        value = probability(row)
        if value is None or result == "pending":
            continue
        # A refund is a non-win for unconditional probability only. No stake in ROI.
        entry = (value/100, int(result == "won"))
        forecasts.append(entry)
        bands[min(90, int(value//10)*10)].append(entry)

    def measures(entries):
        n = len(entries)
        if not n:
            return {"n": 0}
        wins = sum(y for _, y in entries)
        return {"n": n, "expected": round(100*sum(p for p, _ in entries)/n, 1),
                "observed": round(100*wins/n, 1), "interval": wilson(wins, n),
                "brier": round(sum((p-y)**2 for p,y in entries)/n, 5)}

    breakdown = []
    for (league, market), entries in groups.items():
        bucket = {}
        wins = n = pending = 0
        for row in entries:
            result = row["result"]
            pending += result == "pending"
            n += result in ("won", "lost")
            wins += result == "won"
            record_published_roi(bucket, result, row.get("pick_odds"))
        breakdown.append({"league": league, "name": entries[0].get("sport_title") or league,
                          "market": market, "n": n, "won": wins, "pending": pending,
                          "rate": round(100*wins/n, 1) if n else None, **published_roi(bucket)})
    breakdown.sort(key=lambda r: (-r["n"], r["league"], r["market"]))
    return {"overall": measures(forecasts),
            "bands": [{"lower": k, **measures(v)} for k,v in sorted(bands.items())],
            "competitions": breakdown}


def temporal_check(entries, split, parse):
    """Fit on known outcomes before the split. Compare both probabilities on identical later events."""
    training = defaultdict(list)
    later = []
    for row, sport in entries:
        prob = probability(row)
        start = parse(row.get("commence_time"))
        end = parse(row.get("reconciled_at"))
        if (prob is None or not start or not end or end < start or not row.get("market")
                or not sport or not row.get("model_version") or row.get("result") not in ("won","lost","void")):
            continue
        key = (sport, row["market"], row["model_version"], min(9, int(prob//10)))
        observed = int(row["result"] == "won")
        if end < split:
            training[key].append(observed - prob/100)
        elif start >= split:
            later.append((key, prob/100, observed))

    # Shrink towards no adjustment and limit the correction to five percentage points.
    adjustments = {key: max(-.05, min(.05, sum(samples)/(len(samples)+100)))
                   for key, samples in training.items() if len(samples) >= 30}
    errors = []
    for key, p, observed in later:
        if key not in adjustments:
            continue
        adjustment = adjustments[key]
        adjusted = max(0., min(1., p + adjustment))
        errors.append(((p-observed)**2, (adjusted-observed)**2))
    return {"split": split.isoformat(), "n": len(errors), "candidates": len(later),
            "baseline": round(sum(e[0] for e in errors)/len(errors), 6) if errors else None,
            "adjusted": round(sum(e[1] for e in errors)/len(errors), 6) if errors else None}

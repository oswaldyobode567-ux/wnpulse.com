"""Run from backend with python -m scripts.replay_form path/to/openfootball/season/*.json.

Each file covers one league-season. No training on the evaluation period.
"""
from collections import defaultdict, deque
import json
from itertools import groupby
from statistics import mean
from sys import argv

from form_trial import brier, forecast


def replay(games):
    history = defaultdict(lambda: deque(maxlen=10))
    seen = set()
    for date, daily in groupby(sorted(games, key=lambda g: g["date"]), key=lambda g: g["date"]):
        finished = []
        for game in daily:
            teams = tuple(game[k] for k in ("team1", "team2"))
            score = game.get("score")
            ft = score.get("ft") if isinstance(score, dict) else score
            if (not ft or len(ft) != 2 or not all(type(n) is int and n >= 0 for n in ft)
                    or (date, teams) in seen or teams[0] == teams[1]):
                continue
            seen.add((date, teams))
            finished.append((teams, ft))
            samples = [history[t] for t in teams]
            if min(map(len, samples)) < 6:
                continue
            stats = [dict(matches=len(sample), goals_for=sum(g[0] for g in sample),
                          goals_against=sum(g[1] for g in sample)) for sample in samples]
            estimate = forecast(*stats)
            h, a = ft
            outcome = 0 if h > a else 1 if h == a else 2
            yield brier([.44, .26, .30], outcome), brier(estimate, outcome)
        # No same-day result can contribute to another forecast on that date.
        for (home, away), (h, a) in finished:
            history[home].append((h, a))
            history[away].append((a, h))


if __name__ == "__main__":
    total = []
    for path in argv[1:]:
        with open(path) as src:
            scores = list(replay(json.load(src)["matches"]))
        if scores:
            print(path, len(scores), *map(mean, zip(*scores)))
            total.extend(scores)
    if not total:
        raise SystemExit("No eligible matches")
    print("All (n, fixed Brier, form Brier)", len(total), *map(mean, zip(*total)))

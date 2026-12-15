"""Offline forecast validation. Supply a JSON array of predictions_history records
on stdin and an ISO UTC split timestamp and model version as arguments.
No writes, account fields, live odds requests or automatic model promotion.
"""
from collections import defaultdict
from datetime import datetime
import json
import math
import statistics
import sys


def stamp(value):
    dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if dt.tzinfo is None:
        raise ValueError("timezone required")
    return dt


def validate(rows, cutoff, version):
    first = {}
    groups = defaultdict(lambda: [[], []])
    for row in rows:
        try:
            league, market = row['sport_key'], row['market']
            if not league or not market or league.lower().startswith('mma'):
                continue
            if row.get('model_version') != version or not row.get('is_primary_official'):
                continue
            event = row.get('official_event_id') or row.get('match_id')
            captured = stamp(row['created_at'])
            if not event or captured >= stamp(row['commence_time']):
                continue
            key = league, market, event
            if key not in first or captured < first[key][0]:
                first[key] = captured, row
        except (KeyError, ValueError, TypeError, AttributeError):
            continue
    for (league, market, _), (created, row) in first.items():
        try:
            settled = stamp(row['reconciled_at'])
            p = float(row['estimated_win_probability']) / 100
            if settled < stamp(row['commence_time']) or not 0 <= p <= 1:
                continue
            if row['result'] not in ('won', 'lost') or row.get('push_probability',0) not in (0,None):
                continue
            if created < cutoff <= settled:
                continue
            side = row.get('pick_raw') if market.startswith(('totals','team_totals')) else 'all'
            groups[league, market, side][int(created >= cutoff)].append((p, int(row['result']=='won')))
        except (KeyError, ValueError, TypeError, AttributeError):
            continue
    for (league, market, side), (train, test) in groups.items():
        report = dict(league=league, market=market, side=side, train=len(train), test=len(test), status='insufficient')
        if train and test:
            # Regularize the intercept with 100 neutral pseudo-observations.
            delta = sum(y-p for p,y in train)/(len(train)+100)
            differences = [(p-y)**2-(max(0,min(1,p+delta))-y)**2 for p,y in test]
            gain = statistics.mean(differences)
            report.update(offset=delta, brier_gain=gain, predicted=statistics.mean(p for p,y in test),
                          observed=statistics.mean(y for p,y in test))
            if min(len(train),len(test)) >= 100:
                se = statistics.stdev(differences)/math.sqrt(len(test))
                report['status'] = 'review_only' if gain > 2*se else 'keep'
        yield report


if __name__ == '__main__':
    print(json.dumps(list(validate(json.load(sys.stdin), stamp(sys.argv[1]), sys.argv[2])), indent=2))

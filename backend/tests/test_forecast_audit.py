from datetime import datetime, timezone, timedelta
from forecast_audit import summarize, probability
from conversion_metrics import summarize_journeys, buyer_cohorts


def test_frozen_probabilities_and_conditional_exclusions():
    row = dict(is_primary_official=True, estimated_win_probability=82, confidence=87,
               official_snapshot={"estimated_win_probability": 51})
    assert probability(row) == 51
    assert probability(dict(row, official_snapshot={})) is None
    assert probability(dict(model_probability=72, probability_basis="conditional_on_no_draw")) is None
    assert probability(dict(model_probability=72, probability_basis="unconditional")) == 72
    for value in (True, None, -2, 102, float("nan")):
        assert probability(dict(estimated_win_probability=value, confidence=84)) is None


def test_audit_denominators_and_bands():
    row = dict(sport_key="soccer_epl", market="totals", pick_odds=2.2, estimated_win_probability=50)
    rows = [dict(row, result=r) for r in ("won","lost","void","pending")]
    report = summarize(rows)
    assert report["overall"]["brier"] == .25
    assert report["overall"]["observed"] == 33.3
    assert report["bands"][0]["n"] == 3
    group, = report["competitions"]
    assert group["n"] == 2 and group["pending"] == 1 and group["roi_percent"] == 10
    assert summarize([dict(row, result="won", estimated_win_probability=100)])["bands"][0]["lower"] == 90
    assert summarize([])["overall"] == {"n": 0}


def test_wero_cohorts_are_verified_and_deduplicated():
    now = datetime.now(timezone.utc)
    visits = [dict(_id="v", started_at=now-timedelta(hours=3), source="fb_pro")]
    payment = dict(user_id="a", reference="first", journey_id="v", status="approved",
                   created_at=now-timedelta(hours=2), payment_status="approved", payment_provider="manual_wero",
                   activation_applied=True, wero_verified_at=now-timedelta(hours=1))
    parse = lambda value: value
    for change in (dict(wero_verified_at=None), dict(activation_applied=False), dict(status="pending"),
                   dict(payment_status="refunded"), dict(payment_environment="test")):
        assert summarize_journeys(visits,[dict(payment,**change)],now,parse)["totals"]["paid"] == 0
    assert summarize_journeys(visits,[payment,payment],now,parse)["totals"]["paid"] == 1
    assert buyer_cohorts(visits,[payment,payment],now,parse) == ({"fb_pro":1},{})
    later = dict(payment, journey_id=None, reference="next", wero_verified_at=now)
    assert buyer_cohorts(visits,[later,payment],now,parse) == ({"fb_pro":1},{"fb_pro":1})


def test_recalibration_frozen_in_time():
    from forecast_audit import temporal_check
    split = datetime.now(timezone.utc)
    row = dict(market="h2h", model_version="v1", estimated_win_probability=60,
               commence_time=split-timedelta(days=1), reconciled_at=split-timedelta(hours=15),result="won")
    late = dict(row,commence_time=split,reconciled_at=split+timedelta(hours=1))
    inputs = [(row,"football")]*29 + [(late,"football"), (late,"basketball"),
        (dict(row,reconciled_at=split+timedelta(minutes=1)),"football"),
        (dict(row,model_version="old"),"football")]
    assert temporal_check(inputs,split,lambda x:x)["n"] == 0
    report = temporal_check(inputs+[(row,"football")],split,lambda x:x)
    assert report["n"] == 1 and report["baseline"] == .16 and report["adjusted"] == .1225

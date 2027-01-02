from datetime import datetime, timezone, timedelta
from unittest.mock import patch, AsyncMock

import pytest

import match_forecast as mf

NOW = datetime.now(timezone.utc)
MATCH = dict(id="fixture", sport_key="soccer_epl", home_team="Leeds United", away_team="Everton",
             commence_time=(NOW + timedelta(hours=2)).isoformat(), sport_title="EPL")
PRED = {**MATCH, "match_id": MATCH["id"], "pick": None, "multi_market": {"outcomes_1x2": [55.85, 26.3, 17.85]}}


def test_model_even_without_a_price_and_compares_other_markets():
    assert mf.best_outcome(MATCH, [33.15, 26.19, 40.66], "model") == dict(
        market="double_chance", side="X2", probability=66.85, source="model")
    other = dict(market="btts", pick_raw="Yes", estimated_win_probability=74, push_probability=0)
    assert mf.best_outcome(MATCH, [35, 29, 36], "model", [other])["market"] == "btts"
    total = dict(other, market="totals", pick_raw="Over", pick_point=1.5, pick_odds=1.02, selection_available=True)
    assert mf.best_outcome(MATCH, [35, 29, 36], "model", [total])["market"] == "double_chance"
    total["pick_odds"] = 1.31
    assert mf.best_outcome(MATCH, [35, 29, 36], "model", [total])["point"] == 1.5
    assert not mf.best_outcome(MATCH, [30, 20, 40], "model")
    assert mf.best_outcome({"sport_key":"basketball_nba"}, [40,60], "model")["side"] == "away"


def test_consensus_removes_margin_and_rejects_stale_incomplete_or_duplicate_books():
    rows = [{"name": t, "price": n} for t, n in [("Leeds United",2),("Draw",4),("Everton",3)]]
    book = dict(key="a", markets=[dict(key="h2h", outcomes=rows)], last_update=NOW.isoformat())
    match = dict(MATCH, bookmakers=[book, book.copy()])
    assert not mf.consensus(match, NOW)
    single = mf.consensus(match, NOW, allow_single=True)
    assert single["source"] == "single" and single["sample"] == 1
    match["bookmakers"][1]["key"] = "b"
    assert mf.consensus(match, NOW)["probability"] == 69.23
    rows[0]["_quote_updated_at"] = (NOW-timedelta(days=1)).isoformat()
    assert not mf.consensus(match, NOW)
    assert not mf.consensus(match, NOW, allow_single=True)
    rows.pop(0)
    assert not mf.consensus(match, NOW)


def test_calendar_only_uses_completed_results_in_same_league():
    rows = {i: dict(status="finished", sport="ice-hockey", sport_title="AHL",
                    home_team="A", away_team="B", home_score=1, away_score=2,
                    commence_time=(NOW-timedelta(days=i)).isoformat()) for i in range(9)}
    rows[1]["status"] = "live"
    rows[2]["sport_title"] = "SHL"
    rows[9] = rows[3]
    game = dict(MATCH, sport_title="AHL", sport_key="icehockey_minor_leagues",
                home_team="A", away_team="B", schedule_only=True)
    view = mf.build([game], [], lambda _: None, rows, NOW)["fixture"]
    assert view["source"] == "form" and view["side"] == "away" and view["sample"] == 6
    assert not mf.build([game], [], lambda _: None, {}, NOW)


def test_projection_never_overrides_or_settles_a_pick():
    snapshot = {"forecasts": {"fixture": {"side":"home"}}}
    for props in [dict(pick="A"),dict(locked=True),dict(is_live=True),dict(is_finished=True),dict(has_prediction=True)]:
        assert "forecast" not in mf.attach(props, MATCH, snapshot, NOW)
    assert "forecast" not in mf.attach({}, MATCH, snapshot, NOW+timedelta(days=1))
    assert not mf.build([MATCH], [dict(PRED,pick="A")], lambda _: [70,30], {}, NOW)


@pytest.mark.asyncio
async def test_catalogue_and_sheet_agree_without_mutating_official_records():
    import server
    snap = dict(matches=[MATCH], predictions=[PRED], calibration={},
                forecasts=mf.build([MATCH], [PRED], server._sporting_outlook, {}, NOW))
    for paid in (True,False):
        pred = server._render_matches(snap, {}, paid, True)[0]["prediction"]
        assert pred["forecast"]["probability"] == 82.15 and not pred["has_prediction"] and not pred["pick"]
        assert "forecast" not in PRED
    with patch.object(server, "_catalogue_snapshot", AsyncMock(return_value=(snap,"warm"))), \
         patch.object(server, "_get_user_from_payload", AsyncMock(return_value=None)), \
         patch.object(server, "_discovery_manifest", AsyncMock(return_value={})):
        sheet = await server.get_single_match("fixture",None)
        assert sheet["prediction"]["forecast"] == pred["forecast"]


def test_calendar_alias_preserves_consistent_form():
    games = [("day","farjestads bk","timraa ik",3,2)] * 8
    rows = {("ice-hockey","Sweden - SHL"): [(d, mf.team_name(h, "Sweden - SHL"),
        mf.team_name(a,"Sweden - SHL"), x, y) for d,h,a,x,y in games]}
    match = dict(MATCH, sport_title="SHL", sport_key="icehockey_sweden_hockey_league",
                 home_team="Färjestad BK", away_team="Timrå IK")
    assert mf.form(match, rows) == mf.form(dict(match, sport_title="Sweden - SHL",
        sport_key="icehockey_minor_leagues", home_team="Farjestads BK", away_team="Timraa IK"), rows)
    assert mf.form(match, rows)["source"] == "form"


def test_unpriced_favourite_cover_does_not_beat_a_supported_goals_line():
    line = dict(market="totals", pick_raw="Over", pick_point=2.5, estimated_win_probability=74,
                push_probability=0, selection_available=True, pick_odds=1.26, evidence_team_games=12)
    values = [8.99, 12, 79.01]
    pick = mf.best_outcome(MATCH, values, "model", [line])
    assert pick["market"] == "totals" and pick["probability"] == 74
    assert "pick_odds" not in pick
    priced = dict(line, market="h2h", pick_raw=MATCH["away_team"], pick_point=None, estimated_win_probability=79.01)
    assert mf.best_outcome(MATCH, values, "model", [line, priced])["side"] == "away"
    assert mf.best_outcome(MATCH, values, "model", [line, dict(priced,pick_odds=1.15)])["market"] == "totals"
    assert mf.best_outcome(MATCH, values, "model", [dict(line, estimated_win_probability=44)])["side"] == "away"


def test_reloading_history_does_not_freeze_a_partial_projection():
    forecasts = {"fixture":dict(market="double_chance", side="1X", probability=93, source="model", quality="rich")}
    pending, = mf.publication_rows([MATCH], [PRED], forecasts, NOW, warming=True)
    assert not pending["pick"]
    frozen, = mf.publication_rows([MATCH], [PRED], forecasts, NOW)
    assert frozen["label"] != "safe" and frozen["confidence"] == 93

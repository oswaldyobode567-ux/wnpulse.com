from datetime import datetime, timedelta, timezone
from copy import deepcopy
from unittest.mock import patch

import pytest
import football_trial as trial

NOW = datetime.now(timezone.utc)
GRID = [(2,0,.4),(1,1,.25),(1,0,.15),(0,0,.1),(0,2,.1)]


def fixture(over=1.5, under=2.6):
    market = dict(key="alternate_totals",outcomes=[
        dict(name="Over",point=1.5,price=over),dict(name="Under",point=1.5,price=under)])
    return dict(id="game",sport_key="soccer_test",home_team="Alpha",away_team="Beta",
                commence_time=(NOW+timedelta(hours=1)).isoformat(),
                bookmakers=[dict(key=str(i),last_update=NOW.isoformat(),markets=[deepcopy(market)]) for i in range(3)])


def assess(match, prior=None):
    with patch.object(trial,"_basis",return_value=(GRID,"recent_form_pilot")):
        return trial.assess(match,{},NOW,prior or {})


def test_prices_are_independent_of_probability():
    game = fixture()
    before = deepcopy(game)
    review = assess(game)
    assert game == before
    pick, = review["choices"]
    assert (pick["market"],pick["pick_point"],pick["pick_raw"]) == ("totals",1.5,"Over")
    assert pick["estimated_win_probability"] == 75
    assert assess(fixture(1.20))["choices"] == []
    assert assess(fixture(1.20))["lines"][0]["estimated_win_probability"] == 75
    assert all(r["pick_odds"] >= 1.20 for r in assess(fixture(1.02))["lines"])
    for row in trial.display_lines(review):
        assert row["verified_price"] and row["analysis_only"] and not row["selection_available"]
        assert not {"adjusted","sample","probability_source","best_bookmaker","num_books"} & row.keys()


@pytest.mark.parametrize("reason",["duplicate","missing","stale","future","wrong_line","kickoff","in_play","half","no_draw"])
def test_require_fresh_complete_comparable_quotes(reason):
    m = fixture()
    book = m["bookmakers"][2]
    market = book["markets"][0]
    if reason=="duplicate": book["key"]="1"
    if reason=="missing": market["outcomes"].pop()
    if reason=="stale": market["outcomes"][1]["_quote_updated_at"]=(NOW-timedelta(minutes=91)).isoformat()
    if reason=="future": book["last_update"]=(NOW+timedelta(minutes=1)).isoformat()
    if reason=="wrong_line": market["outcomes"][1]["point"]=2.5
    if reason=="kickoff": m["commence_time"]=NOW.isoformat()
    if reason=="in_play": m["is_live"]=True
    if reason=="half": market["key"]="totals_h1"
    if reason=="no_draw":
        for b in m["bookmakers"]:
            b["markets"]=[dict(key="h2h",outcomes=[dict(name="Alpha",price=1.4),dict(name="Beta",price=3)])]
    assert assess(m) is None


def test_complementary_only_and_probability_first():
    game = fixture(1.55)
    for book in game["bookmakers"]:
        book["markets"].append(dict(key="btts",outcomes=[dict(name="Yes",price=3.0),dict(name="No",price=1.45)]))
    rows = assess(game)["choices"]
    assert [r["market"] for r in rows] == ["totals","btts"]
    over = rows[0]
    sample = {trial.segment(game,over):dict(n=100,bias=1000)}
    assert assess(game,sample)["choices"][0]["market"] == "btts"
    home = dict(market="h2h",pick_raw="Alpha")
    protected = dict(market="spreads",pick_raw="Alpha",pick_point=1.5)
    assert not trial._compatible([home,protected],GRID,game)
    assert not trial._compatible([home,dict(market="double_chance",pick_raw="X2")],GRID,game)
    assert not trial._compatible([over,dict(over,pick_point=2.5)],GRID,game)


def test_history_is_past_only_per_market_and_fixture():
    key = ["soccer_test","totals","Over",1.5,None,"recent_form_pilot"]
    line = dict(segment=key,p=80,result="lost")
    doc = dict(protocol=trial.PROTOCOL,state="resolved",match_id="1",captured_at=(NOW-timedelta(hours=6)).isoformat(),
               commence_time=(NOW-timedelta(hours=5)).isoformat(),resolved_at=(NOW-timedelta(hours=3)).isoformat(),
               evaluation=dict(lines=[line,line]))
    rows = [dict(doc,match_id=str(i)) for i in range(29)]
    sample = trial.history(rows+[doc,dict(doc,match_id="future",resolved_at=NOW.isoformat())],NOW)
    assert sample[tuple(key)]["n"] == 29 and trial._correction(sample[tuple(key)]) == 0
    sample = trial.history(rows+[dict(doc,match_id="30")],NOW)
    assert trial._correction(sample[tuple(key)]) == 4
    assert trial._correction(dict(n=80,bias=-60)) == 0
    assert trial.segment(fixture(),dict(market="totals",pick_raw="Over",pick_point=2.5,probability_source=key[-1])) not in sample


def test_observation_report_and_abstention():
    game = fixture()
    published = dict(assess(game)["lines"][1],match_id="game",is_primary_official=True,official_frozen_at=NOW.isoformat())
    before = deepcopy(published)
    with patch.object(trial,"_basis",return_value=(GRID,"recent_form_pilot")):
        row, = trial.collect([game],[published],{},NOW,{},lambda g:g["id"])
    assert before == published
    report = trial.report([row],NOW)
    assert report["paired"]==0 and report["upcoming"][0]["compared"]==2
    result = trial.settle(row,2,0)
    assert result["baseline"]["result"]=="lost" and result["challenger"]["result"]=="won"
    settled = dict(row,state="resolved",evaluation=result)
    report = trial.report([settled],NOW)
    assert report["changed"]==report["paired"]==1 and not report["automatic_promotion"]
    assert len(report["segments"])==2 and report["arms"]["challenger"]["roi"]==50
    row["comparison"]["challenger"]=None
    report = trial.report([dict(settled,evaluation=trial.settle(row,2,0))],NOW)
    assert report["baseline_only"]==1 and report["paired"]==0


def test_recent_verified_scores_no_estimates():
    def side(venue):
        return [dict(id=str(i),date=(NOW-timedelta(days=i+1)).isoformat(),
                     goals_for=2,goals_against=1,venue=venue) for i in range(8)]
    stats = dict(real_data_used=True,history_home=side("home"),history_away=side("away"))
    with patch.object(trial.engine,"lookup_real_stats",return_value=stats):
        assert trial.assess(fixture(),{},NOW,{})["lines"]
        stats["estimated_ai"]=True
        assert trial.assess(fixture(),{},NOW,{}) is None


@pytest.mark.asyncio
async def test_subscriber_sheet_without_published_selection_and_private_report():
    import server
    from unittest.mock import AsyncMock
    game = fixture()
    pred = dict(match_id="game",pick=None,has_prediction=False)
    snapshot = dict(matches=[game],predictions=[pred],calibration={},real_stats_map={})
    with patch.object(server,"_catalogue_snapshot",AsyncMock(return_value=(snapshot,False))), \
         patch.object(server,"_discovery_manifest",AsyncMock(return_value={})), \
         patch("football_context.read_context",AsyncMock(return_value={})), \
         patch.object(trial,"_basis",return_value=(GRID,"recent_form_pilot")), \
         patch.object(server,"_get_user_from_payload",AsyncMock(side_effect=[{"subscription":"pro"},None,{"subscription":"pro"}])):
        pro = (await server.get_single_match("game",{}))["prediction"]
        assert pro["study_only"] and not pro["pick"] and pro["priced_analysis"][0]["verified_price"]
        assert not pro.get("line_comparison") and not pred.get("priced_analysis")
        free = (await server.get_single_match("game",None))["prediction"]
        assert "priced_analysis" not in free
        with pytest.raises(server.HTTPException) as error:
            await server.football_line_report(server.Response(),{})
        assert error.value.status_code == 403


def test_score_must_match_the_frozen_fixture():
    import server
    game = fixture()
    with patch.object(trial,"_basis",return_value=(GRID,"recent_form_pilot")):
        row, = trial.collect([game],[dict(match_id="game")],{},NOW,{},lambda g:g["id"])
    score=dict(game,completed=True,scores=[dict(name="Alpha",score="2"),dict(name="Beta",score="0")])
    assert server._model_comparison_outcome(row,score)["challenger"]["result"]=="won"
    for change in (dict(completed=False),dict(sport_key="soccer_other"),dict(away_team="C"),dict(commence_time=NOW.isoformat())):
        assert server._model_comparison_outcome(row,dict(score,**change)) is None

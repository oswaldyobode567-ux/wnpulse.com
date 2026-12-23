from datetime import datetime, timedelta, timezone
from unittest.mock import patch, AsyncMock
import pytest
import prediction_engine as engine
from stats_service import finished_team_game

CASES = [("basketball","basketball_nba","NBA",110,102), ("hockey","icehockey_nhl","NHL",4,2),
         ("american_football","americanfootball_nfl","NFL",21,17)]


@pytest.mark.parametrize("sport,key,league,h,a",CASES)
def test_finished_games(sport,key,league,h,a):
    stamp = datetime(2026,1,1,22,tzinfo=timezone.utc)
    event = dict(id=2026, date=stamp.isoformat(),status=dict(short="FT"))
    if league=="NFL":
        event["date"] = dict(timestamp=int(stamp.timestamp()))
    game = {"teams":{"home":{"name":"A"},"away":{"name":"B"}},
            "scores":{"home":h if sport=="hockey" else {"total":h},"away":a if sport=="hockey" else {"total":a}},
            "league":{"name":league},**({"game":event} if league=="NFL" else event)}
    row = finished_team_game(game,sport,{key})
    assert (row["score_home"],row["score_away"],row["sport_key"]) == (h,a,key)
    assert not finished_team_game(game,sport,{"other"})
    assert not finished_team_game(dict(game,league={"name":league+" Preseason"}),sport,{key})
    event["status"]["short"]="LIVE"
    assert not finished_team_game(game,sport,{key})


def fixture(sport,key,h,a):
    now = datetime.now(timezone.utc)
    match = dict(id="fixture", sport_key=key,home_team="A",away_team="B",commence_time=(now+timedelta(days=1)).isoformat())
    history = {"status":"ready","metric_family":sport}
    for side in ["home","away"]:
        history[side] = {"recent":[dict(id=side+str(i),venue=side if i%2 else ("away" if side=="home" else "home"),
                date=(now-timedelta(days=i+1)).isoformat(),score_observed_at=now.isoformat(),
                sport_key=key,score_home=h+i%3,score_away=a+i%2) for i in range(10)]}
    return match,history,now


@pytest.mark.parametrize("sport,key,league,h,a",CASES)
def test_team_ranges_and_pairs(sport,key,league,h,a):
    m,history,now = fixture(sport,key,h,a)
    model = engine.observed_score_market_analysis(m,history,{},now)
    c = model["team_context"]
    assert c["home_venue"] == 5 and c["away_games"] == 10
    for bounds in c["ranges"].values():
        assert sorted(bounds) == bounds
    rows = model["analysis"]
    assert all(not x["selection_available"] and x["pick_odds"] is None for x in rows)
    sides = {(x["pick_raw"],x["pick_point"]):x["estimated_win_probability"] for x in rows if x["market"]=="spreads"}
    for (team, point),win in sides.items():
        assert abs(win+sides["B" if team=="A" else "A",-point]-100)<.02
    for row in history["home"]["recent"][:5]:
        row["conflicting"] = True
    assert engine.observed_score_market_analysis(m,history,{},now) is None


@pytest.mark.asyncio
async def test_pro_only_no_official_pick():
    import server
    m,history,now = fixture("basketball","basketball_nba",110,102)
    model = engine.observed_score_market_analysis(m,history,{},now)
    prediction = dict(match_id=m["id"],pick=None,has_prediction=False,multi_market=model)
    snapshot = dict(matches=[m],predictions=[prediction],calibration={})
    with patch.object(server,"_catalogue_snapshot",AsyncMock(return_value=(snapshot,False))), \
         patch.object(server,"_discovery_manifest",AsyncMock(return_value={})), \
         patch.object(server,"_get_user_from_payload",AsyncMock(side_effect=[{"subscription":"pro"},None])):
        paid = (await server.get_single_match(m["id"],{}))["prediction"]
        assert paid["study_only"] and not paid["pick"] and paid["multi_market"]["probabilities"]
        free = (await server.get_single_match(m["id"],None))["prediction"]
        assert not free.get("study_only") and not free.get("multi_market")
    assert not prediction.get("study_only")

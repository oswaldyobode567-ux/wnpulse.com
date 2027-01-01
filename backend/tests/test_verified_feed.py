import ast, hashlib, json, unicodedata
from datetime import datetime, timezone, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
import prediction_engine as engine
from stats_service import observed_result, enrichment_sport

def fixture(key):
    now = datetime.now(timezone.utc)
    match = dict(id="fixture", sport_key=key,home_team="Alpha",away_team="Beta",
                 commence_time=(now+timedelta(hours=2)).isoformat())
    match["bookmakers"] = [dict(key=str(i),last_update=now.isoformat(),markets=[
        dict(key="h2h",outcomes=[dict(name="Alpha",price=1.5),dict(name="Beta",price=2.3)])]) for i in range(3)]
    history = []
    sport = enrichment_sport(match)
    for team in ("Alpha","Beta"):
        for i in range(6):
            scores = (3,1) if team=="Alpha" else (1,3)
            row = observed_result(sport,key,team,"Opponent",*scores,(now-timedelta(days=i+1)).isoformat(),"test")
            row["first_observed_at"] = now.isoformat()
            history.append(row)
    return match,history

@pytest.mark.parametrize("key",["volleyball_test","tennis_atp"])
def test_winner_requires_evidence_and_fresh_prices(key):
    m,h = fixture(key)
    p = engine.verified_predictions([m],{},h)[0]
    assert p["pick"]=="Alpha" and p["confidence"]==80 and p["market_probability"]<80
    assert len(p["recommendations"])==1 and p["market"]=="h2h"
    assert not engine.verified_predictions([m],{},h[:-1])[0]["pick"]
    m["bookmakers"][0]["last_update"] = "2020-01-01T10:00:00Z"
    assert not engine.verified_predictions([m],{},h)[0]["pick"]

@pytest.mark.parametrize("key",["soccer_epl","basketball_nba","icehockey_nhl","americanfootball_nfl","tennis_atp","volleyball_test"])
def test_odds_alone_do_not_publish(key):
    match,_ = fixture(key)
    p = engine.verified_predictions([match],{},[])[0]
    assert not p["pick"] and not p["markets"] and not p["official_track_eligible"]

def functions():
    names = {"_parse_iso","_official_event_key","_official_fixture_key","_official_capture",
             "_official_eligible","_official_history_rows","_calibration_key","_compute_calibration_map"}
    nodes = [n for n in ast.parse((Path(__file__).parents[1]/"server.py").read_text()).body
             if getattr(n,"name",None) in names]
    ns = dict(globals(),Dict=dict,Optional=__import__("typing").Optional,_OFFICIAL_POLICY="test",MODEL_VERSION="test")
    exec(compile(ast.Module(body=nodes,type_ignores=[]),"ledger","exec"),ns)
    return ns

def test_loss_is_not_replaced_by_later_win():
    a=dict(match_id="1",sport_key="soccer_test",home_team="A",away_team="B",pick="A",
           created_at="2026-01-01T10:00Z",commence_time="2026-01-01T12:00Z",result="lost")
    b=dict(a,match_id="2",result="won",pick="B",created_at="2026-01-01T11:00Z")
    assert [r["result"] for r in functions()["_official_history_rows"]([b,a])]==["lost"]

@pytest.mark.asyncio
async def test_calibration_excludes_duplicates_and_late_picks():
    ns=functions()
    rows=[dict(match_id=str(i),sport_key="basketball_nba",market="h2h",estimated_win_probability=70,
               created_at="2026-01-01T10:00Z",commence_time="2026-01-01T12:00Z",
               result="won" if i<21 else "lost") for i in range(30)]
    rows[-1]["result"]="void"
    cursor=SimpleNamespace(to_list=AsyncMock(return_value=rows+[rows[0],dict(rows[0],match_id="late",created_at="2026-01-02")]))
    ns["db"]=SimpleNamespace(predictions_history=SimpleNamespace(find=lambda *_:SimpleNamespace(sort=lambda *_:cursor)))
    stats=await ns["_compute_calibration_map"]()
    item=stats["basketball_nba|h2h|70"]
    assert item["total"]==30 and item["voids"]==1 and item["brier"]==.21 and item["probability"]==70

@pytest.mark.parametrize("key",["soccer_epl","basketball_nba","icehockey_nhl","americanfootball_nfl"])
def test_scoring_models_compare_exact_total(key,monkeypatch):
    m,h = fixture(key)
    for i,r in enumerate(h):
        if i%6==0:
            r["score_home"],r["score_away"]=r["score_away"],r["score_home"]
        if i%6==1:
            r.update(score_home=2,score_away=1)
    point=3.5
    price=1.5 if key=="americanfootball_nfl" else 1.3
    if key=="soccer_epl":
        point,price=2.5,1.5
        stats={"real_data_used":True}
        for side in ("home","away"):
            stats["history_"+side]=[dict(id=side+str(i),venue=side,goals_for=3,goals_against=1,
                date=(datetime.now(timezone.utc)-timedelta(days=i+1)).isoformat()) for i in range(8)]
        monkeypatch.setattr(engine,"lookup_real_stats",lambda *_:stats)
    for book in m["bookmakers"]:
        book["markets"]=[dict(key="totals",outcomes=[dict(name="Over",price=price,point=point),
                                                     dict(name="Under",price=3.4 if price==1.3 else 2.3,point=point)])]
    p=engine.verified_predictions([m],{},h)[0]
    assert p["pick_raw"]=="Over" and p["pick_point"]==point
    assert p["market_probability"] < p["estimated_win_probability"]
    assert p["probability_validated"] is False
    assert 1 <= len(p["recommendations"]) <= 3

def test_exclude_mma_and_legacy_simulations():
    assert not engine.real_event(dict(id="1234567890abcdef",sport_key="soccer_epl"))
    assert not engine.real_event(dict(id="event",sport_key="mma_mixed_martial_arts"))


def test_builder_uses_exact_internal_line_and_no_missing_price_fallback():
    row = dict(market="totals",pick_raw="Over",pick_point=2.5,estimated_win_probability=74,
               evidence_team_games=6,pick_odds=1.5)
    p = dict(multi_market={"analysis":[row,dict(row,pick_point=1.5,evidence_team_games=4)]})
    assert engine.builder_probabilities(p)=={"probs":{},"expectations":{"over_2_5_pct":74}}
    p["multi_market"]["limited_sample"]=True
    assert engine.builder_probabilities(p)=={"probs":{},"expectations":{}}


def test_tomorrow_preserves_abstention_and_sport_filters(monkeypatch):
    def no_fallback(*args, **kwargs):
        pytest.fail("A missing selection must not trigger unverified analysis")
    monkeypatch.setattr(engine, "analyze_match", no_fallback)
    tomorrow = datetime.now(timezone.utc) + timedelta(days=1)
    matches = [dict(id="next", sport_key="americanfootball_nfl", commence_time=tomorrow.isoformat())]
    data = engine.build_today_combos_by_sport(matches, analyses={})
    assert data["day_offset"] == 1
    assert data["families"]["americanfootball"]["matches_today"] == 1
    assert data["families"]["americanfootball"]["availability_reason"] == "no_eligible_markets"
    assert "mma" not in data["families"]


def test_personal_missing_verified_pick_does_not_use_consensus(monkeypatch):
    m,_ = fixture("basketball_nba")
    def no_fallback(*args, **kwargs):
        pytest.fail("Unverified recomputation")
    monkeypatch.setattr(engine,"analyze_match",no_fallback)
    data = engine.build_personalized_combos([m],{"period":"48h"},predictions=[])
    assert not data["principal"]["legs"]


def test_three_way_checked_even_if_no_winner_qualifies(monkeypatch):
    match,_ = fixture("soccer_efl_champ")
    now = datetime.now(timezone.utc)
    for book in match["bookmakers"]:
        book["markets"][0]["outcomes"] = [dict(name="Alpha", price=2.6),
            dict(name="Draw", price=3.1), dict(name="Beta",price=2.6)]
    stats = {"real_data_used":True}
    for side in ("home", "away"):
        stats["history_"+side] = [dict(id=side+str(i),venue=side,goals_for=1,goals_against=1,
            date=(now-timedelta(days=i+1)).isoformat()) for i in range(8)]
    monkeypatch.setattr(engine, "lookup_real_stats", lambda *_:stats)
    pred = engine.verified_predictions([match], {}, [])[0]
    assert not pred["pick"]
    assert pred["selection_check"] == {"compared":3,"blocker":"probability"}
    assert pred["market_coverage"]["analyzed"] == ["h2h"]
    for book in match["bookmakers"]:
        book["markets"].append(dict(key="double_chance",outcomes=[
            dict(name="1X", price=1.6),dict(name="X2",price=1.6),dict(name="12",price=1.6)]))
    pred = engine.verified_predictions([match], {}, [])[0]
    assert pred["market"] == "double_chance" and pred["num_books"] == 3
    assert pred["confidence"] >= 65 and pred["official_track_eligible"]
    match["bookmakers"][0]["last_update"] = (now-timedelta(minutes=91)).isoformat()
    assert not engine.verified_predictions([match], {}, [])[0]["pick"]

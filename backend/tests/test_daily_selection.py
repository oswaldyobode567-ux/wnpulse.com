from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch
from types import SimpleNamespace
import pytest
import daily_selection as daily
import match_forecast as mf
import projection_review as review

NOW=datetime(2027,1,1,8,tzinfo=timezone.utc)


def games(n=2,p=80,price=1.42):
    matches, inputs = [], []
    for i in range(n):
        home,away = f"H{i}", f"A{i}"
        names = [home,away] if i else [home,away,"Draw"]
        match = dict(id=str(i),sport_key="basketball_nba" if i else "soccer_epl",
                     home_team=home,away_team=away,commence_time=(NOW+timedelta(hours=3)).isoformat(),
                     bookmakers=[dict(key=b,last_update=NOW.isoformat(), markets=[dict(key="h2h",
                     outcomes=[dict(name=t,price=price if t==home else 3.2) for t in names])]) for b in ("A","B")])
        row=dict(market="h2h",pick_raw=home,pick=home,selection_available=True,
                 estimated_win_probability=p, push_probability=0,evidence_team_games=10,
                 probability_source="observed_score_scenarios_pilot")
        matches.append(match)
        inputs.append(dict(match_id=str(i),multi_market=dict(analysis=[row])))
    return matches,inputs


def test_ticket_ranges_and_probability_product():
    matches, rows = games()
    tickets,stats=daily.select(matches,rows,{},NOW)
    t=tickets["2-3"]
    assert t["odds"]==2.0164 and t["probability"]==64 and stats["eligible"]==2
    assert len({l["sport_key"] for l in t["legs"]})==2
    tickets,_=daily.select(*games(3,83,1.46),{},NOW)
    assert tickets["3-4"]["probability"] == 57.18
    tickets,_=daily.select(*games(4,87,1.34),{},NOW)
    assert len(tickets["3-4"]["legs"])==4
    assert not daily.select(*games(3,80,1.4),{},NOW)[0]


@pytest.mark.parametrize("reason",["stale","mismatch","started","shared","single","low","tomorrow","unknown","different","reported","conditional"])
def test_rejections(reason):
    m,r=games()
    docs={}
    a=m[0]
    row=r[0]["multi_market"]["analysis"][0]
    if reason=="stale":
        a["bookmakers"][0]["markets"][0]["outcomes"][0]["_quote_updated_at"]=(NOW-timedelta(hours=4)).isoformat()
    if reason=="mismatch":row["pick_point"]=1.5
    if reason=="started":a["is_live"]=True
    if reason=="shared":m[1]["home_team"]=a["home_team"]
    if reason=="single":a["bookmakers"].pop()
    if reason=="low":row["estimated_win_probability"]=74.99
    if reason=="tomorrow":a["commence_time"]=(NOW+timedelta(days=1)).isoformat()
    if reason=="unknown":row["probability_source"]="bookmaker"
    if reason=="different":
        for b in a["bookmakers"]:b["key"]+="2"
    if reason=="reported":
        docs["0"]=dict(match=daily.signature(a),squad=dict(checked_at=NOW.isoformat(),home=dict(reports=[{"status":"injured"}])))
    if reason=="conditional":row["push_probability"]=2
    assert daily.select(m,r,docs,NOW)[0]=={}


def test_extra_markets_and_data_quality():
    match=games()[0][0]
    row=dict(market="spreads",pick_raw="A0",pick_point=1.5,pick_odds=1.31,estimated_win_probability=74,
             selection_available=True,push_probability=0,evidence_team_games=9)
    f=mf.best_outcome(match,[45,28,27],"model",[row])
    assert f["side"]=="away" and f["market"]=="spreads"
    row.update(market="team_totals",team="H0",pick_raw="Over",pick_point=.5)
    assert mf.best_outcome(match,[45,28,27],"model",[row])["team"]=="home"
    row["pick_odds"]=1.02
    assert mf.best_outcome(match,[45,28,27],"model",[row])["market"]=="double_chance"
    assert mf.data_quality(f,{})=="limited"
    assert mf.data_quality(f,dict(analysis=[dict(market="h2h",evidence_team_games=26,evidence_level="rich")]))=="rich"


def test_first_capture_and_exact_grading():
    match=games()[0][0]
    f=dict(market="spreads",side="away",point=1.5,source="model",quality="partial",probability=76)
    rows=review.records([match],{"0":f},NOW)
    row=next(iter(rows.values()))
    assert rows.keys()==review.records([match],{"0":dict(f,probability=80)},NOW+timedelta(hours=1)).keys()
    assert not review.records([match],{"0":f},NOW+timedelta(hours=4))
    score=dict(match,completed=True,event_id="0",scores=[dict(name="H0",score="2"),dict(name="A0",score="0")])
    assert review.final(row,score,{})=="lost"
    assert review.final(dict(row,forecast=dict(f,market="team_totals",team="home",side="Over")),score,{})=="won"
    assert review.final(dict(row,forecast=dict(f,regulation=True)),score,{})=="ungraded"
    assert not review.final(row,dict(score,away_team="other"),{})
    assert not review.final(row,dict(score,completed=False),{})
    secondary={"17":dict(match,status="finished",home_score=0,away_score=1)}
    assert review.final(dict(row,match_id="oaio-17"),None,secondary)=="won"
    report=review.summarize([dict(row,result=s) for s in ("won","lost","ungraded","pending")])
    b=report["band"][0]
    assert b["actual"]==50 and b["predicted"]==76 and b["excluded"]==1 and b["pending"]==1 and b["key"]==75


@pytest.mark.asyncio
async def test_daily_route_is_admin_only():
    import server
    from fastapi import HTTPException, Response
    with patch.object(server,"_require_admin",AsyncMock(side_effect=HTTPException(403))):
        with pytest.raises(HTTPException) as exc:
            await server.admin_daily_selections(Response(),{})
        assert exc.value.status_code==403


def test_other_sports_need_exact_priced_half_line():
    match=games()[0][1]
    row=dict(market="team_totals",team="A1",pick_raw="Under",pick_point=107.5,pick_odds=1.36,
        quote_status="fresh",selection_available=True,push_probability=0,evidence_team_games=10,
        estimated_win_probability=76,probability_source="observed_score_scenarios_pilot")
    result=mf.best_outcome(match,[52,48],"model",[row])
    assert result["team"]=="away" and result["point"]==107.5
    assert mf.best_outcome(match,[52,48],"model",[dict(row,quote_status="stale")])["market"]=="h2h"


@pytest.mark.asyncio
async def test_worker_freezes_one_daily_record_and_admin_rechecks_price():
    from unittest.mock import MagicMock
    from fastapi import Response
    import server
    matches,inputs = games()
    db=MagicMock()
    db.football_context.find.return_value.to_list=AsyncMock(return_value=[])
    db.daily_selections.update_one=AsyncMock()
    db.projection_history.find.return_value.sort.return_value.limit.return_value.to_list=AsyncMock(return_value=[])
    snap=dict(matches=matches,combo_inputs=inputs,timestamp=1)
    with patch.object(server,'db',db), patch.object(server,'_daily_check',{}), \
         patch.object(server,'_prediction_cache',snap), patch.object(server,'datetime') as clock, \
         patch.object(server,'_require_admin',AsyncMock()),patch.object(server,'_projection_reports',server.PublicReads()):
        clock.now.return_value=NOW
        clock.fromisoformat=datetime.fromisoformat
        await server._check_daily_selections()
        await server._check_daily_selections()
        db.daily_selections.update_one.assert_awaited_once()
        key,change=db.daily_selections.update_one.await_args.args
        assert key=={"_id":"2027-01-01:2-3"} and list(change)==["$setOnInsert"]
        ticket=change["$setOnInsert"]
        db.daily_selections.find.return_value.sort.return_value.to_list=AsyncMock(return_value=[ticket])
        data=await server.admin_daily_selections(Response(),{})
        assert data["tickets"][0]["active"]
        matches[0]["bookmakers"][0]["markets"][0]["outcomes"][0]["price"]=1.24
        data=await server.admin_daily_selections(Response(),{})
        assert not data["tickets"][0]["active"]

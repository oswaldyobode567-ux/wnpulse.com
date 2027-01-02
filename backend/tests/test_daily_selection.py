from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch
from types import SimpleNamespace
import pytest
import daily_selection as daily
import daily_review as second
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
        row=dict(market="h2h",pick_raw=home,pick=home,analysis_only=True,selection_available=True,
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
    from mongomock_motor import AsyncMongoMockClient
    db = AsyncMongoMockClient().windows
    stats,observed=history()
    snap=dict(matches=matches,combo_inputs=inputs,timestamp=1,real_stats_map=stats,daily_observations=observed)
    with patch.object(server,'_daily_history',server.PublicReads()), patch.object(server,'_daily_prices',MagicMock()), \
         patch.object(server,'_projection_archive',MagicMock()), patch.object(server,'db',db), patch.object(server,'_daily_check',{}), \
         patch.object(server,'_prediction_cache',snap), patch.object(server,'datetime') as clock, \
         patch.object(server,'_require_admin',AsyncMock()),patch.object(server,'_projection_reports',server.PublicReads()):
        clock.now.return_value=NOW
        clock.fromisoformat=datetime.fromisoformat
        await server._check_daily_selections()
        await server._check_daily_selections()
        assert await db.daily_selections.count_documents({}) == 1
        ticket = await db.daily_selections.find_one({})
        assert ticket["slot"] == "1200" and ticket["band"] == "2-3"
        data = await server.admin_daily_selections(Response(),{})
        assert data["tickets"][0]["active"]
        assert data["tickets"][0]["simulation"]["draws"]==5000
        assert data["reviews"][0]["decision"]=="accepted"
        snap.update(timestamp=2, warming_history=True)
        await server._check_daily_selections()
        loading = await server.admin_daily_selections(Response(),{})
        assert loading["tickets"][0]["status"] == "checking" and not loading["tickets"][0]["active"]
        assert loading["tickets"][0]["proposal"] == ticket["proposal"]
        snap.update(timestamp=3, warming_history=False)
        for match in matches:
            for book in match["bookmakers"]:
                book["markets"][0]["outcomes"][0]["price"]=1.43
        await server._check_daily_selections()
        data=await server.admin_daily_selections(Response(),{})
        assert data["tickets"][0]["active"] and data["tickets"][0]["current_odds"]==2.0449
        assert data["tickets"][0]["odds"]==2.0164
        assert len(data["archive"]) == 1 and not data["opportunities"]
        assert data["tickets"][0]["preferred"]
        assert "legs" not in data["archive"][0]
        saved = await db.daily_selections.find_one({"_id":ticket["_id"]})
        assert saved["legs"][0]["review"] == ticket["legs"][0]["review"]
        snap.update(timestamp=4)
        matches[1]["bookmakers"].pop()
        await server._check_daily_selections()
        data = await server.admin_daily_selections(Response(),{})
        assert data["tickets"][0]["status"] == "quotes"
        assert not data["tickets"][0]["active"]
        assert data["opportunities"][0]["band"] == "single"
        assert len(data["reviews"]) == 1 and data["reviews"][0]["match_id"] == "0"
        assert not any(t.get("preferred") for t in data["opportunities"])
        assert [c["status"] for c in data["archive"][0]["changes"]] == ["confirmed","confirmed","quotes"]
        with patch.object(server, "_daily_check", {}):
            restored = await server.admin_daily_selections(Response(),{})
            assert restored["tickets"][0]["status"] == "checking"
            assert len(restored["archive"]) == 2
            assert not restored["reviews"]
        await db.daily_selections.update_many({}, {"$set":{"result":"won"}})
        done = await server.admin_daily_selections(Response(),{})
        assert done["day_stats"]["won"] == 2
        assert not any(done[k] for k in ("reviews","archive","tickets","opportunities","tracking"))
        assert "H0" not in str(done)


def history():
    dates=[(NOW-timedelta(days=5+i*4)).isoformat() for i in range(10)]
    stats={}
    observed=[]
    for side in ("home","away"):
        stats["history_"+side]=[dict(id=side+str(i),date=d,venue=side,
            goals_for=3 if (side=="home")!=(i==6) else 0,goals_against=0 if (side=="home")!=(i==6) else 3) for i,d in enumerate(dates)]
        for i,d in enumerate(dates):
            observed.append(dict(_id=side+str(i),date=d,first_observed_at=d,sport="basketball",sport_key="basketball_nba",
                score_home=100 if i!=6 else 80,score_away=90,home_key="h1" if side=="home" else "other",
                away_key="a1" if side=="away" else "other"))
    return {"h0|a0":stats},observed


def test_replay_is_independent_and_rejects_bad_history():
    matches,inputs=games()
    pool,_=daily.shortlist(matches,inputs,{},NOW)
    leg=pool["A"][0]
    stats,obs=history()
    history_doc=stats["h0|a0"]
    gameset=second.team_form(matches[0],history_doc,obs,NOW)
    result=second.replay(leg,gameset)
    assert result["sample"]==20 and result["hits"]==18
    assert second.replay(dict(leg,forecast={"probability":40}),gameset)==result
    gameset["away"]=gameset["away"][:5]
    assert second.replay(leg,gameset)["sample"]==15
    assert not second.team_form(matches[0],dict(history_doc,history_cross_competition=True),obs,NOW)
    assert not second.team_form(matches[0],dict(history_doc,history_home=history_doc["history_home"][:5]),obs,NOW)
    for r in obs:
        r["first_observed_at"]=(NOW+timedelta(days=1)).isoformat()
    assert not second.team_form(matches[1],{},obs,NOW)


def test_disagreement_drift_and_missing_history_exclude_selections():
    matches,inputs=games()
    pool,_=daily.shortlist(matches,inputs,{},NOW)
    stats,obs=history()
    key=second.identity(pool["A"][0])
    filtered,details,first,records=second.check_pool(pool,matches,{},NOW,stats,obs,{}, {},[])
    assert len(filtered["A"])==2 and len(records)==2
    assert first[key]["prices"]["A"]==1.42
    first[key]["prices"]={"A":1.20,"B":1.20}
    filtered,details,_,_=second.check_pool(pool,matches,{},NOW,stats,obs,{},first,[])
    assert len(filtered["A"])==1 and details[0]["decision"]=="movement"
    for r in stats["h0|a0"]["history_home"]:
        r.update(goals_for=0,goals_against=3)
    filtered,details,_,_=second.check_pool(pool,matches,{},NOW,stats,[],{}, {},[])
    assert not filtered and [d["decision"] for d in details]==["disagreement","history"]


def test_bias_excludes_future_and_different_markets():
    leg=dict(sport_key="soccer_epl",forecast=dict(market="h2h",probability=85,source="model"))
    row=dict(leg,result="lost",resolved_at=(NOW-timedelta(hours=2)).isoformat())
    ledger=[row]*29+[dict(row,resolved_at=(NOW+timedelta(hours=1)).isoformat()),dict(row,sport_key="basketball_nba")]
    assert second.prior_errors(ledger,NOW)[second.error_key(leg)]==(29,0)
    assert second.prior_errors(ledger+[row],NOW)[second.error_key(leg)]==(30,42.5)
    assert second.market_shift({"a":1.2,"b":1.4},{"c":1.2,"b":1.6}) is None


def test_ticket_uncertainty_and_replay_are_reproducible():
    matches, inputs=games()
    pool,_=daily.shortlist(matches,inputs,{},NOW)
    stats,obs=history()
    passed,*_=second.check_pool(pool,matches,{},NOW,stats,obs,{}, {},[])
    a=second.simulate(passed["A"])
    assert a==second.simulate(passed["A"]) and a["primary"]==64 and a["shared"]==0
    assert a["lower_bound"]==60 and 0<a["p10"]<=a["p90"]<=64
    assert second.dependence([passed["A"][0],passed["B"][0]])==1


def test_rejected_selections_also_have_comparable_scores():
    row=dict(decision="disagreement",result="lost",forecast=dict(probability=80),estimate=65,second=50)
    group=second.compare([row,dict(row,result="pending")])[1]
    assert group["resolved"]==group["pending"]==1
    assert (group["primary"],group["secondary"],group["combined"])==(.64,.25,.4225)


def test_review_context_includes_rest_venue_and_real_standings():
    m,_=games()
    stats,obs=history()
    rows=second.team_form(m[0],stats["h0|a0"],obs,NOW)
    table=dict(competition=second.COMPETITION_MAP["soccer_epl"],standings=dict(
        at=(NOW-timedelta(hours=3)).isoformat(),home=dict(position=12),away=dict(position=1)))
    profile=second.context(m[0],rows,table,{},NOW)
    assert profile["home"]["position"]==12 and profile["away"]["last_away"]==3
    assert profile["away"]["rest_hours"]==123
    table["standings"]["at"]=(NOW+timedelta(days=1)).isoformat()
    assert "position" not in second.context(m[0],rows,table,{},NOW)["home"]
    profile["home"]["rest_hours"]=50
    assert second.risk_flags(dict(forecast={"side":"home"}),dict(context=profile))==["rest","table"]


def test_simulation_downside_participates_in_selection():
    matches,inputs=games(3)
    pool,_=daily.shortlist(matches,inputs,{},NOW)
    for legs in pool.values():
        for l in legs:
            l["review"]={"estimate":80,"flags":[]}
    def stress(legs):
        return {"p10":25 if any(l["match_id"]=="2" for l in legs) else 70}
    with patch.object(second,"simulate",side_effect=stress):
        chosen,_=daily.choose(pool,{},reviewed=True)
    assert {l["match_id"] for l in chosen["2-3"]["legs"]}=={"0","1"}


def reviewed_games(price=1.25, count=4, age=0, p=85, size=2):
    from copy import deepcopy
    matches,inputs = games(size,p,price)
    for m in matches:
        template=m["bookmakers"][0]
        rows=template["markets"][0]["outcomes"]
        for row in rows[1:]:
            row["price"]=(len(rows)-1)/(1.02-1/price)
        m["bookmakers"]=[dict(deepcopy(template),key=str(i),
            last_update=(NOW-timedelta(minutes=age)).isoformat()) for i in range(count)]
    pool,stats = daily.shortlist(matches,inputs,{},NOW,extended=True)
    stats_map,obs=history()
    passed,details,*_=second.check_pool(pool,matches,{},NOW,stats_map,obs,{}, {},[])
    return daily.choose(passed,stats,reviewed=True)[0],details


def test_strict_four_complete_fresh_books_and_margin():
    tickets,details=reviewed_games()
    assert set(tickets)=={"1.5-2"}
    t=tickets["1.5-2"]
    assert t["strict"] and t["probability"]>=70
    assert t["valid_until"]==(NOW+timedelta(minutes=45)).isoformat()
    assert details[0]["market_pct"]==round(80/1.02,2)
    assert all(d["fresh_books"]==4 for d in details)


@pytest.mark.parametrize("kwargs",[dict(count=3),dict(age=45),dict(age=122),dict(p=81)])
def test_low_coverage_keeps_basic_coupon_honest(kwargs):
    tickets,_=reviewed_games(**kwargs)
    assert set(tickets)=={"short"} and not tickets["short"]["strict"]
    assert tickets["short"]["valid_until"]==(NOW+timedelta(minutes=180-kwargs.get("age",0))).isoformat()


def test_single_is_only_published_after_review_and_no_stale_fallback():
    tickets,_=reviewed_games(size=1)
    assert set(tickets)=={"single"} and len(tickets["single"]["legs"])==1
    assert not reviewed_games(size=1,age=181)[0]
    assert not reviewed_games(count=1)[0]
    assert not reviewed_games(size=1,p=65)[0]


def test_consensus_opposite_half_line_and_double_chance():
    m=games()[0][0]
    for book in m["bookmakers"]:
        book["markets"][0]["outcomes"]=[dict(name=t,price=p) for t,p in zip(["H0","A0","Draw"],[2,4,4])]
        book["markets"].extend([
            dict(key="double_chance",outcomes=[dict(name="1X",price=1.3)]),
            dict(key="spreads",outcomes=[dict(name="H0",point=1.5,price=1.25),
                                         dict(name="A0",point=-1.5,price=5)]),
        ])
    def fair(key):
        return daily.consensus(m,key,daily.prices(m,NOW,complete=True),NOW)["market_pct"]
    assert fair(("double_chance","1X",None,None))==75
    assert fair(("spreads","H0",1.5,None))==80
    m["bookmakers"][1]["markets"][2]["outcomes"][1]["point"]=-2.5
    assert fair(("spreads","H0",1.5,None)) is None


def test_watch_not_a_ticket_and_excludes_adverse_or_started_fixtures():
    matches,_=games()
    f={"0":dict(market="h2h",side="home",source="model",quality="partial",probability=67)}
    assert daily.watch(matches,f,{},[],NOW)["forecast"]["probability"]==67
    assert not daily.watch(matches,f,{},[dict(match_id="0",decision="movement")],NOW)
    matches[0]["is_live"]=True
    assert not daily.watch(matches,f,{},[],NOW)


def test_archive_keeps_lower_alternatives_and_excludes_synthetic():
    matches,inputs=games()
    tickets,_=daily.select(matches,inputs,{},NOW)
    rows=inputs[0]["multi_market"]["analysis"]
    rows.append(dict(rows[0],market="totals",pick_raw="Over",pick_point=1.5,pick="Plus de 1,5",
                     estimated_win_probability=69.8,pick_odds=1.3))
    rows.append(dict(rows[1],pick_point=2.5,synthetic=True))
    daily.alternatives(inputs,tickets,matches)
    assert tickets["2-3"]["legs"][0]["alternatives"]==[dict(pick="Plus de 1,5",probability=69.8,odds=1.3)]


def test_performance_excludes_today_pending_and_void_from_roi():
    rows=[dict(day=day,captured_at=day,result=result,probability=70,odds=2.25)
          for day,result in [("2026-11-02","won"),("2026-12-05","lost"),("2026-12-06","lost"),
                             ("2026-12-07","won"),("2026-12-08","pending"),("2026-12-09","void"),("2027-01-01","won")]]
    a,b,c=daily.performance(rows,"2027-01-01")
    assert a["won"]==1 and a["lost"]==2 and a["streak"]==2 and a["covered"]==5
    assert a["pending"]==1 and a["roi"]==-25 and a["actual"]==33.3
    assert b["won"]==c["won"]==2


def test_xg_and_goal_volatility_include_only_past_verified_stats():
    matches,_=games()
    m=matches[0]
    docs={}
    mapping=dict(_id="0",sport_key="soccer_epl",league_id=1,home_id=5,away_id=7,
        mapped_at=NOW.isoformat(),fixture_id=123,date=m["commence_time"])
    rows=[dict(status="FT",period="regular_time",observed_at=NOW.isoformat(),
        date=(NOW-timedelta(days=i)).isoformat(),league_id=1,home_id=5,away_id=7,
        home={"xg":2},away={"xg":2}) for i in range(1,6)]
    rows[0]["observed_at"]=(NOW+timedelta(minutes=1)).isoformat()
    second.enrich_docs(matches,docs,[mapping],rows,NOW)
    stats,obs=history()
    samples=second.team_form(m,stats["h0|a0"],obs,NOW)
    ctx=second.context(m,samples,{},docs["0"],NOW)
    assert ctx["home"]["xg_games"]==4 and ctx["away"]["xga"]==2
    leg=dict(sport_key="soccer_epl",forecast=dict(market="totals",side="Under",point=3.5))
    ctx["home"]["four_plus"]=4
    assert second.risk_flags(leg,dict(context=ctx))==["open","xg"]


def test_dont_force_longer_coupon_when_short_double_is_better():
    matches,inputs=games(3,85,1.30)
    pool,_=daily.shortlist(matches,inputs,{},NOW)
    for legs in pool.values():
        for leg in legs:
            leg["review"]=dict(estimate=85,second=85,flags=[],alpha=17,beta=3,penalty=0)
    tickets,_=daily.choose(pool,{},reviewed=True)
    assert list(tickets)==["short","2-3"]
    assert tickets["short"]["probability"] > tickets["2-3"]["probability"]


def test_audit_deduplicates_and_separates_over_and_under():
    f=dict(market="totals",side="Under",point=3.5,probability=85,source="model")
    row=dict(sport_key="soccer_epl",forecast=f,result="lost",resolved_at=(NOW-timedelta(days=1)).isoformat(),match_id="0")
    groups=second.prior_errors([row,row,dict(row,forecast=dict(f,side="Over")),dict(row,forecast=dict(f,point=2.5))],NOW)
    assert len(groups)==3 and groups[second.error_key(row)]==(1,0)


def test_too_low_for_coupon_still_visible_only_as_analysis():
    matches,inputs=games(1,p=65)
    t=daily.watch(matches,{}, {},[],NOW,inputs)
    assert t["forecast"]["probability"]==65 and "odds" not in t


def test_private_review_accepts_analysis_rows_only_with_real_available_quotes():
    matches,inputs=games()
    row=inputs[0]["multi_market"]["analysis"][0]
    assert row["analysis_only"] and daily.select(matches,inputs,{},NOW)[0]
    row["selection_available"]=False
    assert not daily.select(matches,inputs,{},NOW)[0]
    row["selection_available"]=True
    matches[0]["bookmakers"]=[]
    assert not daily.select(matches,inputs,{},NOW)[0]


def slot_tickets(minutes):
    import daily_windows
    matches, inputs = games(len(minutes), p=85)
    for m, delta in zip(matches, minutes):
        m["commence_time"] = (NOW + timedelta(minutes=delta)).isoformat()
    pool, stats = daily.shortlist(matches, inputs, {}, NOW, extended=True)
    for legs in pool.values():
        for leg in legs:
            leg["review"] = dict(estimate=85, second=85, flags=[], alpha=17, beta=3, penalty=0)
    return daily_windows.choose(pool,stats)[0]


def test_rolling_kickoff_windows_are_inclusive_across_sports_and_hours():
    windows = slot_tickets([30,90,151,195,780])
    assert list(windows) == ["0930","1131","2200"]
    assert [len(t["legs"]) for t in windows.values()] == [2,2,1]
    assert len({l["sport_key"] for l in windows["0930"]["legs"]}) == 2
    assert len(slot_tickets([30,91])) == 2
    assert len(slot_tickets([30,780])) == 2
    assert len(slot_tickets([30,30])) == 1


def test_window_identity_does_not_depend_on_prices_or_order():
    import daily_windows
    ticket = slot_tickets([30,80])["0930"]
    first = daily_windows.key(ticket)
    ticket["legs"].reverse()
    ticket["legs"][0]["odds"] = 1.8
    assert daily_windows.key(ticket) == first
    ticket["legs"][0]["contract"][1] = "Draw"
    assert daily_windows.key(ticket) != first


def test_alternative_does_not_displace_the_first_receipt():
    from daily_windows import arrange
    first = dict(slot="1400", captured_at="10:00", status="checking", active=False)
    next_pick = dict(slot="1400", captured_at="10:30", status="confirmed", active=True)
    assert arrange([next_pick, first]) == ([first], [next_pick])


def test_three_nearby_matches_also_produce_a_reviewed_triple():
    tickets = slot_tickets([300,330,360])
    assert len(tickets["1400"]["legs"]) == 2
    assert len(tickets["1400-alt"]["legs"]) == 3
    assert tickets["1400-alt"]["probability"] == 61.41
    assert tickets["1400-alt"]["slot"] == "1400"
    assert not any(len(t["legs"]) == 3 for t in slot_tickets([300,330,361]).values())


def test_changed_bookmaker_keeps_the_original_operator_and_consensus():
    import daily_windows
    matches, inputs = games()
    pool, stats = daily.shortlist(matches, inputs, {}, NOW)
    for legs in pool.values():
        for leg in legs:
            leg["review"] = dict(estimate=80, second=80, flags=[], alpha=16, beta=4, penalty=0)
    original = daily_windows.choose({"A":pool["A"]}, stats)[0]["1200"]
    original.update(captured_at=NOW.isoformat(), result="pending")
    new = daily_windows.choose({"B":pool["B"]}, stats)[0]
    state = dict(revision=1, tickets=new, accepted={second.identity(l) for l in pool["B"]},
                 approved_books={(second.identity(l), "B"):l for l in pool["B"]})
    row, = daily_windows.reconcile([original], state, dict(timestamp=1,matches=matches), NOW, True)
    assert row["active"] and row["current_operator"] == "B" and row["operator"] == "A"
    assert row["legs"][0]["consensus"] == original["legs"][0]["consensus"]
    assert row["proposal"] == new["1200"]["proposal"]


def reviewed_pool(minutes, p=88, odds=1.30):
    matches, inputs = games(len(minutes), p=p, price=odds)
    for m, delta in zip(matches, minutes):
        m["commence_time"] = (NOW + timedelta(minutes=delta)).isoformat()
    pool, stats = daily.shortlist(matches, inputs, {}, NOW, extended=True)
    for legs in pool.values():
        for leg in legs:
            leg["review"] = dict(estimate=p, second=p, flags=[], alpha=22,beta=3,penalty=0)
    return pool, stats


def test_four_requires_joint_threshold_same_book_and_one_hour():
    import daily_windows
    pool, stats = reviewed_pool([100,120,130,160])
    choices = daily_windows.choose(pool,stats)[0]
    assert sorted(len(t["legs"]) for t in choices.values()) == [2,3,4]
    assert len({t["proposal"] for t in choices.values()}) == 3
    four = next(t for t in choices.values() if len(t["legs"]) == 4)
    assert four["probability"] == 59.97 and four["odds"] == 2.8561
    split = dict(A=pool["A"][:-1], B=pool["B"][1:])
    for other in (split, reviewed_pool([100,120,130,161])[0], reviewed_pool([100]*4, p=85)[0]):
        assert all(len(t["legs"])<4 for t in daily_windows.choose(other,stats)[0].values())


def test_existing_exact_contract_can_grow_even_when_not_the_top_choice():
    import daily_windows
    pool, stats = reviewed_pool([90,100,110,120,140])
    for legs in pool.values():
        legs[0]["review"]["estimate"] = 84
    for size in (1,2,3):
        fixed = {book:legs[:size] for book,legs in pool.items()}
        original = next(t for t in daily_windows.choose(fixed,stats)[0].values() if len(t["legs"])==size)
        initial = daily_windows.key(original)
        merged = daily_windows.choose(pool,stats,[original])[0]
        ids = {second.identity(l) for l in original["legs"]}
        assert any(ids < {second.identity(l) for l in t["legs"]} for t in merged.values())
        assert daily_windows.key(original)==initial and len(original["legs"]) == size
        assert len({t["proposal"] for t in merged.values()}) == len(merged)


def test_two_review_markets_per_match_all_books_and_only_confirmed_picks():
    import daily_windows
    pool, _ = reviewed_pool([120,120])
    for legs in pool.values():
        a = legs[0]
        for market,point in [("totals",1.5),("totals",2.5),("spreads",1.5),("btts",None)]:
            legs.append(dict(a,contract=[market,"Over",point,None],pick=market,forecast=dict(a["forecast"],market=market)))
    trimmed = daily_windows.review_pool(pool,[{"legs":pool["A"][:1]}])
    assert len(trimmed["A"])==len(trimmed["B"])==3
    assert {second.identity(l) for l in trimmed["A"]}=={second.identity(l) for l in trimmed["B"]}
    assert len({l["contract"][0] for l in trimmed["A"] if l["match_id"]=="0"}) == 2
    reviews = [dict(identity=second.identity(l), match_id=l["match_id"], decision="accepted") for l in pool["A"]]
    tickets = [dict(proposal=str(i),active=l["match_id"]=="0",legs=[l]) for i,l in enumerate(pool["A"])]
    shown = daily_windows.selected_reviews(tickets+tickets, reviews)
    assert len(shown)==2 and len({d["market"] for d in shown})==2
    assert {d["match_id"] for d in shown}=={"0"}


@pytest.mark.asyncio
async def test_partial_score_survives_until_the_last_leg_then_only_counts():
    from mongomock_motor import AsyncMongoMockClient
    from daily_windows import display_groups
    db=AsyncMongoMockClient().results
    t=next(iter(slot_tickets([60,120]).values()))
    t.update(day="2027-01-01",captured_at=NOW.isoformat(),result="pending")
    await db.daily_selections.insert_one(t.copy())
    async def finish(l):
        await db.scores_archive.insert_one({**l,"event_id":l["match_id"],"completed":True,
            "scores":[{"name":l["home_team"],"score":"2"},{"name":l["away_team"],"score":"0"}]})
    await finish(t["legs"][0])
    now=NOW+timedelta(minutes=110)
    await review.settle(db,{},now)
    partial=await db.daily_selections.find_one({})
    assert partial["leg_results"]==["won",None]
    visible,tracking,counts=display_groups([partial],[partial],{},now)
    assert not visible and len(tracking)==1 and counts["won"]==0
    await db.scores_archive.delete_many({})
    await finish(t["legs"][1])
    await review.settle(db,{},now+timedelta(hours=2))
    done=await db.daily_selections.find_one({})
    visible,tracking,counts=display_groups([done],[done],{},now+timedelta(hours=2))
    assert not visible and not tracking and counts["won"]==1


def test_single_leaves_cards_at_kickoff_before_result_arrives():
    from daily_windows import display_groups
    t=next(iter(slot_tickets([60]).values()))
    t.update(result="pending")
    visible,tracking,counts=display_groups([t],[t],{},NOW+timedelta(minutes=60))
    assert not visible and not tracking and counts["pending"]==1


def test_open_football_fixture_compares_quoted_lower_bound_against_ceiling():
    import daily_windows
    pool, _ = reviewed_pool([100], p=81)
    stats, _ = history()
    for r in stats["h0|a0"]["history_home"][:4]:
        r["goals_for"] = 4
    for legs in pool.values():
        for side,point,p in [("Under",4.5,83),("Under",3.5,70),("Over",1.5,80),("Over",2.5,74)]:
            legs.append(dict(legs[0],contract=["totals",side,point,None],pick=side,
                             forecast=dict(market="totals",side=side,point=point,probability=p)))
    trimmed = daily_windows.review_pool(pool,[],stats,NOW)
    for legs in trimmed.values():
        assert [(l["contract"][1],l["contract"][2]) for l in legs] == [("Under",4.5),("Over",1.5)]
    u,o = trimmed["A"]
    samples = second.team_form(u,stats["h0|a0"],[],NOW)
    profile = second.context(u,samples,{}, {},NOW)
    assert "open" in second.risk_flags(u,{"context":profile})
    assert "open" not in second.risk_flags(o,{"context":profile})
    assert second.replay(u,samples)["narrow_hits"]==4
    assert second.replay(o,samples)["narrow_hits"]==0
    assert len(daily_windows.review_pool({"A":[u]},[],stats,NOW)["A"])==1
    assert daily_windows.review_pool(pool,[],{},NOW)["A"][0]["contract"][0]=="h2h"


def test_one_goal_sensitivity_breaks_close_rankings_even_at_same_price():
    pool, stats = reviewed_pool([100,110], p=84)
    for legs in pool.values():
        original = legs[0]
        for side,point,p,narrow in [("Under",4.5,85,8),("Over",1.5,84,0)]:
            leg = dict(original,contract=["totals",side,point,None],
                       forecast=dict(market="totals",side=side,point=point,probability=p),
                       review=dict(original["review"], estimate=p,narrow_hits=narrow,sample=20))
            if side=="Under":
                legs[0]=leg
            else:
                legs.append(leg)
    t = daily.choose(pool,stats,reviewed=True,by_size=True)[0][2]
    assert next(l for l in t["legs"] if l["match_id"]=="0")["contract"][1]=="Over"
    assert t["probability"]==70.56


@pytest.mark.asyncio
async def test_tipoff_drift_and_immediate_grading_preserve_original_market():
    from mongomock_motor import AsyncMongoMockClient
    db=AsyncMongoMockClient().results
    l=reviewed_pool([60,120])[0]["A"][1]
    l.update(forecast=dict(market="totals",side="Over",point=223.5))
    t=dict(legs=[l],result="pending",captured_at=NOW.isoformat())
    await db.daily_selections.insert_one(t.copy())
    row=dict(l,captured_at=t["captured_at"])
    score=dict(l,event_id=l["match_id"],completed=True,
               commence_time=(NOW+timedelta(minutes=122)).isoformat(),
               scores=[dict(name=l["home_team"],score="107"),dict(name=l["away_team"],score="121")])
    assert review.final(row,score,{})=="won"
    assert review.final(dict(row,forecast=dict(row["forecast"],side="Under")),score,{})=="lost"
    assert not review.final(row,dict(score,event_id="other"),{})
    assert not review.final(row,dict(score,home_team="other"),{})
    assert not review.final(row,dict(score,completed=False),{})
    assert not review.final(row,dict(score,commence_time=(NOW+timedelta(minutes=136)).isoformat()),{})
    assert not review.final(dict(row,captured_at=(NOW+timedelta(minutes=119)).isoformat()),
                            dict(score,commence_time=(NOW+timedelta(minutes=118)).isoformat()),{})
    assert not review.final(dict(row,sport_key="soccer_epl"),dict(score,sport_key="soccer_epl"),{})
    await db.scores_archive.insert_one(score)
    now=NOW+timedelta(hours=5)
    await review.settle(db,None,now,tickets_only=True)
    done=await db.daily_selections.find_one({})
    assert done["result"]=="won" and done["leg_results"]==["won"] and done["legs"]==[l]
    await review.settle(db,None,now+timedelta(minutes=1),tickets_only=True)
    assert await db.daily_selections.find_one({})==done


@pytest.mark.asyncio
async def test_score_commit_signals_ticket_worker_and_settles_without_catalogue():
    import asyncio
    import odds_service
    import server
    from mongomock_motor import AsyncMongoMockClient
    db=AsyncMongoMockClient().results
    t=next(iter(slot_tickets([60]).values()))
    l=t["legs"][0]
    start=datetime.now(timezone.utc)-timedelta(hours=3)
    l.update(commence_time=start.isoformat(), forecast=dict(market="totals",side="Under",point=4.5))
    t.update(day=start.date().isoformat(),captured_at=(start-timedelta(hours=1)).isoformat(),result="pending")
    await db.daily_selections.insert_one(t)
    ready = asyncio.Event()
    with patch.object(server,"db",db),patch.object(server,"final_scores_updated",ready),patch.object(odds_service,"final_scores_updated",ready):
        worker=asyncio.create_task(server._daily_ticket_worker())
        try:
            await asyncio.sleep(.05)
            assert (await db.daily_selections.find_one({}))["result"]=="pending"
            score=dict(l,id=l["match_id"],completed=True,
                       scores=[dict(name=l["home_team"],score=2),dict(name=l["away_team"],score=3)])
            await odds_service._archive_scores(db,[score])
            for _ in range(50):
                if (await db.daily_selections.find_one({}))["result"]=="lost":
                    break
                await asyncio.sleep(.02)
            assert (await db.daily_selections.find_one({}))["result"]=="lost"
        finally:
            worker.cancel()
            await asyncio.gather(worker,return_exceptions=True)

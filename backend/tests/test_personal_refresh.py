import ast, asyncio, logging, re, sys, time, unittest
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch
from types import ModuleType
from zoneinfo import ZoneInfo
ROOT=Path(__file__).parents[1]

def functions(path,names,namespace):
    items=[n for n in ast.parse((ROOT/path).read_text()).body if getattr(n,"name",None) in names]
    exec(compile(ast.Module(body=items,type_ignores=[]),path,"exec"),namespace)
    return namespace

class Refresh(unittest.IsolatedAsyncioTestCase):
    async def test_cancel_does_not_cancel_shared_load(self):
        gate=asyncio.Event()
        calls=[]
        async def load():
            calls.append(1)
            await gate.wait()
            return {"matches":[1]}
        ns=functions("server.py",{"_personal_combo_snapshot","_ensure_prediction_snapshot_task"},
            dict(asyncio=asyncio,time=time,logging=logging,_prediction_snapshot_task=None,
                 _prediction_cache={"timestamp":0,"matches":[]},PREDICTION_CACHE_TTL=300,
                 _build_prediction_snapshot=load))
        get=ns["_personal_combo_snapshot"]
        with self.assertRaises(asyncio.TimeoutError):
            await asyncio.wait_for(get(),.01)
        gate.set()
        result=await get()
        self.assertEqual(result["matches"],[1])
        self.assertEqual(len(calls),1)
        ns["_prediction_cache"]={"timestamp":time.monotonic()-301,"matches":[2]}
        self.assertEqual((await get())["matches"],[2])
        await ns["_prediction_snapshot_task"]

class Projections(unittest.TestCase):
    def setUp(self):
        stats=ModuleType("stats_service")
        functions("stats_service.py",{"enrichment_sport","_as_sport","entity_name","_as_normalize"},stats.__dict__)
        stats.unicodedata=__import__("unicodedata")
        stats.lookup_real_stats=lambda *_:None
        modules=patch.dict(sys.modules,{"stats_service":stats})
        modules.start()
        self.addCleanup(modules.stop)
        import prediction_engine as engine
        self.build=engine.build_personalized_combos
        self.now=datetime.now(timezone.utc)
        self.games=[dict(id=str(n),sport_key="soccer_test",home_team="A"+str(n),away_team="B"+str(n),
                         commence_time=(self.now+timedelta(hours=n+1)).isoformat()) for n in range(4)]
        self.preds=[{"match_id":g["id"],"multi_market":{"analysis":[
            dict(market="h2h",pick=g["home_team"],probability_source="recent_form_pilot",
                 estimated_win_probability=76,evidence_team_games=7,analysis_only=True)]}} for g in self.games]

    def test_no_odds_and_filters(self):
        self.games[3]["is_live"]=True
        prefs={"period":"48h","excluded_match_ids":["0"],"sports":["soccer"],"max_legs":2}
        for _ in range(5):
            out=self.build(self.games,prefs,self.now,predictions=self.preds)
            self.assertEqual([x["match_id"] for x in out["projections"]],["1","2"])
            self.assertFalse(out["principal"]["legs"])
            self.assertTrue(all(x["pick_odds"] is None for x in out["projections"]))
        self.assertFalse(self.build(self.games,{**prefs,"leagues":["other"]},self.now,predictions=self.preds)["projections"])
        self.preds[1]["multi_market"]["analysis"][0]["evidence_team_games"]=2
        self.preds[2]["multi_market"]["analysis"][0]["estimated_win_probability"]=None
        self.assertFalse(self.build(self.games,prefs,self.now,predictions=self.preds)["projections"])

    def test_real_prices_require_a_common_book_and_absolute_probability(self):
        for g,p in zip(self.games,self.preds):
            g["bookmakers"]=[{"key":"book","last_update":self.now.isoformat(),"markets":[{"key":"h2h","outcomes":[{"name":g["home_team"],"price":1.55}]}]}]
            p["markets"]=[dict(market="h2h",pick=g["home_team"],pick_raw=g["home_team"],source="bookmaker",
                pick_odds=1.55,num_books=3,stability_score=85,confidence=90,estimated_win_probability=76)]
        prefs={"period":"48h","bookmaker":"book","max_legs":2}
        out=self.build(self.games,prefs,self.now,predictions=self.preds)
        self.assertEqual(out["principal"]["total_odds"],2.4)
        self.assertTrue(all(x["estimated_win_probability"]==76 for x in out["principal"]["legs"]))
        self.assertFalse(self.build(self.games,{**prefs,"bookmaker":"absent"},self.now,predictions=self.preds)["principal"]["legs"])
        for p in self.preds:p["markets"][0]["estimated_win_probability"]=30
        self.assertFalse(self.build(self.games,prefs,self.now,predictions=self.preds)["principal"]["legs"])

    def test_detail_handicap_beats_lower_probability_without_odds(self):
        import prediction_engine as engine
        self.games[0].update(home_team="Crystal Palace", away_team="Sunderland")
        line=dict(market="spreads",market_label="Handicap",pick="Sunderland (+1.5)",pick_raw="Sunderland",
                  pick_point=1.5, estimated_win_probability=82.74,probability_source="dixon_coles_pilot",analysis_only=True)
        prediction=self.preds[0]
        prediction["multi_market"]["analysis"].append(line)
        prediction["recommendations"]=[dict(line),dict(line,pick_point=-1.5,pick="Sunderland (-1.5)",estimated_win_probability=23)]
        rows=list(engine.combo_market_rows(prediction))
        self.assertEqual(len(rows),3)
        out=self.build(self.games,{"period":"48h","max_legs":2},self.now,predictions=self.preds)
        first=out["projections"][0]
        self.assertEqual((first["pick"],first["estimated_win_probability"],first["pick_point"]),(line["pick"],82.74,1.5))
        self.assertIsNone(first["pick_odds"])
        self.assertFalse(out["principal"]["legs"])
        self.assertEqual(len(out["projections"]),2)

    def test_high_probability_in_detail_choices(self):
        self.preds[0]["multi_market"]["choices"]=[dict(market="team_totals",pick="B0 under 2.5",team="B0",
            model_probability=96,push_probability=10,probability_basis="conditional_on_no_push",
            probability_source="dixon_coles_pilot",analysis_only=True)]
        out=self.build(self.games,{"period":"48h"},self.now,predictions=self.preds)
        self.assertAlmostEqual(out["projections"][0]["estimated_win_probability"],86.4)
        self.assertEqual(out["projections"][0]["team"],"B0")

    def test_tennis_from_observations(self):
        match={**self.games[0],"sport_key":"tennis_atp_test"}
        rows=[dict(_id=str(i),sport="tennis",sport_key=match["sport_key"],date=(self.now-timedelta(days=i+1)).isoformat(),
                   score_observed_at=self.now.isoformat(),home_key="a0",away_key="b0",score_home=2,score_away=0) for i in range(8)]
        out=self.build([match],{"period":"48h"},self.now,predictions=[{"match_id":"0"}],history=rows)
        self.assertEqual(out["projections"][0]["pick"],"A0")
        self.assertFalse(out["principal"]["legs"])

class Reports(unittest.TestCase):
    def test_completed_only(self):
        make=functions("blog_seed.py",{"daily_report","parse_date"},{**globals(),"SPORTS":{"Football"}})["daily_report"]
        now=datetime(2026,12,16,10,tzinfo=timezone.utc)
        row=dict(sport_key="soccer_test",event_id="m",completed=True,home_team="A",away_team="B",
                 commence_time="2026-12-15T17:00:00Z",scores=[dict(name="B",score="0"),dict(name="A",score="2")])
        self.assertIn("A bat B 2–0",make([row],now)["content"])
        self.assertIsNone(make([{**row,"completed":False},{**row,"scores":[]}],now))
        self.assertIsNone(make([row,{**row,"scores":[dict(name="A",score=1),dict(name="B",score=1)]}],now))

class DailySchedule(unittest.IsolatedAsyncioTestCase):
    async def test_report_during_external_backoff_respects_pause_and_existing_article(self):
        from types import SimpleNamespace
        from unittest.mock import AsyncMock, MagicMock
        import uuid
        now=datetime(2026,12,16,10,tzinfo=timezone.utc)
        state={"paused":False,"next_poll_at":(now+timedelta(hours=1)).isoformat(),"last_error":"rate_limited"}
        db=SimpleNamespace(blog_posts=AsyncMock(),blog_news_state=AsyncMock(),scores_archive=MagicMock())
        db.blog_posts.find_one.return_value=None
        db.blog_posts.count_documents.return_value=0
        db.blog_posts.update_one.return_value=SimpleNamespace(upserted_id="scores:2026-12-15")
        db.blog_news_state.find_one.return_value=state
        db.blog_news_state.find_one_and_update.side_effect=lambda query,update,**kw:update["$set"]
        cursor=db.scores_archive.find.return_value.sort.return_value.limit.return_value
        cursor.to_list=AsyncMock(return_value=[dict(sport_key="soccer_test",event_id="a",completed=True,
            home_team="A",away_team="B",commence_time="2026-12-15T17:00:00Z",
            scores=[dict(name="B",score="0"),dict(name="A",score="2")])])
        fetch=AsyncMock()
        ns=functions("blog_seed.py",{"synchronize_news","daily_report","parse_date","publish_daily_report","report_between_polls"},
            {**globals(),"SPORTS":{"Football"},"uuid":uuid,"utc_now":lambda:now,"COLLECTOR_ID":"test",
             "config":lambda:{"enabled":True,"daily_limit":16},"ReturnDocument":SimpleNamespace(AFTER=True),"fetch_candidates":fetch})
        sync=ns["synchronize_news"]
        self.assertEqual((await sync(db))["added"],1)
        self.assertEqual(db.blog_posts.update_one.await_args.args[0],{"_id":"scores:2026-12-15"})
        self.assertEqual(set(db.blog_posts.update_one.await_args.args[1]),{"$setOnInsert"})
        self.assertNotIn("next_poll_at",db.blog_news_state.update_one.await_args.args[1]["$set"])
        db.blog_posts.find_one.return_value={"_id":"scores:2026-12-15"}
        self.assertEqual((await sync(db))["added"],0)
        state["paused"]=True
        self.assertEqual((await sync(db))["status"],"paused")
        db.blog_posts.update_one.assert_awaited_once()
        fetch.assert_not_awaited()

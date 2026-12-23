import ast, asyncio, copy, time, unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

ROOT=Path(__file__).parents[1]
def load(file,names,ns):
    tree=ast.parse((ROOT/file).read_text())
    nodes=[n for n in tree.body if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)) and n.name in names]
    exec(compile(ast.Module(body=nodes,type_ignores=[]),'today-regression','exec'),ns)
    return ns

class TodayCache(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.now=datetime.now(timezone.utc)
        self.future=(self.now+timedelta(hours=2)).isoformat()
        self.matches=[{"id":"a","commence_time":self.future}]
        self.meta={"updated_at":"base","montante_quotes_updated_at":"targeted"}
        self.count=0
        self.thread_gate=__import__("threading").Event()
        async def find_one(*_):return dict(self.meta)
        async def matches(_):return self.matches
        async def hybrid():pass
        async def snapshot():
            return dict(matches=self.matches,combo_inputs=[],source_cache_updated_at=self.meta["updated_at"],
                        targeted_quotes_updated_at=self.meta["montante_quotes_updated_at"])
        async def restore(): pass
        def build(*_):
            self.count+=1
            self.thread_gate.wait(2)
            return {"families":{"all":{"tiers":{"sure":{"legs":[{"commence_time":self.future,"pick":"test"}]}}}}}
        self.ns=load('server.py',{'_quality_today_data','_today_cached_tickets_current'},{
            "asyncio":asyncio,"datetime":datetime,"timezone":timezone,"time":time,"copy":copy,
            "_today_restore_task":None,"_restore_today_combo_cache":restore,"_get_prediction_snapshot":snapshot,
            "_today_combo_executor":None,"logging":__import__("logging"),
            "_today_quality_task":None,"_today_quality_cache":{"at":0.,"source":None,"data":None},
            "_discovery_day":lambda now:now.date().isoformat(),"_parse_iso":lambda v:datetime.fromisoformat(v) if v else None,
            "db":SimpleNamespace(odds_cache=SimpleNamespace(find_one=find_one)),
            "fetch_all_matches":matches,"_get_hybrid_registry":hybrid,
            "build_today_combos_by_sport":build,"_run_analysis":build,"_queue_today_archive":lambda *_:None})
        self.get=self.ns['_quality_today_data']
    async def test_timeout_does_not_cancel_shared_build(self):
        with self.assertRaises(asyncio.TimeoutError):await asyncio.wait_for(self.get(),timeout=.01)
        self.assertEqual(self.count,1)
        self.assertFalse(self.ns['_today_quality_task'].done())
        self.thread_gate.set()
        await asyncio.gather(self.get(),self.get())
        self.assertEqual(self.count,1)
    async def test_cached_response_is_isolated_from_masking_and_targeted_refresh(self):
        self.thread_gate.set()
        first=await self.get()
        first["families"]["all"]["tiers"]["sure"]["legs"].clear()
        second=await self.get()
        self.assertEqual(len(second["families"]["all"]["tiers"]["sure"]["legs"]),1)
        self.assertEqual(self.count,1)
        self.meta["montante_quotes_updated_at"]="new"
        self.ns["_today_quality_cache"]["at"]-=181
        await self.get()
        self.assertEqual(self.count,2)
    async def test_started_ticket_is_never_reused(self):
        self.thread_gate.set();await self.get()
        self.ns["_today_quality_cache"]["data"]["families"]["all"]["tiers"]["sure"]["legs"][0]["commence_time"]=(self.now-timedelta(seconds=1)).isoformat()
        await self.get()
        self.assertEqual(self.count,2)

class TodayReason(unittest.TestCase):
    def test_unqualified_tomorrow_does_not_hide_todays_fixtures(self):
        now=datetime.now(timezone.utc)
        ns=load('prediction_engine.py',{'build_today_combos_by_sport'},{
            'List':list,'Dict':dict,'datetime':datetime,'timezone':timezone,'timedelta':timedelta,
            '_is_upcoming':lambda _:True,'_today_pool':lambda _:[],
            'SPORT_FAMILIES':[('all','Tous'),('soccer','Football')],
            'TODAY_QUALITY_PROFILES':[], 'TODAY_SELECTION_VERSION':'test'})
        rows=[{'sport_key':'soccer_test','commence_time':(now+timedelta(days=i)).isoformat()} for i in (0,1)]
        result=ns['build_today_combos_by_sport'](rows)
        self.assertEqual(result['day_offset'],0)
        self.assertEqual(result['families']['soccer']['availability_reason'],'no_eligible_markets')
        self.assertEqual(result['families']['soccer']['next_fixture_date'], (now+timedelta(hours=25)).date().isoformat())

class CatalogueCache(unittest.IsolatedAsyncioTestCase):
    async def test_compact_catalogue_serves_existing_snapshot_while_refreshing(self):
        now = time.monotonic()
        started = []
        ns = load('server.py', {'_catalogue_snapshot'}, {
            'time': time, 'PREDICTION_CACHE_TTL': 300,
            '_prediction_cache': {'matches': [{'id': 'existing'}], 'timestamp': now - 40},
            '_ensure_prediction_snapshot_task': lambda: started.append(True),
        })
        snapshot, mode = await ns['_catalogue_snapshot'](True)
        self.assertEqual(mode, 'refreshing')
        self.assertEqual(snapshot['matches'], [{'id': 'existing'}])
        self.assertEqual(started, [True])
        self.assertIsNot(snapshot, ns['_prediction_cache'])


class DetailCacheRouting(unittest.TestCase):
    def test_detail_and_insights_use_bounded_cached_catalogue(self):
        tree=ast.parse((ROOT / "server.py").read_text())
        for name in ("get_single_match", "match_observed_insights"):
            route=next(n for n in tree.body if getattr(n,"name",None)==name)
            calls=[n for n in ast.walk(route) if isinstance(n,ast.Call) and isinstance(n.func,ast.Name)]
            self.assertTrue(any(n.func.id=="_catalogue_snapshot" and n.args and isinstance(n.args[0],ast.Constant) and n.args[0].value is True for n in calls))
            self.assertFalse(any(n.func.id=="_get_prediction_snapshot" for n in calls))

class RenewalCohort(unittest.TestCase):
    def test_first_month_requires_completed_grace_and_counts_one_cycle_per_customer(self):
        now = datetime(2026, 11, 10, tzinfo=timezone.utc)
        ns = load('server.py', {'_quality_payment_metrics'}, {
            'timedelta': timedelta, '_quality_time': lambda value: value,
            '_quality_number': float,
        })
        def row(user, ref, ago, duration=30, environment='live'):
            paid = now - timedelta(days=ago)
            return dict(user_id=user, reference=ref, status='approved', approved_at=paid,
                        created_at=paid, payment_environment=environment, amount_fcfa=10500,
                        activation_expires_at=paid + timedelta(days=duration))
        rows = [row('a', 'a1', 55), row('a', 'a2', 27), row('b', 'b1', 40),
                row('c', 'c1', 34), row('test', 'test', 45, environment='sandbox')]
        data = ns['_quality_payment_metrics'](rows, now, 30)
        self.assertEqual((data['first_30d_due'], data['first_30d_renewed']), (2, 1))
        self.assertEqual(data['first_30d_renewal_percent'], 50)


class SubscriptionExample(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        import server
        self.api = server
        self.now = datetime.now(timezone.utc)
        self.row = dict(is_primary_official=True, match_id="fixture", signature="first",
            sport_key="soccer_epl", home_team="A", away_team="B", pick="A", pick_odds=1.6,
            result="won", final_score="2-1", created_at=(self.now-timedelta(hours=6)).isoformat(),
            commence_time=(self.now-timedelta(hours=5)).isoformat(),
            reconciled_at=(self.now-timedelta(hours=2)).isoformat(),
            official_snapshot={"pick_odds":1.8, "user_email":"internal@example.test", "official_track_eligible":False})

    def test_only_real_winners_at_the_frozen_price(self):
        valid, = self.api._subscription_wins([self.row],self.now)
        self.assertEqual(valid["pick_odds"],1.8)
        self.assertTrue(valid["result_verified"])
        self.assertFalse({"user_email","official_snapshot"} & valid.keys())
        for fields in [dict(result="lost"),dict(result="void"),dict(result="pending"),dict(is_combo=True),
                       dict(analysis_only=True),dict(synthetic=True),dict(source="synthetic"),
                       dict(final_score=""),dict(final_score="TBD"),dict(reconciled_at=None),
                       dict(reconciled_at=self.row["created_at"]),dict(created_at=self.row["commence_time"]),
                       dict(reconciled_at=(self.now+timedelta(days=1)).isoformat()),
                       dict(official_snapshot={"pick_odds":float("nan")}),dict(is_primary_official=False)]:
            self.assertFalse(self.api._subscription_wins([dict(self.row,**fields)],self.now))

    def test_duplicate_fixtures_and_limits(self):
        earlier_loss=dict(self.row,result="lost",signature="old",created_at=(self.now-timedelta(hours=8)).isoformat())
        self.assertFalse(self.api._subscription_wins([self.row,earlier_loss],self.now))
        rows=[dict(self.row,signature=str(i),match_id=str(i),home_team=str(i)) for i in range(6)]
        self.assertEqual(len(self.api._subscription_wins(rows+rows,self.now)),3)

    async def test_no_winner_never_substitutes_a_loser(self):
        from unittest.mock import patch,AsyncMock
        from mongomock_motor import AsyncMongoMockClient
        db = AsyncMongoMockClient().test
        await db.predictions_history.insert_one(dict(self.row,result="lost"))
        with patch.object(self.api,"db",db),patch.object(self.api,"_highlight_reads",self.api.PublicReads()):
            response=await self.api.subscription_analysis_example(SimpleNamespace(headers={}))
            self.assertEqual(response["examples"],[])
            self.assertIsNone(response["example"])

    async def test_coverage_excludes_roi_amounts(self):
        from unittest.mock import patch, AsyncMock
        rows=[self.row,dict(self.row,match_id="m2",home_team="C",signature="two",result="pending")]
        from mongomock_motor import AsyncMongoMockClient
        db = AsyncMongoMockClient().test
        old = dict(self.row, match_id="old", commence_time=(self.now-timedelta(days=40)).isoformat(),
                   created_at=(self.now-timedelta(days=41)).isoformat())
        await db.predictions_history.insert_many(rows+[old])
        with patch.object(self.api,"db",db),patch.object(self.api,"_track_rows_cache",None), \
                patch.object(self.api,"_period_reads",self.api.PublicReads()),patch.object(self.api,"_week_reads",self.api.PublicReads()),patch.object(self.api,"_track_analytics_cache",{}):
            data=await self.api.track_record_analytics(30,"all")
        self.assertEqual(data["coverage"],dict(total=2,settled=1,pending=1,percent=50.0))

    async def test_week_cache_shared_across_periods_without_partial_or_duplicate_results(self):
        from unittest.mock import patch
        from mongomock_motor import AsyncMongoMockClient
        db = AsyncMongoMockClient().test
        for ago in (0, 3, 8, 24, 35, 91):
            def prior(key):
                return (datetime.fromisoformat(self.row[key])-timedelta(days=ago)).isoformat()
            await db.predictions_history.insert_one(dict(self.row, match_id=str(ago), signature=str(ago),
                commence_time=prior("commence_time"), created_at=prior("created_at")))
        with patch.object(self.api,"db",db),patch.object(self.api,"_track_rows_cache",None), \
                patch.object(self.api,"_week_reads",self.api.PublicReads()),patch.object(self.api,"_period_reads",self.api.PublicReads()):
            for days,count in ((7,2),(30,4),(90,5)):
                rows = await self.api._period_rows(days,self.now-timedelta(days=days),self.now)
                self.assertEqual(len(rows),count)
                self.assertEqual(len(set(r["signature"] for r in rows)),count)

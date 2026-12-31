"""Run production journal code against isolated archives without external services."""
import logging
import ast, asyncio, copy, hashlib, json, math, re, statistics, sys, time, types, unicodedata, unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional
from unittest.mock import patch, AsyncMock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from match_journal_cache import MatchJournalCache

def subset(path, names, context):
    nodes = [n for n in ast.parse((ROOT/path).read_text()).body
             if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name in names]
    assert len(nodes) == len(names)
    for n in nodes:
        n.decorator_list = []
    exec(compile(ast.Module(body=nodes,type_ignores=[]),path,"exec"),context)

class Registry:
    def __init__(self):
        self.items = {}
        self.reads = 0

    def find(self, query, projection):
        self.reads += 1
        async def fetch(length):
            return [{"_id":k, "market_analysis_snapshot":self.items[k]} for k in query["_id"]["$in"] if k in self.items]
        return types.SimpleNamespace(to_list=fetch)

class Journal(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        engine = types.ModuleType("prediction_engine")
        subset("prediction_engine.py", {"_hybrid_number","_absolute_win_probability"},engine.__dict__)
        cls.engine = engine
        cls.scope = dict(globals(), _OFFICIAL_POLICY="official", _MATCH_POLICY="one_verified_winner_per_match_v1",
                         TRACK_RECORD_STAKE_XOF=100, TRACK_RECORD_BASE_BANKROLL=10000)
        subset("server.py", {"_parse_iso","_normalize_sport","_evaluate_pick_result","_official_event_key",
              "_ranked_match_outcome","_match_winner","_match_view_rows","get_track_record_public",
              "_track_read_optional", "_journal_metadata", "_prepare_match_journal", "track_record_endpoint", "winning_journal"}, cls.scope)

    def setUp(self):
        self.reg = Registry()
        self.rows = []
        meta = types.SimpleNamespace(find_one=AsyncMock(return_value={}))
        db = types.SimpleNamespace(official_prediction_registry=self.reg,system_meta=meta,scores_cache=meta)
        async def badges(db,rows): return rows
        self.ctx = self.scope
        self.ctx.update(db=db, _match_archive_cache={}, _match_archive_lock=asyncio.Lock(),
                        _forward_track_rows=AsyncMock(return_value=(self.rows,self.rows,False)),
                        _MATCH_START=datetime(2026,12,20,11,17,30,tzinfo=timezone.utc), _get_track_rows=AsyncMock(return_value=(self.rows,self.rows,False)),enrich_match_badges=badges)
        modules = patch.dict(sys.modules, {"prediction_engine":self.engine})
        modules.start()
        self.addCleanup(modules.stop)

    def add(self, wins, **extra):
        i = str(len(self.rows))
        row = dict(match_id=i, signature=i, sport_key="soccer_france",home_team="Alpha",away_team="Beta",
                   commence_time="2026-12-21T10:00:00+00:00",reconciled_at="2026-12-21T12:15:00+00:00",
                   final_score="3-1",pick="Beta",market="h2h",pick_odds=1.4,result="lost",label="safe")
        row.update(extra)
        self.rows.append(row)
        base = dict(quote_status="fresh",best_bookmaker="Test",num_books=2,estimated_win_probability=60)
        choices = [dict(base,market="totals",pick="Over 2.5",pick_point=2.5,pick_odds=1.65),
                   dict(base,market="h2h",pick="Alpha",pick_odds=2.1),
                   dict(base,market="btts",pick="Yes",pick_odds=1.8)]
        key = self.ctx["_official_event_key"](row)
        self.reg.items[key] = dict(captured_at="2026-12-21T09:00:00+00:00",recommendations=choices[:wins])
        return row

    async def journal(self, **kw):
        snapshot, first = await self.ctx["_prepare_match_journal"]()
        if not kw:
            return first
        return await self.ctx["get_track_record_public"](result_mode="match", prepared=snapshot, **kw)

    async def test_one_two_three(self):
        for wins in [1,2,3]:
            row=self.add(wins)
            grades=self.ctx["_ranked_match_outcome"](row,self.reg.items[self.ctx["_official_event_key"](row)])
            self.assertEqual(grades["won"],wins)
        frozen=copy.deepcopy(self.rows)
        body=await self.journal()
        self.assertEqual(body["stats"]["wins"],3)
        self.assertEqual(body["stats"]["win_rate_precise"],100)
        self.assertNotIn("roi_percent",body["stats"])
        self.assertEqual(len(body["results"]),3)
        for r in body["results"]:
            self.assertEqual((r["pick"],r["odds"],r["status"]),("Over 2.5",1.65,"won"))
            self.assertIsNone(r["profit_xof"])
        self.assertEqual(self.rows,frozen)
        self.assertEqual((await self.ctx["get_track_record_public"]())["stats"]["losses"],3)

    async def test_pagination_filters_cache_and_score_correction(self):
        for _ in range(25): self.add(1)
        self.add(0)
        a=await self.journal(page=2,journal_status="won",sport="football",q="Over")
        self.assertEqual((len(a["results"]),a["total_results"],a["stats"]["wins"]),(5,25,25))
        self.assertEqual((await self.journal(journal_status="lost"))["total_results"],1)
        self.assertEqual(self.reg.reads,1)
        self.rows[0]["final_score"]="0-1"
        self.assertEqual((await self.journal())["stats"]["wins"],24)
        self.assertEqual(self.reg.reads,2)

    async def test_absent_late_and_unverifiable(self):
        self.add(1)
        self.reg.items.clear()
        late=self.add(2)
        self.reg.items[self.ctx["_official_event_key"](late)]["captured_at"]=late["commence_time"]
        self.add(1,reconciled_at=None)
        self.add(2,is_combo=True)
        self.add(1,result="void",final_score="1-1")
        self.add(3,result="won",pick="Alpha")
        a=await self.journal()
        self.assertEqual([a["stats"][k] for k in ("wins","losses","voids")],[1,4,1])
        self.assertEqual(a["results"][0]["pick"],"Alpha")
        self.assertEqual(a["results"][0]["odds"],1.4)

    async def test_forward_boundary(self):
        scope=dict(self.ctx, _TRACK_HISTORY_PROJECTION={}, _official_history_rows=lambda rows:rows)
        subset("server.py", {"_forward_track_rows"}, scope)
        rows=[{"commence_time":date} for date in ["2026-12-20T11:17:29Z","2026-12-20T11:17:30Z",None]]
        def find(query, projection):
            self.assertEqual(query["commence_time"]["$gte"], "2026-12-20T11:17:30+00:00")
            return types.SimpleNamespace(batch_size=lambda n: types.SimpleNamespace(to_list=AsyncMock(return_value=rows)))
        scope["db"].predictions_history=types.SimpleNamespace(find=find)
        self.assertEqual((await scope["_forward_track_rows"]())[1], [rows[1]])
        await self.journal()
        self.ctx["_get_track_rows"].assert_not_awaited()

    async def test_parallel_readers_pages_and_filters_share_one_build(self):
        for i in range(25):
            self.add(i % 2, home_team="Alpha" if i % 2 else "Gamma")
        storage = types.SimpleNamespace(find_one=AsyncMock(return_value=None), update_one=AsyncMock())
        cache = MatchJournalCache(self.ctx["_prepare_match_journal"], storage, self.ctx["_MATCH_POLICY"])
        self.ctx["_match_journal"] = cache
        route = self.ctx["track_record_endpoint"]
        pages = await asyncio.gather(*(route(result_mode="match", journal_status="won") for _ in range(20)))
        self.assertTrue(all(x is pages[0] for x in pages))
        self.assertEqual(len(pages[0]["results"]), 12)
        self.assertEqual(len((await route(result_mode="match"))["results"]), 20)
        page2 = await route(result_mode="match", page=2)
        self.assertEqual(len(page2["results"]), 5)
        filtered = await route(result_mode="match", q="Gamma", journal_status="lost")
        self.assertEqual(filtered["total_results"], 13)
        self.assertEqual(filtered["stats"], pages[0]["stats"])
        self.ctx["_forward_track_rows"].assert_awaited_once()
        self.assertEqual(self.reg.reads, 1)
        cache.worker.cancel()
        await asyncio.gather(cache.worker, return_exceptions=True)

    async def test_winners_only_projection_before_pagination_does_not_change_admin_history(self):
        for i in range(45):
            self.add(i % 2, home_team="Alpha" if i % 2 else "Gamma")
        storage = types.SimpleNamespace(find_one=AsyncMock(return_value=None), update_one=AsyncMock())
        cache = MatchJournalCache(self.ctx["_prepare_match_journal"], storage, self.ctx["_MATCH_POLICY"])
        self.ctx["_match_journal"] = cache
        public = self.ctx["winning_journal"]
        try:
            first = await public(result_mode="match")
            second = await public(result_mode="match", page=2)
            self.assertEqual((len(first["results"]), len(second["results"])), (20, 2))
            self.assertEqual(first["stats"], {"wins": 22})
            self.assertNotIn("sync", first)
            self.assertTrue(all(row["status"] == "won" and "match_outcome" not in row
                                for row in first["results"] + second["results"]))
            self.assertEqual((await public(result_mode="match", q="Gamma"))["total_results"], 0)
            self.assertEqual((await public(result_mode="official"))["results"], [])
            admin = await self.ctx["track_record_endpoint"](result_mode="match", journal_status="lost")
            self.assertEqual((admin["total_results"], admin["stats"]["losses"]), (23, 23))
            self.assertEqual((await public(result_mode="match"))["stats"], {"wins": 22})
        finally:
            cache.worker.cancel()
            await asyncio.gather(cache.worker, return_exceptions=True)

    async def test_restart_expiry_and_partial_refresh(self):
        self.add(1)
        snapshot, page = await self.ctx["_prepare_match_journal"]()
        storage = types.SimpleNamespace(find_one=AsyncMock(), update_one=AsyncMock())
        build = AsyncMock(return_value=(snapshot, dict(page, history_scope="recent_matches")))
        cache = MatchJournalCache(build, storage, self.ctx["_MATCH_POLICY"])
        now = datetime.now(timezone.utc)
        storage.find_one.return_value = dict(saved_at=(now-timedelta(minutes=6)).isoformat(), page=page)
        await cache._restore()
        self.assertIsNone(cache.page)
        storage.find_one.return_value["saved_at"] = now.isoformat()
        await cache._restore()
        self.assertIs(cache.page, page)
        self.assertIsNone(cache.snapshot)
        expires = cache.expires
        cache.start = lambda: None
        reader = asyncio.create_task(cache.read(False))
        await asyncio.sleep(0)
        self.assertFalse(reader.done())
        await cache._refresh()
        self.assertIs(await asyncio.wait_for(reader, 1), snapshot)
        self.assertEqual(cache.expires, expires)
        self.assertIs(cache.page, page)
        storage.update_one.assert_not_called()
        build.return_value = (snapshot, page)
        await cache._refresh()
        self.assertIs(cache.snapshot, snapshot)
        storage.update_one.assert_awaited_once()
        build.return_value = (object(), dict(page, history_scope="recent_matches"))
        await cache._refresh()
        self.assertIs(cache.snapshot, snapshot)
        self.assertIs(cache.page, page)

    async def test_same_kickoff_keeps_identical_page_boundaries(self):
        for _ in range(28):
            self.add(1)
        first = await self.journal()
        self.rows.reverse()
        again = await self.journal()
        self.assertEqual([x["id"] for x in first["results"]], [x["id"] for x in again["results"]])

    async def test_slow_badges_are_prepared_once_for_pagination_and_filters(self):
        for i in range(45):
            self.add(1, home_team=f"Team {i}")
        original = copy.deepcopy(self.rows)

        async def resolve(db, rows):
            await asyncio.sleep(.08)  # longer than the old 60ms cancellation
            return [dict(row, home_logo="badge-" + row["home_team"]) for row in rows]

        resolver = self.ctx["enrich_match_badges"] = AsyncMock(side_effect=resolve)
        snapshot, first = await self.ctx["_prepare_match_journal"]()
        for opts in (dict(page=2), dict(page=3), dict(sport="football", q="Team 2")):
            data = await self.ctx["get_track_record_public"](prepared=snapshot, result_mode="match", **opts)
            self.assertTrue(data["results"])
            for row in data["results"]:
                self.assertEqual(row["home_logo"], "badge-" + row["home_team"])
                self.assertNotIn("_journal_badges_ready", row)
            self.assertEqual(data["stats"], first["stats"])
        resolver.assert_awaited_once()
        self.assertEqual(self.rows, original)

    async def test_picture_source_failure_preserves_scores(self):
        self.add(1)
        self.ctx["enrich_match_badges"] = AsyncMock(side_effect=TimeoutError())
        result = await self.journal()
        self.assertEqual(result["results"][0]["final_score"], "3-1")
        self.assertEqual(result["stats"]["wins"], 1)

    async def test_old_matches_outside_prepared_window_get_separate_lookup(self):
        for i in range(501):
            self.add(0, result="won", home_team=f"Team {i}")

        async def resolve(db, rows, **options):
            return [dict(row, away_logo="crest") for row in rows]

        resolver = self.ctx["enrich_match_badges"] = AsyncMock(side_effect=resolve)
        snapshot, first = await self.ctx["_prepare_match_journal"]()
        self.assertEqual(len(resolver.await_args_list[0].args[1]), 500)
        await self.ctx["get_track_record_public"](prepared=snapshot, result_mode="match",
                                                   per_page=100, page=1)
        last = await self.ctx["get_track_record_public"](prepared=snapshot, result_mode="match",
                                                         per_page=100, page=6)
        self.assertEqual(last["results"][0]["away_logo"], "crest")
        self.assertEqual(sum(len(call.args[1]) for call in resolver.await_args_list), 501)
        self.assertEqual(resolver.await_args.kwargs, {"refresh_wait": 0.35})

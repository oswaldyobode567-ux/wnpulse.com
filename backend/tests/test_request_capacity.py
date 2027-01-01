"""Isolated API tests. No lifespan, remote providers, or live MongoDB."""
import asyncio
import gzip
import threading
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException

import server
from auth import create_access_token
from request_capacity import CompactCatalogue, PasswordWorkers


class CapacityTests(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = SimpleNamespace(auth_sessions=AsyncMock(), users=AsyncMock(), security_rate_limits=AsyncMock())
        self.enterContext(patch.object(server, "db", self.db))
        self.client = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=server.app), base_url="http://localhost"))
        self.token = create_access_token("a", "a@example.org")
        self.headers = {"Authorization": "Bearer " + self.token, "Origin": "https://www.wnpulse.com"}

    async def test_token_uniqueness_and_validation_before_lookup(self):
        self.assertNotEqual(self.token, create_access_token("a", "a@example.org"))
        self.assertEqual(await server._validate_registered_session("invalid"), (False, "INVALID_TOKEN"))
        self.db.auth_sessions.find_one.assert_not_called()
        for row in (None, {"user_id": "b"}, {"user_id": "a", "revoked": True}):
            self.db.auth_sessions.find_one.return_value = row
            self.assertEqual(await server._validate_registered_session(self.token), (False, "SESSION_REVOKED"))
        self.db.users.find_one.assert_not_called()

    async def test_auth_failure_does_not_grant_access_or_log_out(self):
        self.db.auth_sessions.find_one.side_effect = TimeoutError()
        response = await self.client.get("/api/auth/me", headers=self.headers)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.headers["access-control-allow-origin"], self.headers["Origin"])
        self.assertEqual(response.headers["retry-after"], "5")
        self.assertIn("no-store", response.headers["cache-control"])
        self.db.users.find_one.assert_not_called()

    async def test_auth_limits_required(self):
        counter = self.db.security_rate_limits.find_one_and_update
        counter.side_effect = TimeoutError()
        for scope in ("register_ip", "login_email", "forgot_ip", "reset_token", "social_start"):
            with self.assertRaises(HTTPException) as exc:
                await server._consume_security_limit(scope, "local", limit=1, window_seconds=60)
            self.assertEqual(exc.exception.status_code, 503)
        counter.side_effect = None
        counter.return_value = {"count": 2}
        with self.assertRaises(HTTPException) as exc:
            await server._consume_security_limit("login_ip", "local", limit=1, window_seconds=60)
        self.assertEqual(exc.exception.status_code, 429)

    async def test_validation_does_not_echo_password(self):
        secret = "private" * 24
        response = await self.client.post("/api/auth/login", json={"email": "invalid", "password": secret})
        self.assertEqual(response.status_code, 422)
        self.assertNotIn(secret, response.text)
        self.assertIsNotNone(server._password_security_error("abcdé" * 13))

    async def test_cancelled_work_holds_slot_until_exited(self):
        work = PasswordWorkers(1, timeout=0.1)
        self.addCleanup(work.pool.shutdown)
        running, stop = threading.Event(), threading.Event()

        def wait():
            running.set()
            stop.wait(2)

        task = asyncio.create_task(work(wait))
        self.assertTrue(await asyncio.to_thread(running.wait, 1))
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        try:
            with self.assertRaises(HTTPException) as exc:
                await work(str, 1)
            self.assertEqual(exc.exception.status_code, 503)
        finally:
            stop.set()
        self.assertEqual(await work(str, 2), "2")

    async def test_cache_coalesces_and_invalidates(self):
        cache = CompactCatalogue()
        calls = []
        manifest = {}

        def render():
            calls.append(1)
            return [len(calls)]

        hits = await asyncio.gather(*(cache.response(1, manifest, render, "gzip") for _ in range(25)))
        self.assertEqual(len(calls), 1)
        self.assertEqual(gzip.decompress(hits[0].body), b"[1]")
        self.assertEqual((await cache.response(1, manifest, render, "identity")).body, b"[1]")
        self.assertEqual((await cache.response(2, manifest, render, "")).body, b"[2]")
        self.assertEqual((await cache.response(2, {}, render, "")).body, b"[3]")

    async def test_entitlement_rechecked_before_serving_cached_bytes(self):
        self.db.auth_sessions.find_one.return_value = {"user_id": "a", "last_seen_at": datetime.now(timezone.utc)}
        self.db.users.find_one.return_value = {"id": "a", "active_session_hash": server._auth_token_hash(self.token)}
        snapshot = {"timestamp": 1, "matches": [{"id": "test"}], "calibration": {},
                    "predictions": [{"match_id": "test", "pick": "MEMBER_ONLY"}]}
        self.enterContext(patch.object(server, "_catalogue_snapshot", AsyncMock(return_value=(snapshot, "hit"))))
        self.enterContext(patch.object(server, "_discovery_manifest", AsyncMock(return_value={})))
        self.enterContext(patch.object(server, "_public_catalogue", CompactCatalogue()))
        self.enterContext(patch.object(server, "_member_catalogue", CompactCatalogue()))
        access = self.enterContext(patch.object(server, "_has_paid_access", AsyncMock(side_effect=[True, False, False, True])))
        for headers, paid in [(self.headers, True), ({}, False), (self.headers, False), (self.headers, True)]:
            response = await self.client.get("/api/matches?compact=true", headers=headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual("MEMBER_ONLY" in response.text, paid)
            self.assertIn("no-store", response.headers["cache-control"])
        self.assertEqual(access.await_count, 4)
        self.db.auth_sessions.find_one.return_value = {"user_id": "a", "revoked": True}
        response = await self.client.get("/api/matches?compact=true", headers=self.headers)
        self.assertEqual(response.status_code, 401)
        self.assertNotIn("MEMBER_ONLY", response.text)

    async def test_member_view_protects_selection_details_without_hiding_losses(self):
        pick = {"match_id": "test", "pick": "member", "selection_factors": ["internal"], "num_books": 4}
        state = {"status": "ACTIVE", "current_picks": [pick], "history": [{"day": 1, "status": "LOSS", "picks": [pick]}]}
        for role in ("free", "pro", "admin"):
            account = {"subscription": role, "is_admin": role == "admin"}
            with patch.object(server, "_get_user_from_payload", AsyncMock(return_value=account)):
                view = await server._montante_view_for_payload(state, {"sub": "a"})
            self.assertEqual(view["history"][0]["status"], "LOSS")
            self.assertEqual("selection_policy" in view, role == "admin")
            self.assertEqual("internal" in str(view), role == "admin")
            self.assertEqual(bool(view["current_picks"]), role != "free")
            self.assertEqual(bool(view["history"][0]["picks"]), role != "free")
        self.assertIn("selection_factors", pick)

    async def test_empty_and_unpriced_fixture_never_exposes_unissued_predictions(self):
        from request_capacity import PublicReads
        day = "2099-12-01T12:00:00Z"
        rows = [dict(id=str(n), sport_key=k, commence_time=day, home_team="A", away_team="B")
                for n,k in enumerate(["soccer_test","basketball_test","mma_test","soccer_cup"])]
        snap = dict(matches=rows,predictions=[dict(match_id=str(n),pick="locked") for n in range(3)])
        self.enterContext(patch.object(server, "_landing_reads", PublicReads()))
        self.enterContext(patch.object(server, "_catalogue_snapshot", AsyncMock(return_value=(snap,"hit"))))
        manifest = {"entries":[{"match_id":"0","prediction":{"pick":"free","selection_factors":["internal"]}}]}
        self.enterContext(patch.object(server, "_discovery_manifest", AsyncMock(return_value=manifest)))
        data = (await self.client.get("/api/discovery/fixtures")).json()
        self.assertEqual(len(data),2)
        self.assertEqual(data[0]["pick"],"free")
        self.assertNotIn("selection_factors",data[0])
        self.assertNotIn("pick",data[1])

    async def test_public_read_collapses_bursts_recovers_after_failure(self):
        from request_capacity import PublicReads
        cache = PublicReads(capacity=1)
        loader = AsyncMock(side_effect=[TimeoutError(),1,2])
        with self.assertRaises(TimeoutError):
            await cache.get("day",5,loader)
        results = await asyncio.gather(*(cache.get("day",5,loader) for _ in range(15)))
        self.assertEqual(results,[1]*15)
        self.assertEqual(await cache.get("other",5,loader),2)
        self.assertEqual(len(cache.results),1)
        self.assertEqual(loader.await_count,3)

    async def test_only_opted_in_history_is_served_during_refresh(self):
        from request_capacity import PublicReads
        cache = PublicReads()
        loader = AsyncMock(side_effect=[1, 2, 3])
        self.assertEqual(await cache.get("history", 0, loader), 1)
        self.assertEqual(await cache.get("history", 0, loader, stale_seconds=15), 1)
        await cache.tasks["history"]
        self.assertEqual(await cache.get("history", 1, loader), 3)

    async def test_sports_workers_share_one_small_fixture_read(self):
        from request_capacity import PublicReads
        query = AsyncMock(return_value={"data": [{"id":"a", "sport_key":"soccer_epl"}]})
        db = SimpleNamespace(odds_cache=SimpleNamespace(find_one=query))
        with patch.object(server, "db", db), patch.object(server, "_stats_fixtures", PublicReads()):
            a,b = await asyncio.gather(server._scheduled_stats_fixtures(),server._scheduled_stats_fixtures())
        self.assertEqual(a,b)
        self.assertEqual(a[0]["id"],"a")
        self.assertEqual(query.await_count,1)
        self.assertNotIn("data.bookmakers",query.await_args.args[1])
        self.assertIn("data.home_team",query.await_args.args[1])

    async def test_discovered_cups_prioritize_italy_without_synthetic_odds(self):
        import odds_service as odds
        client = SimpleNamespace(get=AsyncMock(return_value=SimpleNamespace(status_code=200,json=lambda:[
            {"slug":s} for s in ["spain-copa-del-rey","italy-supercoppa","italy-supercoppa-outright","virtual-supercup","mma"]])))
        from mongomock_motor import AsyncMongoMockClient
        self.assertEqual(await odds._discover_oaio_leagues(client, AsyncMongoMockClient().test), ["italy-supercoppa","spain-copa-del-rey"])
        e=dict(id=14, home="A",away="B",date="2099-12-01T12:00:00Z",league={"name":"Test"},status="pending")
        result=odds._calendar_fixture("italy-supercoppa",e)
        self.assertTrue(result["schedule_only"])
        self.assertEqual(result["bookmakers"],[])
        for change in (dict(status="canceled"),dict(home=""),dict(date="2020-12-01T12:00:00Z"),dict(league=None)):
            self.assertIsNone(odds._calendar_fixture("italy-supercoppa",{**e,**change}))

    def test_customer_renewals_not_counted_as_first_purchases(self):
        from conversion_metrics import first_buyers
        from datetime import timedelta
        now=datetime.now(timezone.utc)
        visits=[dict(_id="campaign",started_at=now-timedelta(days=1),source="instagram")]
        purchase=dict(user_id="a",journey_id="campaign",status="approved",payment_provider="manual_momo",created_at=now,paid_at=now)
        earlier={**purchase,"paid_at":now-timedelta(days=4),"journey_id":None}
        self.assertEqual(first_buyers(visits,[purchase,earlier],now,server._quality_time),{})
        self.assertEqual(first_buyers(visits,[purchase,purchase,{**earlier,"payment_status":"refunded"}],now,server._quality_time),{"instagram":1})


def test_member_sheet_preserves_picks_without_feeds():
    sheet = {"bookmakers":[{"markets":[1]}], "prediction":{"pick":"test",
             "multi_market":{"analysis":[1],"expected_home_goals":1.1}}}
    assert server._viewer_sheet(sheet) == {"prediction":{"pick":"test",
           "multi_market":{"expected_home_goals":1.1}}}
    assert sheet["bookmakers"] and sheet["prediction"]["multi_market"]["analysis"]


def test_observed_xg_is_optional_and_fractional():
    from stats_service import _detail_number
    assert _detail_number("1.83", xg=True) == 1.83
    assert _detail_number("1.83") is None
    for value in (None, True, "nan", "-1", "5%", "inf"):
        assert _detail_number(value, xg=True) is None


def test_calendar_scores_reject_live_and_conflicting_rows():
    import odds_service as odds
    from datetime import timedelta
    now = datetime.now(timezone.utc)
    event = dict(id=14, home="A", away="B", date=(now-timedelta(hours=6)).isoformat(),
                 scores={"home":0,"away":2}, status="settled")
    finals, conflicts = {}, set()
    odds._collect_finals([None,dict(event,status="live"),dict(event,scores={}),
                          dict(event,date=now.isoformat())],"football",now,finals,conflicts)
    assert not finals
    odds._collect_finals([event],"football",now,finals,conflicts)
    assert finals["14"]["home_score"] == 0
    odds._collect_finals([dict(event,scores={"home":1,"away":2}),event],"football",now,finals,conflicts)
    assert not finals and conflicts == {"14"}


class CalendarRecovery(IsolatedAsyncioTestCase):
    async def test_no_quota_does_not_skip_league(self):
        import odds_service as odds
        cache = SimpleNamespace(find_one=AsyncMock(return_value={}),update_one=AsyncMock())
        with patch.object(odds,"ODDS_API_IO_KEY","test"), patch.object(odds,"_reserve_result_request",AsyncMock(return_value=False)), patch.object(odds.secondary,"get",AsyncMock()) as fetch:
            await odds.fetch_odds_api_io_scores_map(SimpleNamespace(scores_cache=cache))
            fetch.assert_not_called()
            self.assertEqual(cache.update_one.call_args.args[1]["$set"]["checked"],{})

    async def test_calendar_keeps_confirmed_unpriced_games_and_finals(self):
        import odds_service as odds
        from datetime import timedelta
        now = datetime.now(timezone.utc)
        async def events(slug,sport,*,db):
            if slug!="russia-khl":return []
            row=dict(id=14,home="A",away="B",league=dict(name="KHL",slug=slug),
                     status="pending",date=(now+timedelta(days=1)).isoformat())
            return [row,dict(row,id=15,status="postponed"),
                    dict(row,id=16,status="settled",scores=dict(home=1,away=0),date=(now-timedelta(days=1)).isoformat())]
        cache=SimpleNamespace(find_one=AsyncMock(return_value={}),update_one=AsyncMock())
        with patch.object(odds,"ODDS_API_IO_KEY","test"), patch.dict(odds.os.environ,{"ODDS_API_IO_MAX_CALLS":"0"}), patch.object(odds,"_discover_oaio_leagues",AsyncMock(return_value=[])), patch.object(odds,"_oaio_selected_bookmakers",AsyncMock(return_value=[])), patch.object(odds,"_fetch_odds_api_io_all_events_unfiltered",events), patch.object(odds,"_secondary_prices",AsyncMock()) as fetch:
            rows=await odds._fetch_odds_api_io_matches(SimpleNamespace(scores_cache=cache))
            fetch.assert_not_called()
            self.assertEqual([r["id"] for r in rows],["oaio-14"])
            self.assertTrue(rows[0]["schedule_only"])
            self.assertEqual(cache.update_one.call_args.args[1]["$set"]["data"]["16"]["away_score"],0)


def test_quote_cache_roundtrip_and_scope():
    from quote_cache import pack_quotes, unpack_quotes, _updates
    data = {"id":"123", "markets":[{"price":1.55,"handicap":None}]*500}
    packed = pack_quotes(data)
    assert isinstance(packed,bytes)
    assert unpack_quotes(packed)==data
    assert unpack_quotes(data)==data
    row = {"_id":"extra_odds:123","fetched_at":"2020-01-01","data":data}
    assert len(_updates([row,dict(row,_id="all_scores"),dict(row,_id="extra_odds:456")]))==1
    assert not _updates([dict(row,data=packed)])


def test_public_estimates_keep_model_values_only():
    row = dict(market="totals",pick="Over 2.5",estimated_win_probability=52.3,
               estimated_loss_probability=47.7,push_probability=0,
               bookmakers=["test"],selection_context="test",pick_odds=1.5)
    items = server._sporting_probabilities([row,dict(row,estimated_win_probability=101),
            dict(row,estimated_win_probability=None),dict(row,estimated_win_probability=True)])
    assert len(items)==1 and items[0]["estimated_win_probability"]==52.3
    assert items[0]["selection_available"] is False
    assert not set(items[0]).intersection({"bookmakers","selection_context","pick_odds"})


class StartupChecks(IsolatedAsyncioTestCase):
    async def test_startup_retries_only_metadata_and_never_charges_on_db_timeout(self):
        for result, calls in ((asyncio.TimeoutError(), 0), ({"cached":True}, 0), ({"cached":False}, 1)):
            with self.subTest(result=result), patch.object(server, "ENABLE_INTERNAL_SCHEDULER", False), \
                 patch.object(server, "get_odds_cache_status", AsyncMock(side_effect=[asyncio.TimeoutError(), result])) as read, \
                 patch.object(server, "_run_with_scheduler_lease", AsyncMock()) as run, \
                 patch.object(server.asyncio, "sleep", AsyncMock()):
                await server._recover_odds_after_startup()
                self.assertEqual(read.await_count, 2)
                self.assertEqual(run.await_count, calls)

    async def test_cold_compact_catalogue_returns_only_upcoming_public_metadata(self):
        future = dict(id="1", sport_key="soccer_epl", sport_title="Premier League",
                      home_team="A", away_team="B", commence_time="2099-05-01T10:00:00Z",
                      prediction={"pick":"SECRET"}, bookmakers=[{"name":"SECRET"}])
        fixtures = [future, dict(future, is_live=True), dict(future, completed=True),
                    dict(future, commence_time="2020-05-01T10:00:00Z")]
        with patch.object(server, "_prediction_cache", {"matches":[]}), \
             patch.object(server, "_catalogue_snapshot", AsyncMock(side_effect=asyncio.TimeoutError)), \
             patch.object(server, "_scheduled_stats_fixtures", AsyncMock(return_value=fixtures)), \
             patch.object(server, "_discovery_manifest", AsyncMock()) as manifest:
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app),
                                         base_url="http://localhost") as client:
                response = await client.get("/api/matches?compact=true")
            self.assertEqual(response.status_code, 202)
            self.assertEqual(response.headers["retry-after"], "5")
            self.assertNotIn("SECRET", response.text)
            self.assertEqual(len(response.json()), 1)
            self.assertFalse(response.json()[0]["prediction"]["has_prediction"])
            manifest.assert_not_awaited()


class CatalogueRefreshTests(IsolatedAsyncioTestCase):
    async def test_full_catalogue_reuses_only_a_current_complete_snapshot(self):
        cache = dict(matches=[{"id":"known"}], timestamp=server.time.monotonic()-40)
        with patch.object(server, "_prediction_cache", cache), patch.object(server, "PREDICTION_CACHE_TTL", 90), \
             patch.object(server, "_ensure_prediction_snapshot_task") as queue, \
             patch.object(server, "_get_prediction_snapshot", AsyncMock(return_value={"matches":[]})) as load:
            snapshot, mode = await server._catalogue_snapshot(False)
            self.assertEqual(snapshot["matches"], cache["matches"])
            self.assertEqual(mode, "refreshing")
            queue.assert_called_once()
            load.assert_not_awaited()
            cache["timestamp"] -= 70
            snapshot, mode = await server._catalogue_snapshot(False)
            self.assertFalse(snapshot["matches"])
            load.assert_awaited_once()


    async def test_late_football_read_survives_timeout_and_triggers_recalculation(self):
        flag, release = asyncio.Event(), asyncio.Event()
        async def slow_read(db, fixtures):
            await release.wait()
            return {"a|b":{"real_data_used":True}}
        match = dict(sport_key="soccer_epl", home_team="A", away_team="B", commence_time="2099-01-01T10:00Z")
        with patch.object(server, "_football_history_reads", server.PublicReads()), \
             patch.object(server, "_late_history", flag), \
             patch.object(server, "get_real_stats_map", AsyncMock(side_effect=slow_read)) as read:
            self.assertEqual(await server._football_history_or_empty([match], timeout=0.01), {})
            self.assertFalse(flag.is_set())
            release.set()
            await asyncio.wait_for(flag.wait(), timeout=1)
            rows = await server._football_history_or_empty([dict(match, bookmakers=[{}])])
            self.assertTrue(rows["a|b"]["real_data_used"])
            read.assert_awaited_once()
            await server._football_history_or_empty([dict(match, sport_key="soccer_other")])
            self.assertEqual(read.await_count, 2)

    async def test_discovery_rechecks_entitlements_and_only_shares_public_results(self):
        matches = [dict(id=str(i), commence_time="2099-01-01T12:00Z", home_logo="badge") for i in range(4)]
        forecasts = [dict(match_id=m["id"], pick="PRIVATE", market="totals") for m in matches]
        snapshot = dict(matches=matches, predictions=forecasts)
        manifest = dict(_id="day", entries=[dict(match_id=p["match_id"], match={}, prediction=dict(p, pick="Free"))
                                            for p in forecasts[:3]])
        def find(query, projection):
            self.assertEqual(len(query["$or"]), 3)
            return SimpleNamespace(to_list=AsyncMock(return_value=[dict(query["$or"][0], result="won")]))
        from unittest.mock import Mock
        history = SimpleNamespace(find=Mock(side_effect=find))
        with patch.object(server, "_catalogue_snapshot", AsyncMock(return_value=(snapshot, "hit"))), \
             patch.object(server, "_has_paid_access", AsyncMock(side_effect=[False, True])) as access, \
             patch.object(server, "_discovery_manifest", AsyncMock(return_value=manifest)), \
             patch.object(server, "_landing_reads", server.PublicReads()), \
             patch.object(server, "enrich_match_badges", AsyncMock()) as badges, \
             patch.object(server, "db", SimpleNamespace(predictions_history=history)):
            for paid in (False, True):
                result = await server.get_free_discovery({"sub":str(paid)})
                self.assertEqual(result["paid"], paid)
                self.assertEqual(result["items"][0]["home_logo"], "badge")
                self.assertEqual(result["items"][0]["result"], "won")
                self.assertTrue(result["preview"][0]["prediction"]["locked"])
                self.assertNotIn("PRIVATE", str(result))
            history.find.assert_called_once()
            badges.assert_not_awaited()
            self.assertEqual(access.await_count, 2)

    def test_free_preview_cache_revalidates_status_between_revisions(self):
        now = server._discovery_now()
        day = server._discovery_day(now)
        games = [dict(id=str(i), commence_time="2099-01-01T12:00Z") for i in range(server.FREE_DAILY_PICK_LIMIT)]
        doc = dict(entries=[dict(match_id=m["id"], match=dict(m)) for m in games])
        snapshot = dict(timestamp=2, matches=games, predictions=[])
        with patch.object(server, "_free_daily_manifest_cache", None):
            server._remember_discovery_manifest(dict(timestamp=1), now, day, doc, {})
            self.assertIs(server._cached_discovery_manifest(snapshot, now, day), doc)
            self.assertIsNone(server._cached_discovery_manifest(snapshot, now, "another-day"))
            snapshot["predictions"] = [dict(match_id="0", is_live=True)]
            self.assertIsNone(server._cached_discovery_manifest(snapshot, now, day))
            snapshot["predictions"] = []
            games[0]["commence_time"] = "2099-01-01T15:00Z"
            self.assertIsNone(server._cached_discovery_manifest(snapshot, now, day))


def test_sporting_outlook_without_pick_never_exposes_a_locked_selection():
    row = dict(match_id="fixture", sport_key="soccer_epl", home_team="A", away_team="B",
               commence_time="2099-01-01T10:00Z", has_prediction=False, pick=None,
               unavailable_reason="no_eligible_selection", selection_check={"compared":12,"blocker":"return"},
               multi_market={"outcomes_1x2":[38.3,25.9,35.8], "analysis":[{"pick":"PRIVATE"}]})
    for paid in (True, False):
        seen = server._discovery_prediction(row, {}, paid)
        assert not seen.get("pick") and not seen["locked"] and not seen["has_prediction"]
        assert seen["outlook"] == [38.3,25.9,35.8] and seen["selection_check"]["compared"] == 12
        if not paid:
            assert "PRIVATE" not in str(seen)
    pro = server._discovery_prediction(dict(row, pick="SECRET", has_prediction=True), {})
    assert pro["locked"] and "outlook" not in pro and "selection_check" not in pro and "SECRET" not in str(pro)
    for change in (dict(locked=True), dict(is_live=True), dict(is_finished=True),
                   dict(commence_time="2019-01-01T10:00Z"), dict(multi_market={"outcomes_1x2":[99,99,99]}),
                   dict(multi_market=dict(row["multi_market"], limited_sample=True))):
        assert not server._sporting_outlook(dict(row, **change))


def test_two_way_outlook_uses_team_identity_and_requires_both_sides():
    model = dict(metric_family="basketball", analysis=[dict(market="h2h", pick_raw=key, push_probability=0,
                 estimated_win_probability=win, probability_source="observed_score_scenarios_pilot")
                 for key,win in [("Beta",61), ("Alpha",39)]])
    pred = dict(sport_key="basketball_nba", home_team="Alpha", away_team="Beta", multi_market=model,
                commence_time="2099-01-01T10:00Z")
    assert server._sporting_outlook(pred) == [39,61]
    model["analysis"].pop()
    assert server._sporting_outlook(pred) is None


class RestartPreviewTests(IsolatedAsyncioTestCase):
    async def test_cold_catalogue_uses_only_upcoming_issued_picks(self):
        def entry(key, **extras):
            match = dict(id=key, sport_key="soccer_test", home_team="A", away_team="B",
                         commence_time="2099-12-01T12:00:00Z", **extras)
            return dict(match_id=key, match=match, prediction=dict(match_id=key, pick="Free",
                        markets=["private"], selection_factors=["private"]))
        doc = {"_id":server._discovery_day(),"entries":[entry("one"),entry("two",is_live=True),
                 entry("three",completed=True)], "archive":[entry("archive")]}
        coll = SimpleNamespace(find_one=AsyncMock(return_value=doc))
        with patch.object(server, "db", SimpleNamespace(free_daily_picks=coll)), \
             patch.object(server, "_prediction_cache", {"matches":[]}), \
             patch.object(server, "_catalogue_snapshot", AsyncMock(side_effect=asyncio.TimeoutError)), \
             patch.object(server, "_issued_reads", server.PublicReads()), \
             patch.object(server, "_landing_reads", server.PublicReads()), \
             patch.object(server, "_discovery_manifest", AsyncMock()) as update:
            for rows in [await server.public_fixtures(server.Response()), await server.get_top_predictions()]:
                self.assertEqual([r["match_id"] for r in rows], ["one"])
                self.assertNotIn("private", str(rows))
                self.assertTrue(rows[0]["free_daily_pick"])
            update.assert_not_awaited()
            coll.find_one.assert_awaited_once()
            doc["entries"][0]["match"]["commence_time"]="2001-01-01T00:00:00Z"
            self.assertIsNone(await server._issued_previews())

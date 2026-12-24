"""Offline rate-limit and partial-response checks. Never call a live provider."""
import asyncio
from datetime import datetime, timedelta, timezone
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import httpx
from mongomock_motor import AsyncMongoMockClient

import odds_service as odds
import secondary_budget as budget
import stats_service as stats


class BudgetTests(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMongoMockClient().test
        self.now = datetime.now(timezone.utc)
        self.enterContext(patch.object(odds, "ODDS_API_IO_KEY", "local-test"))

    async def test_parallel_rolling_limits_and_restart(self):
        with patch.object(budget, "time") as clock:
            clock.time.return_value = 86399
            results = await asyncio.gather(*(budget.reserve(self.db, "catalogue") for _ in range(65)),
                                           return_exceptions=True)
            self.assertEqual(results.count(None), 60)
            clock.time.return_value += 2
            with self.assertRaises(budget.Deferred):
                await budget.reserve(self.db, "catalogue")
            await budget.reserve(self.db, "results")
            await budget.reserve(self.db, "repair")
            clock.time.return_value += 3600
            await budget.reserve(self.db, "catalogue")
            doc = await self.db.scores_cache.find_one({"_id": budget.KEY})
            self.assertEqual(len(doc["calls"]), 63)
            clock.time.return_value += 86401
            await budget.reserve(self.db, "results")
            doc = await self.db.scores_cache.find_one({"_id": budget.KEY})
            self.assertEqual(len(doc["calls"]), 1)

    async def test_daily_bound_and_closed_on_storage_failure(self):
        self.assertFalse(budget.available([[0, "catalogue"]] * 324, "catalogue", 6000))
        self.assertFalse(budget.available([[0, "results"]] * 480, "repair", 6000))
        client = AsyncMock()
        with self.assertRaises(budget.Deferred):
            await budget.get(None, client, "test", purpose="catalogue", params={})
        client.get.assert_not_awaited()

    async def test_shared_rate_limit_and_countdown(self):
        client = AsyncMock()
        client.get.return_value = httpx.Response(429, json={"error":"It resets in 42 minutes and 3 seconds."})
        self.assertEqual(budget.retry_delay(client.get.return_value, 0), 2525)
        self.assertEqual(budget.retry_delay(httpx.Response(429, headers={"Retry-After":"120"}), 0), 120)
        await budget.get(self.db, client, "test", params={}, purpose="results")
        with self.assertRaises(budget.Deferred):
            await budget.get(self.db, client, "test", params={}, purpose="catalogue")
        self.assertEqual(client.get.await_count, 1)
        with patch.object(odds, "_reserve_result_request", AsyncMock()) as reserve:
            await odds.fetch_odds_api_io_scores_map(self.db)
            reserve.assert_not_called()

    async def test_calendar_and_scores_share_one_fetch(self):
        get = AsyncMock(return_value=httpx.Response(200, json=[{"id": 1, "home":"Alpha", "away":"Beta"}]))
        with patch.object(httpx.AsyncClient, "get", get):
            first = await odds._fetch_odds_api_io_all_events_unfiltered("cup", "football", db=self.db)
            second = await odds._fetch_odds_api_io_all_events_unfiltered("cup", "football", db=self.db, purpose="results")
        self.assertEqual(first, second)
        self.assertEqual(get.await_count, 1)

    async def test_multi_does_not_cross_match_or_invent_missing_prices(self):
        events = [dict(id=i, home="Alpha", away="Beta", date=(self.now+timedelta(hours=1)).isoformat(),
                       status="pending", league={"name": "KHL", "slug":"russia-khl"}) for i in range(1,11)]
        books = {"Test": [{"name": "ML", "odds": [{"home": "1.5", "away": "2.5"}]}]}
        rows = [dict(events[5], bookmakers=books), dict(events[3], home="Other", bookmakers=books),
                dict(events[2], date=self.now.isoformat(), bookmakers=books),
                dict(events[1], status="live", bookmakers=books), dict(events[0], bookmakers=books),
                dict(events[0], bookmakers=books)]
        async def fixtures(slug, sport, *, db):
            return events if slug == "russia-khl" else []
        with patch.object(odds, "_fetch_odds_api_io_all_events_unfiltered", fixtures), \
             patch.object(odds, "_discover_oaio_leagues", AsyncMock(return_value=[])), \
             patch.object(odds, "_oaio_selected_bookmakers", AsyncMock(return_value="Test")), \
             patch.object(httpx.AsyncClient, "get", AsyncMock(return_value=httpx.Response(200,json=rows))) as get:
            matches = await odds._fetch_odds_api_io_matches(self.db)
        self.assertEqual(get.await_count, 1)
        self.assertTrue(get.await_args.args[0].endswith("/odds/multi"))
        self.assertEqual(len(matches), 10)
        self.assertEqual([m["id"] for m in matches if m["bookmakers"]], ["oaio-6"])

    async def test_backup_covers_only_missing_or_delayed_live_games(self):
        match = {"id":"a", "sport_key":"soccer_epl","commence_time":self.now.isoformat()}
        fresh = dict(match, scores=[{"score":0}], _score_fetched_at=self.now.isoformat())
        check = stats.needs_football_backup
        self.assertTrue(check([match], [], self.now))
        self.assertFalse(check([match], [fresh], self.now))
        self.assertTrue(check([match], [fresh], self.now+timedelta(minutes=6)))
        self.assertFalse(check([match], [dict(fresh, completed=True)], self.now+timedelta(minutes=6)))
        self.assertFalse(check([match], [], self.now-timedelta(minutes=1)))
        self.assertFalse(check([dict(match, sport_key="basketball_nba")], [], self.now))

    async def test_quiet_live_probes_do_not_forge_freshness_or_skip_active_leagues(self):
        await self.db.odds_cache.insert_one({"_id":"all_matches","data":[
            {"id":"1","sport_key":"soccer_epl","commence_time":(self.now+timedelta(days=1)).isoformat()},
            {"id":"oaio-99","sport_key":"soccer_minor_leagues","commence_time":self.now.isoformat()}]})
        get = AsyncMock(return_value=httpx.Response(200,json=[]))
        with patch.object(odds, "ODDS_API_KEY", "test"), patch.object(odds, "_budgeted_primary_get", get):
            await odds.fetch_live_scores(self.db)
            self.assertNotIn("daysFrom", get.await_args.kwargs["params"])
            before = await self.db.scores_cache.find_one({"_id":"live_scores"})
            await odds.fetch_live_scores(self.db)
            self.assertEqual(get.await_count, 1)
            self.assertEqual(before, await self.db.scores_cache.find_one({"_id":"live_scores"}))
            await self.db.odds_cache.update_one({}, {"$push":{"data":{
                "id":"a","sport_key":"icehockey_nhl","commence_time":self.now.isoformat()}}})
            await odds.fetch_live_scores(self.db)
            self.assertEqual(get.await_count, 2)
            self.assertIn("icehockey_nhl",get.await_args.args[2])
            self.assertEqual(get.await_args.kwargs["params"]["daysFrom"],1)
            await odds.fetch_live_scores(self.db)
            self.assertNotIn("daysFrom", get.await_args.kwargs["params"])
            await self.db.scores_cache.update_one({"_id":"live_scores"}, {"$set":{
                "history_at.icehockey_nhl":(self.now-timedelta(minutes=7)).isoformat()}})
            await odds.fetch_live_scores(self.db)
            self.assertEqual(get.await_args.kwargs["params"]["daysFrom"],1)

    async def test_football_pacing_preserves_slots(self):
        now = self.now.replace(hour=0,minute=0)
        self.assertEqual(stats.football_allowance(80,now,"/teams",{}),7)
        self.assertEqual(stats.football_allowance(80,now,"/injuries",{}),12)
        self.assertEqual(stats.football_allowance(80,now.replace(hour=23),"/teams",{}),75)
        self.assertEqual(stats.football_allowance(80,now.replace(hour=23),"/fixtures",{"date":"test"}),80)

    async def test_queued_requests_honor_cooldown_and_atomic_limit(self):
        provider = "apisports:football"
        self.enterContext(patch.object(stats, "API_SPORTS_KEY", "test"))
        self.enterContext(patch.object(stats, "_enrichment_locks", {}))
        self.enterContext(patch.object(stats, "_enrichment_next", {}))
        self.enterContext(patch.dict(stats._ENRICHMENT_SOURCES, {provider: ("https://mock.invalid", 80, 0)}))
        get = AsyncMock(return_value=httpx.Response(200,json={"errors":{"requests":"You reached the request limit for the day"}}))
        with patch.object(httpx.AsyncClient, "get", get):
            await asyncio.gather(*(stats.enrichment_request(self.db,provider,"/teams") for _ in range(4)))
            self.assertEqual(get.await_count,1)
            await self.db.enrichment_state.delete_many({})
            await self.db.stats_cache.update_one({}, {"$set":{"calls":75,"live_calls":24}})
            await stats.enrichment_request(self.db,provider,"/fixtures",{"live":"all"})
            self.assertEqual(get.await_count,1)
            self.assertEqual((await self.db.stats_cache.find_one({}))["calls"],75)

    async def test_unavailable_league_keeps_recent_calendar_only(self):
        import time
        event = dict(id=19, home="Alpha", away="Beta", date=(self.now+timedelta(hours=1)).isoformat(),
                     status="pending", league={"name": "KHL", "slug":"russia-khl"})
        await self.db.scores_cache.insert_one({"_id":"oaio:events:ice-hockey:russia-khl",
                                               "events":[event], "at":time.time()-7200})
        with patch.object(odds, "_fetch_odds_api_io_all_events_unfiltered", AsyncMock(return_value=None)) as fetch, \
             patch.object(odds, "_discover_oaio_leagues", AsyncMock(return_value=[])), \
             patch.object(odds, "_oaio_selected_bookmakers", AsyncMock(return_value="Test")), \
             patch.object(odds, "_secondary_prices", AsyncMock()) as prices:
            fixture, = await odds._fetch_odds_api_io_matches(self.db)
            self.assertTrue(fixture["schedule_only"])
            self.assertIn("schedule_cached_at", fixture)
            self.assertEqual(fixture["bookmakers"], [])
            fetch.return_value = []
            self.assertEqual(await odds._fetch_odds_api_io_matches(self.db), [])
            fetch.return_value = None
            await self.db.scores_cache.update_one({}, {"$set":{"at":time.time()-21601}})
            self.assertEqual(await odds._fetch_odds_api_io_matches(self.db), [])
            prices.assert_not_awaited()

    async def test_health_projection_preserves_status_without_prices(self):
        cache = {"_id":"all_matches","data":[{"sport_key":"soccer_epl",
                 "commence_time":(self.now+timedelta(days=1, hours=2)).isoformat(),
                 "bookmakers":[{"key":"test"}]}],"updated_at":self.now.isoformat(),
                 "refresh_meta":{"fresh_network_count":1}, "provider_status":{"remaining":50}}
        await self.db.odds_cache.insert_one(cache)
        status = await odds.get_odds_cache_status(self.db)
        expected = odds.summarize_odds_cache(cache)
        for key in expected.keys() - {"age_seconds"}:
            self.assertEqual(status[key], expected[key])

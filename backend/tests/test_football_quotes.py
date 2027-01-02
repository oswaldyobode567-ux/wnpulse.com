"""Pre-match recovery never substitutes fictitious selections for absent quotes."""
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

from mongomock_motor import AsyncMongoMockClient

import football_quotes as quotes
import odds_service as odds
import prediction_engine


class FootballQuotesTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMongoMockClient().test
        self.now = datetime.now(timezone.utc)
        self.start = (self.now + timedelta(hours=2)).isoformat()
        self.match = {"id": "oaio-1234", "sport_key": "soccer_saudi_arabia_super_cup",
                      "sport_title": "Saudi Arabia - Super Cup", "commence_time": self.start,
                      "home_team": "Al Ahli Saudi FC", "away_team": "Al Nassr Club",
                      "schedule_only": True, "bookmakers": []}
        self.fixture = {"fixture": {"id": 77, "date": self.start, "status": {"short": "NS"}},
                        "league": {"country": "Saudi-Arabia"},
                        "teams": {"home": {"name": "Al-Ahli Jeddah"}, "away": {"name": "Al-Nassr FC"}}}
        self.quotes = {"fixture": self.fixture["fixture"], "update": self.now.isoformat(),
                       "bookmakers": [{"name": "Example", "bets": [{"name": "Match Winner", "values": [
                           {"value": "Home", "odd": "2.3"}, {"value": "Draw", "odd": "3.2"},
                           {"value": "Away", "odd": "3.1"}]}]}]}
        self.enterContext(patch.object(odds, "ODDS_API_IO_KEY", ""))
        self.enterContext(patch.object(quotes.stats, "API_SPORTS_KEY", "test"))
        await self.db.odds_cache.insert_one({"_id": "all_matches", "updated_at": "rev1",
                                             "data": [{"id": "other"}, self.match]})

    async def test_recovers_exact_fixture_and_preserves_identity_and_other_matches(self):
        with patch.object(quotes.stats, "_as_request", AsyncMock(side_effect=[[self.fixture], [self.quotes]])) as req:
            recovered, = await quotes.recover_football_quotes(self.db)
            self.assertEqual(req.await_args.args[-1], {"fixture": 77})
            self.assertEqual(await quotes.recover_football_quotes(self.db), [])
            self.assertEqual(req.await_count, 2)
        self.assertNotIn("schedule_only", recovered)
        self.assertEqual(recovered["id"], self.match["id"])
        self.assertEqual((await self.db.odds_cache.find_one({}))["data"], [{"id": "other"}, recovered])
        self.assertTrue(prediction_engine.analyze_match(recovered)["pick"])

    async def test_no_guessing_fixture_or_prices(self):
        for change in ({"teams": {"home": {"name": "Al Ahli U21"}, "away": {"name": "Al Nassr"}}},
                       {"fixture": {**self.fixture["fixture"], "date": self.now.isoformat()}},
                       {"league": {"country": "Egypt"}}):
            self.assertIsNone(quotes._fixture_id(self.match, [{**self.fixture, **change}]))
        for change in ({"fixture": {"id": 88}}, {"update": (self.now - timedelta(days=1)).isoformat()}):
            self.assertEqual(quotes._sports_quotes(self.match, 77, [{**self.quotes, **change}], self.now), [])
        with patch.object(quotes.stats, "_as_request", AsyncMock(return_value=None)):
            self.assertEqual(await quotes.recover_football_quotes(self.db), [])
            self.assertEqual((await self.db.odds_cache.find_one({}))["updated_at"], "rev1")

    async def test_skip_started_games_and_lost_cache_race(self):
        async def change_revision(*args):
            await self.db.odds_cache.update_one({}, {"$set": {"updated_at": "rev2"}})
            return [{"key": "example", "markets": []}]
        with patch.object(quotes, "_fallback", change_revision):
            self.assertEqual(await quotes.recover_football_quotes(self.db), [])
        await self.db.odds_cache.update_one({}, {"$set": {"data.1.commence_time": self.now.isoformat()}})
        with patch.object(quotes, "_fallback", AsyncMock()) as fetch:
            self.assertEqual(await quotes.recover_football_quotes(self.db), [])
            fetch.assert_not_called()

    async def test_retry_uses_the_same_event_only(self):
        raw = {"id": 1234, "home": self.match["home_team"], "away": self.match["away_team"],
               "date": self.start, "bookmakers": {"Example": [{"name": "ML", "odds": [
                   {"home": "2.3", "away": "3.1", "draw": "3.2"}]}]}}
        candidates = [(self.now, 1, self.match)]
        with patch.object(odds, "ODDS_API_IO_KEY", "test"), \
             patch.object(odds, "_oaio_selected_bookmakers", AsyncMock(return_value="Example")), \
             patch.object(odds.secondary, "get", AsyncMock(return_value=quotes.httpx.Response(200, json=raw))) as get:
            self.assertTrue((await quotes._retry_batch(self.db, candidates))["oaio-1234"])
            raw["id"] = 4321
            get.return_value = quotes.httpx.Response(200, json=raw)
            self.assertFalse(await quotes._retry_batch(self.db, candidates))

    async def test_next_day_retry_stays_batched_and_preserves_catalogue_revision(self):
        day = (self.now + timedelta(hours=25)).isoformat()
        await self.db.odds_cache.update_one({}, {"$set":{"data.1.commence_time":day}})
        with patch.object(quotes, "_retry_batch", AsyncMock(return_value={self.match["id"]: [{"key":"A"}]})) as batch, \
             patch.object(quotes, "_fallback", AsyncMock()) as single:
            recovered = await quotes.recover_football_quotes(self.db)
        self.assertEqual(len(recovered), 1)
        batch.assert_awaited_once()
        single.assert_not_called()
        saved = await self.db.odds_cache.find_one({})
        self.assertEqual(saved["updated_at"], "rev1")
        self.assertIn("montante_quotes_updated_at", saved)


def test_recovery_keeps_complete_totals_and_rejects_mismatches():
    now = datetime.now(timezone.utc)
    start = (now + timedelta(hours=4)).isoformat()
    bets = [dict(name="Goals Over/Under", values=[dict(value=name, odd=price) for name,price in [
        ("Over 1.5",1.3), ("Under 1.5",3.1), ("Under 2.5",1.7), ("Over 3.5",2.5),
        ("Under 3.5",1.5), ("Over 4.5",5), ("Over 4.5",4), ("Under 4.5",1.2)]])]
    event = dict(fixture=dict(id=14,date=start), update=now.isoformat(), bookmakers=[dict(name="A",bets=bets)])
    book, = quotes._sports_quotes(dict(commence_time=start), 14, [event], now)
    assert [o["point"] for o in book["markets"][0]["outcomes"]] == [1.5,1.5,3.5,3.5]
    assert book["markets"][0]["last_update"] == now.isoformat()


class SupplementRecovery(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMongoMockClient().test
        now = datetime.now(timezone.utc)
        self.match = dict(id="a"*32, sport_key="soccer_efl_champ", home_team="A", away_team="B",
                          commence_time=(now+timedelta(hours=3)).isoformat(), bookmakers=[])
        self.pred = dict(self.match, match_id=self.match["id"], unavailable_reason="no_eligible_selection")
        await self.db.odds_cache.insert_one({"_id":"all_matches","data":[self.match],"updated_at":"original"})
        self.enterContext(patch.object(odds, "ODDS_API_KEY", "test"))
        self.get = self.enterContext(patch.object(odds, "_budgeted_primary_get", AsyncMock()))
        self.books = [dict(key=str(i),last_update=now.isoformat(),markets=[dict(key="double_chance",
            outcomes=[dict(name=code,price=1.5) for code in ("1X","X2","12")])]) for i in range(3)]

    def reply(self, **changes):
        return quotes.httpx.Response(200, request=quotes.httpx.Request("GET","https://invalid.test"),
            json={**self.match, "bookmakers":self.books, **changes})

    async def test_one_extra_fixture_then_cache_reuse(self):
        self.get.return_value = self.reply()
        self.assertEqual(await quotes.recover_selection_markets(self.db,[self.pred]),1)
        self.assertEqual(self.get.await_count,2)
        self.assertEqual(self.get.await_args.kwargs["params"]["markets"],"double_chance")
        self.assertEqual(self.get.await_args.kwargs["category"],"odds")
        self.assertEqual(await quotes.recover_selection_markets(self.db,[self.pred]),0)
        self.assertEqual(self.get.await_count,2)
        cached = await self.db.odds_cache.find_one({})
        self.assertEqual(cached["updated_at"],"original")
        self.assertEqual(len(cached["data"][0]["bookmakers"]),3)

    async def test_no_attempt_for_frozen_or_unmodelled_and_no_mismatched_event(self):
        for changes in (dict(is_primary_official=True),dict(pick="A"),dict(is_live=True),
                        dict(unavailable_reason="insufficient_history")):
            self.assertEqual(await quotes.recover_selection_markets(self.db,[dict(self.pred,**changes)]),0)
        self.get.assert_not_awaited()
        self.get.side_effect = [self.reply(),self.reply(away_team="C")]
        self.assertEqual(await quotes.recover_selection_markets(self.db,[self.pred]),0)
        self.assertEqual((await self.db.odds_cache.find_one({}))["data"],[self.match])

    async def test_too_few_suppliers_avoids_purchase(self):
        self.get.return_value = self.reply(bookmakers=self.books[:2])
        self.assertEqual(await quotes.recover_selection_markets(self.db,[self.pred]),0)
        self.get.assert_awaited_once()

    async def test_unpriced_published_forecast_keeps_supplement_recovery(self):
        self.get.return_value = self.reply()
        row = dict(self.pred, is_primary_official=True, pick="A ou nul", published_forecast={"side":"1X"},
                   pick_odds=None, unavailable_reason=None)
        self.assertEqual(await quotes.recover_selection_markets(self.db,[row]),1)
        self.assertEqual(row["pick"], "A ou nul")
        self.assertEqual(await quotes.recover_selection_markets(self.db,[row]),0)
        self.assertEqual(self.get.await_count,2)

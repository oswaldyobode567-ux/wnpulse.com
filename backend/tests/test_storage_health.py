import unittest
from unittest.mock import patch
from types import SimpleNamespace
from datetime import datetime, timezone, timedelta
from mongomock_motor import AsyncMongoMockClient

from quote_cache import expire_supplemental_quotes


class QuoteRetention(unittest.IsolatedAsyncioTestCase):
    async def test_only_expired_supplemental_quotes(self):
        db = AsyncMongoMockClient().test
        now = datetime.now(timezone.utc)
        old = (now - timedelta(days=5)).isoformat()
        recent = (now - timedelta(hours=5)).isoformat()
        key = lambda n: "extra_odds:" + format(n, "032x")
        rows = [{"_id": key(i), "fetched_at": old, "retry_at": old} for i in range(103)]
        rows.extend([{"_id": key(103), "retry_at": old}, {"_id": key(104), "fetched_at": old}])
        keep = [{"_id": "all_scores", "fetched_at": old}, {"_id": "extra_odds_cursor", "retry_at": old},
                {"_id": key(105), "fetched_at": recent, "retry_at": old},
                {"_id": key(106), "fetched_at": old, "retry_at": recent},
                {"_id": key(107), "fetched_at": "bad"}, {"_id": key(108)},
                {"_id": key(109), "fetched_at": old, "retry_at": "0"}]
        await db.scores_cache.insert_many(rows + keep)
        await db.predictions_history.insert_one(rows[0].copy())
        testdb = SimpleNamespace(scores_cache=db.scores_cache)
        write = testdb.scores_cache.delete_many
        async def refreshed_before_delete(query):
            await db.scores_cache.update_one({"_id": key(1)}, {"$set": {"fetched_at": recent}})
            return await write(query)
        with patch.object(testdb.scores_cache, "delete_many", refreshed_before_delete):
            self.assertEqual(await expire_supplemental_quotes(testdb, now), 104)
        self.assertEqual(await expire_supplemental_quotes(db, now), 0)
        self.assertEqual(await db.scores_cache.count_documents({}), len(keep)+1)
        self.assertEqual(await db.predictions_history.count_documents({}), 1)


class ArchiveStorage(unittest.IsolatedAsyncioTestCase):
    async def test_cold_snapshots_roundtrip_and_grading(self):
        import server
        from archive_storage import compact_archives, read_snapshot
        from bson import BSON
        db = AsyncMongoMockClient().test
        now = datetime.now(timezone.utc)
        start = now - timedelta(days=3)
        choice = dict(quote_status="fresh", best_bookmaker="Test", num_books=2, estimated_win_probability=60,
                      market="totals", pick="Over 2.5", pick_point=2.5, pick_odds=1.65)
        snapshot = dict(captured_at=(start-timedelta(hours=2)).isoformat(), commence_time=start.isoformat(),
                        recommendations=[choice], markets=[choice]*25, multi_market={"choices": [choice]})
        coll = db.official_prediction_registry
        raw = BSON.encode(snapshot)
        for key, value in [("old", snapshot), ("active", dict(snapshot, commence_time=(now+timedelta(days=1)).isoformat())),
                           ("bad", dict(snapshot, captured_at="invalid"))]:
            await coll.insert_one({"_id": key, "prediction": {"pick": "Alpha"}, "market_analysis_snapshot": value})
        original = await coll.find_one({"_id": "old"})
        self.assertEqual(await compact_archives(db, now), 1)
        self.assertEqual(await compact_archives(db, now), 0)
        doc = await coll.find_one({"_id": "old"})
        self.assertEqual(doc["prediction"], original["prediction"])
        stored = doc["market_analysis_snapshot"]
        self.assertLess(len(BSON.encode(stored)), len(raw))
        self.assertEqual(BSON.encode(read_snapshot(stored)), raw)
        row = dict(commence_time=start.isoformat(), reconciled_at=now.isoformat(), result="lost",
                   home_team="Alpha", away_team="Beta", sport_key="soccer_france", final_score="2-1")
        restored = server._restore_market_analysis({}, stored, now)
        self.assertEqual(restored["markets"], snapshot["markets"])
        projected = {k: stored[k] for k in ("bson_zlib_v1", "captured_at")}
        before = server._ranked_match_outcome(row, snapshot)
        self.assertEqual(before["won"], 1)
        self.assertEqual(server._ranked_match_outcome(row, projected), before)
        self.assertEqual(row["result"], "lost")
        with self.assertRaises(ValueError):
            read_snapshot(dict(stored, captured_at="changed"))
        self.assertEqual(await coll.count_documents({}), 3)

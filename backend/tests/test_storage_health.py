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

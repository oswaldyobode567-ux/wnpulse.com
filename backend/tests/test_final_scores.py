import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from mongomock_motor import AsyncMongoMockClient
from httpx import ASGITransport, AsyncClient

import final_scores
import server
from request_capacity import PublicReads


class FinalScores(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMongoMockClient().test
        self.enterContext(patch.object(server, "db", self.db))
        self.enterContext(patch.object(final_scores, "_recent", PublicReads()))
        self.enterContext(patch.object(final_scores, "_archives", PublicReads()))
        self.client = await self.enterAsyncContext(AsyncClient(
            transport=ASGITransport(app=server.app), base_url="http://localhost"))
        self.row = dict(event_id="a", sport_key="soccer_saudi_arabia_pro_league",
            sport_title="Saudi Pro League", home_team="Al-Ettifaq", away_team="Al-Fayha",
            completed=True, pick="private", result="lost",
            commence_time=(datetime.now(timezone.utc)-timedelta(hours=4)).isoformat(),
            scores=[{"name":"Al-Fayha","score":"1"},{"name":"Al-Ettifaq","score":"2"}])

    async def search(self, q="Al Ettifaq", sport="all"):
        response=await self.client.get("/api/track-record/scores",params=dict(q=q,sport=sport))
        self.assertEqual(response.status_code,200)
        return response.json()["scores"]

    async def test_aliases_no_predictions_no_duplicate(self):
        await self.db.scores_archive.insert_many([dict(self.row),dict(self.row,event_id="other")])
        for q in ["Al Ettifaq","Al-Ittifaq","Ettifak","Al Fayha","Saudi"]:
            row,=await self.search(q,"football")
            self.assertEqual(row["final_score"],"2-1")
            self.assertNotIn("pick",row)
            self.assertNotIn("result",row)
        self.assertEqual(await self.search("Al"),[])
        self.assertEqual(await self.search("Al Ettifaq","hockey"),[])

    async def test_ignore_unconfirmed_invalid_and_conflicting(self):
        change = [dict(completed=False),dict(scores=[]),
                  dict(commence_time=(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat()),
                  dict(scores=[dict(name="Al-Ettifaq",score=-1),dict(name="Al-Fayha",score=1)])]
        await self.db.scores_archive.insert_many([dict(self.row,event_id=str(i),**extra) for i,extra in enumerate(change)]+[dict(self.row)])
        await self.db.scores_cache.insert_one({"_id":"live_scores","data":[dict(self.row,
            scores=[dict(name="Al-Ettifaq",score="2"),dict(name="Al-Fayha",score=0)])]})
        self.assertEqual(await self.search(),[])

    async def test_finished_live_score_before_archive(self):
        row=dict(self.row)
        row["id"]=row.pop("event_id")
        await self.db.scores_cache.insert_one({"_id":"live_scores","data":[row]})
        self.assertEqual((await self.search())[0]["final_score"],"2-1")
        self.assertEqual(await self.db.predictions_history.count_documents({}),0)

    async def test_recent_scores_survive_live_rotation(self):
        await self.db.scores_cache.insert_one({"_id":"live_scores","data":[]})
        await self.db.scores_cache.insert_one({"_id":"all_scores","data":[self.row]})
        self.assertEqual((await self.search())[0]["final_score"],"2-1")

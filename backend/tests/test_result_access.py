"""Role boundaries for the winning picks, the full journal and followed picks."""
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from httpx import ASGITransport, AsyncClient
from mongomock_motor import AsyncMongoMockClient


class ResultAccess(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import server
        self.api = server
        self.db = AsyncMongoMockClient().results
        self.user = {"id": "member", "is_admin": False}
        self.enterContext(patch.object(server, "db", self.db))
        self.enterContext(patch.object(server, "_get_user_from_payload", AsyncMock(return_value=self.user)))
        self.enterContext(patch.dict(server.app.dependency_overrides, {
            server.get_current_user_payload: lambda: {"sub": "member"}
        }))
        self.client = await self.enterAsyncContext(AsyncClient(
            transport=ASGITransport(app=server.app), base_url="http://localhost"))

    async def test_journal_status_cannot_override_public_view(self):
        data = dict(page=1, per_page=20, total_pages=1, total_results=1,
                    selected_sport="all", selected_label="all", history_scope="full",
                    track_policy="one_verified_winner_per_match_v1",
                    stats={"wins": 1, "losses": 1, "win_rate": 50},
                    results=[{"status": "won", "match_outcome": "lost"}, {"status": "lost"}])
        with patch.object(self.api._match_journal, "read", AsyncMock(return_value=data)) as read:
            public = await self.client.get("/api/track-record?result_mode=match&journal_status=lost")
            self.assertEqual(public.status_code, 200)
            read.assert_awaited_once_with(True)
            self.assertEqual(public.json()["results"], [{"status": "won"}])
            self.assertEqual(public.json()["stats"], {"wins": 1})
            for url in ("/api/admin/track-record", "/api/track-record/analytics"):
                self.assertEqual((await self.client.get(url)).status_code, 403)
            self.user["is_admin"] = True
            response = await self.client.get("/api/admin/track-record?result_mode=match&journal_status=won")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), data)
            self.assertIn("no-store", response.headers["cache-control"])

    async def test_notifications_and_active_following(self):
        for result in ("won", "lost", "void", None):
            row = dict(_id=result or "next", user_id="member", match_id=result or "next", result=result)
            if result:
                await self.db.result_notifications.insert_one(row.copy())
            await self.db.followed_predictions.insert_one(dict(row, state="resolved" if result else "following"))
        with patch.object(self.api, "_get_prediction_snapshot", AsyncMock(return_value={})):
            for admin, expected in ((False, {"won"}), (True, {"won", "lost", "void"})):
                self.user["is_admin"] = admin
                data = await self.api.get_result_notifications({})
                self.assertEqual({row["result"] for row in data["items"]}, expected)
                self.assertEqual(data["unread_count"], len(expected))
                self.assertEqual({row["result"] for row in data["follows"]}, expected | {None})

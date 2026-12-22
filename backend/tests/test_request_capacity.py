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

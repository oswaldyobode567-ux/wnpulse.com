"""Isolate the production Montante lifecycle from providers and MongoDB."""
import ast
import asyncio
import copy
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Dict, Optional
from unittest.mock import AsyncMock, Mock

BACKEND = Path(__file__).parents[1]
sys.path.insert(0, str(BACKEND))
from montante_service import MontanteService


class HTTPException(Exception):
    def __init__(self, status_code, detail):
        self.status_code = status_code
        super().__init__(detail)


class Clock(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls.current


class Store:
    def __init__(self, doc):
        self.doc = doc
        self.replaced = 0

    async def find_one(self, query):
        return copy.deepcopy(self.doc)

    async def find_one_and_replace(self, previous, state, **kwargs):
        await asyncio.sleep(0)  # let concurrent workers read the same snapshot
        if previous != self.doc:
            return None
        self.replaced += 1
        self.doc = copy.deepcopy(state)
        return self.doc

    async def find_one_and_update(self, query, update, **kwargs):
        if all(self.doc.get(k) == v for k, v in query.items()):
            self.doc.update(copy.deepcopy(update["$set"]))
            return self.doc


FUNCTIONS = {"_parse_iso", "_montante_public", "_montante_get", "_montante_save",
             "_montante_reconcile", "_montante_commit_settlement", "_montante_restart_at",
             "_montante_arm_restart", "_montante_new_cycle", "_montante_restart_failed",
             "_montante_sync_current_results"}
source = ast.parse((BACKEND / "server.py").read_text(encoding="utf-8"))
code = compile(ast.Module(body=[node for node in source.body if getattr(node, "name", "") in FUNCTIONS],
                          type_ignores=[]), "montante-lifecycle", "exec")
del source


class RestartTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        Clock.current = datetime(2026, 12, 17, 23, 55, tzinfo=timezone.utc)
        self.due = Clock.current + timedelta(minutes=10)
        self.service = MontanteService()
        doc = self.service.create(days=15, initial_bankroll=12500.5)
        doc.update(_id="active", current_day=4, theoretical_bankroll=31000,
                   current_picks=[{"pick": "A", "match_id": "a", "odds": 1.5}])
        self.store = Store(doc)
        self.old = doc["id"]
        self.archive = AsyncMock()
        self.scheduler = Mock()
        self.prepare = AsyncMock(side_effect=lambda state: state)
        self.ns = dict(globals(), datetime=Clock, ENABLE_INTERNAL_SCHEDULER=True,
                       scheduler=self.scheduler, MONTANTE_DOC_ID="active",
                       montante_selector=self.service, ReturnDocument=SimpleNamespace(AFTER=True),
                       db=SimpleNamespace(montantes=self.store), _montante_archive=self.archive,
                       _montante_result_sync_lock=asyncio.Lock(), _montante_prepare_next_day=self.prepare,
                       _montante_find_resolved_prediction=AsyncMock(return_value={"result": "lost"}))
        exec(code, self.ns)
        self.restart = self.ns["_montante_restart_failed"]

    async def lose(self):
        return await self.ns["_montante_reconcile"](copy.deepcopy(self.store.doc))

    async def test_exact_delay_and_original_settings(self):
        loss = await self.lose()
        self.assertEqual(loss["status"], "FAILED")
        job = self.scheduler.add_job.call_args
        self.assertEqual(job.args, (self.restart, "date"))
        self.assertEqual(job.kwargs["run_date"], self.due)
        self.assertEqual(job.kwargs["args"], [self.old])
        Clock.current = self.due - timedelta(microseconds=1)
        await self.restart(self.old)
        self.assertEqual(self.store.replaced, 0)
        Clock.current = self.due
        await self.restart(self.old)
        new = self.store.doc
        self.assertNotEqual(new["id"], self.old)
        self.assertEqual((new["status"], new["current_day"], new["days"]), ("ACTIVE", 1, 15))
        self.assertEqual((new["initial_bankroll"], new["theoretical_bankroll"]), (12500.5, 12500.5))
        self.assertEqual((new["history"], new["current_picks"]), ([], []))
        self.assertEqual(self.archive.await_args.args[0]["history"][-1]["profit"], -31000)
        self.prepare.assert_awaited_once()

    async def test_restart_after_process_interruption(self):
        await self.lose()
        self.scheduler.reset_mock()
        Clock.current += timedelta(minutes=8)
        await self.ns["_montante_sync_current_results"]()
        self.assertEqual(self.scheduler.add_job.call_args.kwargs["run_date"], self.due)
        Clock.current += timedelta(minutes=15)
        await self.ns["_montante_sync_current_results"]()
        self.assertEqual(self.scheduler.add_job.call_args.kwargs["run_date"], Clock.current)
        await self.restart(self.old)
        self.assertEqual(self.store.replaced, 1)

    async def test_two_workers_and_duplicate_callback(self):
        await self.lose()
        Clock.current = self.due
        await asyncio.gather(self.restart(self.old), self.restart(self.old))
        await self.restart(self.old)
        self.assertEqual(self.store.replaced, 1)
        self.prepare.assert_awaited_once()

    async def test_manual_restart_invalidates_old_callback(self):
        await self.lose()
        self.store.doc = self.service.create(days=10, initial_bankroll=5000)
        Clock.current = self.due
        await self.restart(self.old)
        self.assertEqual(self.store.replaced, 0)
        self.prepare.assert_not_awaited()

    async def test_only_confirmed_losses(self):
        await self.lose()
        Clock.current = self.due
        for status in ("ACTIVE", "COMPLETED", "NONE"):
            self.store.doc["status"] = status
            await self.restart(self.old)
        self.store.doc["status"] = "FAILED"
        self.store.doc["failed_at"] = "invalid"
        await self.restart(self.old)
        self.store.doc.update(failed_at=self.due.isoformat(), history=[{"status": "VOID"}])
        Clock.current += timedelta(hours=1)
        await self.restart(self.old)
        self.assertEqual(self.store.replaced, 0)

    async def test_archive_failure_keeps_loss_and_allows_retry(self):
        await self.lose()
        Clock.current = self.due
        self.archive.side_effect = RuntimeError("archive unavailable")
        with self.assertRaises(RuntimeError):
            await self.restart(self.old)
        self.assertEqual(self.store.doc["status"], "FAILED")
        self.archive.side_effect = None
        await self.restart(self.old)
        self.assertEqual(self.store.replaced, 1)

    async def test_scheduler_disabled(self):
        self.ns["ENABLE_INTERNAL_SCHEDULER"] = False
        await self.lose()
        self.scheduler.add_job.assert_not_called()

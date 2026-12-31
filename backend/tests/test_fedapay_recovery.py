"""Offline payment tests. Install backend requirements and mongomock-motor==0.0.36."""
import ast
import asyncio
import json
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Dict, Optional
from unittest.mock import AsyncMock

from fastapi import HTTPException
from mongomock_motor import AsyncMongoMockClient
from pymongo import ReturnDocument

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
from fedapay_recovery import reconcile


def payment_functions():
    # Use the actual handlers without starting the production database, mail or odds services.
    functions = {"_fedapay_custom_metadata", "_fedapay_reference_from_transaction",
                 "_subscription_expiry_for_payment", "_activate_verified_fedapay_payment",
                 "fedapay_webhook"}
    constants = {"WINPULSE_MONTHLY_PRICE_XOF", "SUBSCRIPTION_PLANS", "WEEKLY_FEDAPAY_PLAN"}
    nodes = []
    for node in ast.parse((BACKEND / "server.py").read_text()).body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in functions:
            node.decorator_list = []
            nodes.append(node)
        if isinstance(node, ast.Assign) and any(getattr(t, "id", None) in constants for t in node.targets):
            nodes.append(node)
    return compile(ast.Module(body=nodes, type_ignores=[]), "payment-handlers", "exec")


HANDLERS = payment_functions()


class RecoveryTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMongoMockClient().test
        self.now = datetime.now(timezone.utc)
        self.row = dict(reference="PE-01234567", fedapay_transaction_id=123, plan_id="pro",
                        user_email="test@example.org", user_id="u", amount_fcfa=10500,
                        payment_environment="live", status="pending", payment_provider="fedapay",
                        payment_status="pending", created_at=(self.now - timedelta(minutes=3)).isoformat())
        await self.db.subscription_requests.insert_one(self.row.copy())
        await self.db.users.insert_one(dict(id="u", subscription="free", email=self.row["user_email"]))
        self.tx = dict(merchant_reference=self.row["reference"], id=123, amount=10500,
                       currency={"iso": "XOF"}, status="approved", approved_at=self.now.isoformat())
        self.mail = AsyncMock()
        self.get_tx = AsyncMock(return_value=self.tx)
        self.scope = dict(globals(), db=self.db, FEDAPAY_ENV="live", FEDAPAY_ENABLED=True,
                          FEDAPAY_WEBHOOK_SECRET="test", Request=object,
                          _fedapay_signature_valid=lambda *args: True,
                          _fedapay_retrieve_transaction=self.get_tx, send_subscription_activated_email=self.mail)
        exec(HANDLERS, self.scope)
        self.activate = self.scope["_activate_verified_fedapay_payment"]

    async def recover(self):
        await reconcile(self.db, "live", self.get_tx, self.activate,
                        self.scope["_fedapay_reference_from_transaction"])

    async def test_missed_webhook_and_late_duplicate(self):
        with self.assertLogs("uvicorn.error", "INFO") as logs:
            await self.recover()
        self.assertIn("account_matches=True", logs.output[0])
        self.assertNotIn(self.row["user_email"], logs.output[0])
        await self.recover()
        self.get_tx.assert_awaited_once_with(123)
        await self.activate(self.tx)
        receipt = await self.db.subscription_requests.find_one({})
        self.assertTrue(receipt["activation_applied"])
        self.assertEqual(receipt["paid_at"], self.tx["approved_at"])
        user = await self.db.users.find_one({})
        self.assertEqual(user["subscription"], "pro")
        self.assertAlmostEqual((datetime.fromisoformat(user["subscription_expires_at"]) - self.now).total_seconds(),
                               30 * 86400, delta=5)
        self.mail.assert_awaited_once()

    async def test_interrupted_activation_reuses_reserved_expiry(self):
        expires = (self.now + timedelta(days=8)).isoformat()
        await self.db.subscription_requests.update_one({}, {"$set": dict(status="processing",
            activation_expires_at=expires, payment_status="approved")})
        await self.db.users.update_one({}, {"$set": dict(subscription="pro", subscription_expires_at=expires)})
        await asyncio.gather(self.activate(self.tx), self.recover())
        self.assertEqual((await self.db.users.find_one({}))["subscription_expires_at"], expires)
        self.mail.assert_awaited_once()

    async def test_ineligible_requests(self):
        for fields in [dict(status="rejected"), dict(payment_status="refunded"), dict(payment_provider="manual_momo"),
                       dict(payment_environment="sandbox"), dict(created_at=(self.now-timedelta(days=8)).isoformat())]:
            await self.db.subscription_requests.update_one({}, {"$set": {**self.row, **fields}})
            await self.recover()
        self.get_tx.assert_not_awaited()

    async def test_invalid_payments_do_not_activate(self):
        for fields in [dict(amount=10500.1), dict(amount=10), dict(id=555), dict(currency={"iso":"EUR"}),
                       dict(merchant_reference="PE-12345678"), dict(custom_metadata={"winpulse_user_id":"other"}),
                       dict(status="pending"), dict(status="declined")]:
            await self.db.subscription_requests.update_one({}, {"$unset": {"recheck_at": ""}})
            self.get_tx.return_value = {**self.tx, **fields}
            await self.recover()
        self.assertEqual((await self.db.users.find_one({}))["subscription"], "free")
        self.mail.assert_not_awaited()

    async def test_outage_and_retry(self):
        self.get_tx.side_effect = [TimeoutError(), self.tx]
        await self.recover()
        await self.recover()
        self.assertEqual(self.get_tx.await_count, 1)
        await self.db.subscription_requests.update_one({}, {"$set":{"recheck_at": self.now.isoformat()}})
        await self.recover()
        self.mail.assert_awaited_once()

    async def test_webhook_before_provider_confirmation(self):
        body = json.dumps(dict(id=1, name="transaction.approved", entity={"id":123})).encode()
        request = SimpleNamespace(headers={}, body=AsyncMock(return_value=body))
        self.get_tx.side_effect = [{**self.tx, "status":"pending"}, self.tx]
        webhook = self.scope["fedapay_webhook"]
        with self.assertRaises(HTTPException) as error:
            await webhook(request)
        self.assertEqual(error.exception.status_code, 503)
        self.assertFalse((await self.db.payment_webhook_events.find_one({}))["processed"])
        await webhook(request)
        self.assertTrue((await webhook(request))["duplicate"])
        self.mail.assert_awaited_once()

    async def test_senegal_hosted_retry_is_read_only_until_verified_and_logs_no_pii(self):
        await self.db.subscription_requests.update_one({}, {"$set":dict(
            country="SN", requested_method="free_sn", payment_status="canceled")})
        self.get_tx.return_value = dict(self.tx, status="canceled", mode="free_sn",
            payment_method_id=1, last_error_code="insufficient_funds_private")
        with self.assertLogs("uvicorn.error", "INFO") as logs:
            await self.recover()
        self.assertIn("mode=free_sn has_method=True issue=insufficient_funds", logs.output[0])
        self.assertNotIn("private", logs.output[0])
        self.mail.assert_not_awaited()
        self.get_tx.return_value = self.tx
        await self.recover()
        self.get_tx.assert_awaited_once()
        await self.db.subscription_requests.update_one({}, {"$unset":{"recheck_at":""}})
        await self.recover()
        self.mail.assert_awaited_once()

    async def test_old_canceled_senegal_links_and_refunds_not_polled(self):
        for state, hours in [("canceled", 25), ("expired", 1), ("refunded", 1)]:
            await self.db.subscription_requests.update_one({}, {"$set":dict(
                country="SN", requested_method="free_sn", payment_status=state,
                created_at=(self.now-timedelta(hours=hours)).isoformat())})
            await self.recover()
        self.get_tx.assert_not_awaited()

    async def test_cancel_reason_backfill_checks_identity_and_only_stores_categories(self):
        from fedapay_recovery import fill_missing_reasons
        await self.db.subscription_requests.update_one({}, {"$set":dict(
            country="SN", requested_method="free_sn", payment_status="canceled")})
        tx = dict(self.tx, status="canceled", mode="free_sn", last_error_code="account_private")
        self.get_tx.side_effect = [dict(tx, id=999), dict(tx, merchant_reference="wrong"), tx]
        for _ in range(4):
            await fill_missing_reasons(self.db, "live", self.get_tx, self.scope["_fedapay_reference_from_transaction"])
        self.assertEqual(self.get_tx.await_count, 3)
        row = await self.db.subscription_requests.find_one({})
        self.assertEqual(row["fedapay_failure"], "wallet")
        self.assertEqual(row["payment_status"], "canceled")
        self.assertNotIn("private", str(row))

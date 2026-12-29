"""Offline tests for the real checkout and admin endpoints, with a temporary Mongo database."""
import __future__
import ast
import asyncio
import os
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Dict
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from mongomock_motor import AsyncMongoMockClient
from pymongo import ReturnDocument


def load_handlers():
    constants = {"WINPULSE_MONTHLY_PRICE_XOF", "SUBSCRIPTION_PLANS", "INTERNATIONAL_PAYMENT_COUNTRIES", "EUROPE_PAYMENT_COUNTRIES",
                 "AFRICA_PAYMENT_COUNTRIES", "PAYMENT_WHATSAPP_NUMBER"}
    functions = {"_regional_plans", "_regional_payment_config", "_canonical_subscription_plans",
                 "_payment_country", "_generate_reference", "subscription_checkout",
                 "pending_wero_payment",
                 "declare_wero_subscription_payment", "_approve_wero_payment", "admin_approve_subscription_request",
                 "admin_reject_subscription_request", "_subscription_expiry_for_payment", "_quality_payment_metrics"}
    nodes = []
    for node in ast.parse((Path(__file__).parents[1] / "server.py").read_text()).body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in functions:
            node.decorator_list = []
            if isinstance(node, ast.AsyncFunctionDef):
                node.args.defaults = [v for v in node.args.defaults if isinstance(v, ast.Constant)]
            nodes.append(node)
        if isinstance(node, ast.Assign) and any(getattr(t, "id", None) in constants for t in node.targets):
            nodes.append(node)
    return compile(ast.Module(body=nodes, type_ignores=[]), "wero", "exec", flags=__future__.annotations.compiler_flag)


HANDLERS = load_handlers()
ENV = {"WERO_PRO_CONFIRMED": "true", "WERO_ALIAS": "+33767971752"}


@patch.dict(os.environ, ENV)
class WeroTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMongoMockClient().test
        self.email = AsyncMock()
        self.api = {**globals(), "db": self.db, "send_subscription_activated_email": self.email,
                    "_require_admin": AsyncMock(), "journey_key": lambda token: None,
                    "_quality_time": lambda s: datetime.fromisoformat(s) if s else None,
                    "_quality_number": lambda n: n, "FEDAPAY_ENABLED": True, "FEDAPAY_ENV": "sandbox"}
        exec(HANDLERS, self.api)
        self.user = {"sub": "u"}
        self.admin = {"sub": "admin"}
        await self.db.users.insert_one(dict(id="u", email="test@example.org", subscription="free"))

    async def legacy_request(self, tier="pro"):
        # Historical transfers remain reviewable after the checkout is retired.
        plan = next(p for p in self.api["_regional_plans"]("FR") if p["id"] == tier)
        ref = self.api["_generate_reference"]()
        await self.db.subscription_requests.insert_one({
            "reference":ref, "user_id":"u", "user_email":"test@example.org", "country":"FR",
            "plan_id":tier, "plan_name":plan["name"], "currency":"EUR", "amount_minor":plan["amount_minor"],
            "duration_days":plan["duration_days"], "duration_months":plan["duration_months"],
            "payment_provider":"manual_wero", "payment_status":"awaiting_transfer", "status":"pending",
            "created_at":datetime.now(timezone.utc).isoformat(),
        })
        return {"plan":plan,"reference":ref}

    @patch.dict(os.environ, {"STRIPE_ENABLED":"false"})
    async def test_disabled_stripe_never_reopens_wero(self):
        config = self.api["_regional_payment_config"]
        self.assertEqual(config("BJ")["provider"], "fedapay")
        for country in ("FR","DE","BE","US"):
            self.assertIsNone(config(country)["provider"])
            self.assertFalse(config(country)["enabled"])
            with self.assertRaises(HTTPException) as err:
                await self.api["subscription_checkout"](SimpleNamespace(country=country,
                    tier="pro", journey_token=None, expected_provider="manual_wero"), self.user)
            self.assertEqual(err.exception.status_code, 503)
        self.assertEqual(await self.db.subscription_requests.count_documents({}), 0)

    async def test_prices_and_calendar_periods(self):
        for tier, amount, end in [("pro", 2500, "2035-09-30"), ("pro-6m", 8900, "2036-02-29"),
                                  ("pro-12m", 14900, "2036-08-31")]:
            await self.db.users.update_one({}, {"$set": {"subscription_expires_at": "2035-08-31T12:00:00+00:00"}})
            data = await self.legacy_request(tier)
            self.assertEqual(data["plan"]["amount_minor"], amount)
            ref = data["reference"]
            await self.api["declare_wero_subscription_payment"](SimpleNamespace(reference=ref), self.user)
            await self.api["admin_approve_subscription_request"](ref, self.admin)
            user = await self.db.users.find_one({})
            self.assertEqual(user["subscription"], "pro")
            self.assertEqual(user["subscription_expires_at"], end + "T12:00:00+00:00")
        metrics = self.api["_quality_payment_metrics"](await self.db.subscription_requests.find().to_list(10),
                                                       datetime.now(timezone.utc), 30)
        self.assertEqual((metrics["confirmed_amount_eur"], metrics["confirmed_amount_xof"]), (263, 0))

    async def test_declaration_requires_owner_and_grants_no_access(self):
        data = await self.legacy_request("pro-12m")
        ref = data["reference"]
        declare = self.api["declare_wero_subscription_payment"]
        approve = self.api["admin_approve_subscription_request"]
        body = SimpleNamespace(reference=ref)
        self.assertIsNone(await self.api["pending_wero_payment"]("FR", {"sub": "other"}))
        with self.assertRaises(HTTPException):
            await declare(body, {"sub": "other"})
        with self.assertRaises(HTTPException):
            await approve(ref, self.admin)
        await declare(body, self.user)
        await declare(body, self.user)
        self.assertIsNone(await self.api["pending_wero_payment"]("FR", self.user))
        self.assertEqual((await self.db.users.find_one({}))["subscription"], "free")
        await asyncio.gather(approve(ref, self.admin), approve(ref, self.admin))
        self.email.assert_awaited_once()
        self.assertIsNone(await self.api["pending_wero_payment"]("FR", self.user))
        with self.assertRaises(HTTPException):
            await self.api["admin_reject_subscription_request"](ref, self.admin)
        self.assertEqual((await self.db.subscription_requests.find_one({}))["verified_by"], "admin")

    async def test_direct_whatsapp_proof_needs_admin_receipt_confirmation(self):
        ref = (await self.legacy_request("pro-6m"))["reference"]
        approve = self.api["admin_approve_subscription_request"]
        with self.assertRaises(HTTPException):
            await approve(ref, self.admin)
        await approve(ref, self.admin, bank_receipt_confirmed=True)
        self.api["_require_admin"].assert_awaited_with(self.admin)
        self.assertEqual((await self.db.users.find_one({}))["subscription"], "pro")

    async def test_tampering_and_rejection_are_blocked(self):
        ref = (await self.legacy_request())["reference"]
        await self.api["declare_wero_subscription_payment"](SimpleNamespace(reference=ref), self.user)
        await self.db.subscription_requests.update_one({}, {"$set": {"amount_minor": 1}})
        with self.assertRaises(HTTPException):
            await self.api["admin_approve_subscription_request"](ref, self.admin)
        await self.db.subscription_requests.update_one({}, {"$set": {"amount_minor": 2500}})
        await self.api["admin_reject_subscription_request"](ref, self.admin)
        with self.assertRaises(HTTPException):
            await self.api["admin_approve_subscription_request"](ref, self.admin)
        self.assertEqual((await self.db.users.find_one({}))["subscription"], "free")

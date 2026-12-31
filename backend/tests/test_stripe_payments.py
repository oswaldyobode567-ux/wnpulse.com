"""Offline payment tests. All accounts, webhook secrets and Stripe responses are fictitious."""
import asyncio
import hashlib
import hmac
import json
import os
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import stripe
from fastapi import HTTPException
from mongomock_motor import AsyncMongoMockClient

import stripe_payments as payments
from test_wero import HANDLERS, ENV
from test_wero import datetime, timezone, timedelta, uuid, ReturnDocument

TEST = {**ENV, "STRIPE_ENABLED": "true", "STRIPE_SECRET_KEY": "rk_test_fixture",
        "STRIPE_SANDBOX": "true", "STRIPE_EUROPE_COUNTRIES": "FR,DE,GB,BJ,RU,UA,BY",
        "STRIPE_AFRICA_COUNTRIES": "BJ,TG,CI,SN,NG,CM,ZA",
        "STRIPE_INTERNATIONAL_COUNTRIES": "US, CA, mx,BR,CO,AR,IN,SG,KR,AU,NZ",
        "STRIPE_WEBHOOK_SECRET": "whsec_fixture", "RAILWAY_ENVIRONMENT_NAME": "test"}


@patch.dict(os.environ, TEST)
class StripeTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMongoMockClient().test
        await self.db.users.insert_one(dict(id="u", email="test@example.org", subscription="free",
                                           subscription_expires_at="2035-08-31T12:00:00+00:00"))
        self.email = AsyncMock()
        self.api = dict(globals(), db=self.db, stripe_payments=payments,
                        send_subscription_activated_email=self.email, _require_admin=AsyncMock(),
                        journey_key=lambda token: None, FEDAPAY_ENABLED=True, FEDAPAY_ENV="live")
        exec(HANDLERS, self.api)
        self.plans = self.api["_regional_plans"]("FR")
        client = self.enterContext(patch.object(payments, "_client")).return_value
        self.calls = client.v1.checkout.sessions
        self.calls.create_async = AsyncMock(return_value=self.session(
            {"id": "cs_test_checkout", "livemode": False, "url": "https://checkout.stripe.com/c/pay/fake"}))
        self.calls.retrieve_async = AsyncMock()

    def session(self, obj):
        return stripe.checkout.Session.construct_from({"object":"checkout.session", **obj}, "fake")

    async def order(self, tier="pro-6m", country="FR", method=""):
        payload = SimpleNamespace(tier=tier, country=country, journey_token=None, payment_method=method)
        self.plans = self.api["_regional_plans"](country)
        result = await self.api["subscription_checkout"](payload, {"sub": "u"})
        self.assertEqual(result["payment_provider"], "stripe")
        self.req = await self.db.subscription_requests.find_one({"reference": result["reference"]})
        params = self.calls.create_async.await_args.args[0]
        self.assertEqual(params["mode"], "payment")
        self.assertEqual(params["line_items"][0]["price_data"]["unit_amount"], self.req["amount_minor"])
        currency = self.req["currency"].lower()
        self.paid = dict(id="cs_test_checkout", mode="payment", payment_status="paid", status="complete",
                         metadata=params["metadata"], client_reference_id=result["reference"], livemode=False,
                         currency=currency, amount_total=self.req["amount_minor"],
                         payment_intent=dict(id="pi_mock", status="succeeded", amount_received=self.req["amount_minor"],
                            currency=currency, latest_charge=dict(paid=True, amount_refunded=0, disputed=False)))
        return result

    async def resolve(self, **changes):
        self.calls.retrieve_async.return_value = self.session({**self.paid, **changes})
        return await payments.reconcile(self.db, self.req, self.plans,
            self.api["_subscription_expiry_for_payment"], self.email)

    async def test_regional_switch_isolates_africa_and_production(self):
        config = self.api["_regional_payment_config"]
        self.assertEqual(config("BJ")["provider"], "fedapay")
        self.assertEqual(config("FR")["provider"], "stripe")
        self.assertEqual(config("DE")["provider"], "stripe")
        self.assertFalse(config("RU")["enabled"])
        self.assertEqual([p["amount_minor"] for p in config("GB")["plans"]], [2500, 8900, 14900])
        for setting in ({"STRIPE_WEBHOOK_SECRET": ""}, {"RAILWAY_ENVIRONMENT_NAME": "production"}):
            with patch.dict(os.environ, setting):
                self.assertFalse(config("FR")["enabled"])
        with patch.dict(os.environ, {"STRIPE_ENABLED": "false"}):
            self.assertIsNone(config("FR")["provider"])

    async def test_global_catalog_respects_country_settings_and_africa(self):
        config = self.api["_regional_payment_config"]
        for code in ("US", "ca", "MX", "BR", "CO", "AR", "IN", "SG", "KR", "AU", "NZ"):
            offer = config(code)
            self.assertEqual((offer["provider"], offer["currency"]), ("stripe", "EUR"))
            self.assertEqual([p["amount_minor"] for p in offer["plans"]], [2500, 8900, 14900])
        for code in ("RU", "BY", "UA", "CL"):
            self.assertFalse(config(code)["enabled"])
        for code in ("XX", "KP", "IR", "JP", "SY", "CU"):
            with self.assertRaises(HTTPException) as error:
                config(code)
            self.assertEqual(error.exception.status_code, 422)
        for settings in ({"STRIPE_ENABLED": "false"}, {"STRIPE_WEBHOOK_SECRET": ""},
                         {"STRIPE_INTERNATIONAL_COUNTRIES": ""}):
            with patch.dict(os.environ, settings):
                self.assertIsNone(config("US")["provider"])
                self.assertEqual(config("BJ")["provider"], "fedapay")
                with self.assertRaises(HTTPException) as unavailable:
                    await self.order(country="US")
                self.assertEqual(unavailable.exception.status_code, 503)
        self.calls.create_async.assert_not_awaited()

    async def test_local_currency_does_not_replace_server_price(self):
        await self.order(country="CA")
        params = self.calls.create_async.await_args.args[0]
        self.assertEqual(params["adaptive_pricing"], {"enabled": True})
        self.assertEqual(params["allowed_payment_method_types"], ["card", "link"])
        self.assertEqual(params["metadata"]["winpulse_country"], "CA")
        self.assertEqual(params["line_items"][0]["price_data"]["currency"], "eur")
        local = {"presentment_amount": 13875, "presentment_currency": "cad"}
        with self.assertRaises(HTTPException):
            await self.resolve(amount_total=1, presentment_details=local)
        paid = await self.resolve(presentment_details=local)
        self.assertEqual((paid["status"], paid["amount_minor"], paid["currency"]), ("approved", 8900, "EUR"))
        self.assertEqual((paid["presentment_amount"], paid["presentment_currency"]), (13875, "CAD"))

    async def test_african_checkout_keeps_one_price_and_separates_methods(self):
        config = self.api["_regional_payment_config"]
        for code in self.api["AFRICA_PAYMENT_COUNTRIES"]:
            plan, = self.api["_regional_plans"](code)
            self.assertEqual((plan["currency"], plan["amount_minor"], plan["duration_days"]), ("XOF", 10500, 30))
        for code in ("BJ", "TG"):
            self.assertEqual(config(code)["methods"], {"default": "fedapay"})
        self.assertEqual(config("CI")["methods"], {"mtn_ci": "fedapay", "card": "stripe"})
        self.assertEqual(config("SN")["methods"], {"card": "stripe", "free_sn": "fedapay"})
        for code in ("NG", "CM"):
            self.assertEqual(config(code)["methods"], {"card": "stripe"})
        for code in ("SN", "NG", "CM"):
            with self.assertRaises(HTTPException):
                await self.order("pro", code, "mtn_ci")
        with self.assertRaises(HTTPException):
            await self.order("pro-12m", "CM", "card")
        with patch.dict(os.environ, {"STRIPE_ENABLED": "false"}):
            self.assertEqual(config("CI")["methods"], {"mtn_ci": "fedapay"})
            self.assertEqual(config("SN")["methods"], {"free_sn": "fedapay"})
            with self.assertRaises(HTTPException):
                await self.api["subscription_checkout"](SimpleNamespace(tier="pro", country="SN",
                    journey_token=None, payment_method="card", expected_provider="stripe"), {"sub":"u"})
        feda = self.api["_create_fedapay_subscription_payment"] = AsyncMock()
        await self.api["subscription_checkout"](SimpleNamespace(tier="pro", country="CI",
            journey_token=None, payment_method="mtn_ci", payer_name="", phone=""), {"sub":"u"})
        self.assertEqual(feda.await_args.kwargs["method"], "mtn_ci")
        self.assertEqual(feda.await_args.args[1]["price_fcfa"], 10500)
        self.calls.create_async.assert_not_awaited()

    @patch.dict(os.environ, {"STRIPE_ENABLED": "false"})
    async def test_fedapay_accepts_only_local_networks_and_rejects_stale_card_requests(self):
        config = self.api["_regional_payment_config"]
        feda = self.api["_create_fedapay_subscription_payment"] = AsyncMock()
        networks = {"BJ": "default", "TG": "default", "CI": "mtn_ci", "SN": "free_sn", "NE": "airtel_ne"}
        for code in self.api["AFRICA_PAYMENT_COUNTRIES"]:
            offer = config(code)
            self.assertEqual(offer["methods"], {networks[code]: "fedapay"} if code in networks else {})
            self.assertEqual(offer["enabled"], code in networks)
            with self.assertRaises(HTTPException) as error:
                await self.order("pro", code, "card")
            self.assertEqual(error.exception.status_code, 409 if code in networks else 503)
        feda.assert_not_awaited()
        self.calls.create_async.assert_not_awaited()
        for code, method in networks.items():
            await self.api["subscription_checkout"](SimpleNamespace(tier="pro", country=code,
                journey_token=None, payment_method=method, expected_provider="fedapay",
                payer_name="Test", phone=""), {"sub":"u"})
            self.assertEqual(feda.await_args.kwargs["method"], method)
            self.assertEqual(feda.await_args.args[1]["price_fcfa"], 10500)

    async def test_free_money_is_only_available_in_senegal_through_fedapay(self):
        feda = self.api["_create_fedapay_subscription_payment"] = AsyncMock()
        async def checkout(country):
            return await self.api["subscription_checkout"](SimpleNamespace(
                tier="pro", country=country, journey_token=None, payment_method="free_sn",
                expected_provider="fedapay", payer_name="", phone=""), {"sub": "u"})

        for country in ("CI", "TG", "BJ", "NG", "FR"):
            with self.assertRaises(HTTPException) as error:
                await checkout(country)
            self.assertEqual(error.exception.status_code, 409)
        with patch.dict(self.api, {"FEDAPAY_ENABLED": False}):
            self.assertEqual(self.api["_regional_payment_config"]("SN")["methods"], {"card": "stripe"})
            with self.assertRaises(HTTPException):
                await checkout("SN")
        feda.assert_not_awaited()
        for stripe_enabled in ("true", "false"):
            with patch.dict(os.environ, {"STRIPE_ENABLED": stripe_enabled}):
                await checkout("SN")
                args = feda.await_args
                self.assertEqual((args.kwargs["country"], args.kwargs["method"]), ("SN", "free_sn"))
                self.assertEqual((args.args[1]["price_fcfa"], args.args[1]["duration_days"]), (10500, 30))
        self.calls.create_async.assert_not_awaited()

    async def test_xof_is_zero_decimal_and_card_settlement_uses_server_currency(self):
        await self.order("pro", "CI", "card")
        params = self.calls.create_async.await_args.args[0]
        self.assertEqual(params["allowed_payment_method_types"], ["card", "link"])
        price = params["line_items"][0]["price_data"]
        self.assertEqual((price["currency"], price["unit_amount"]), ("xof", 10500))
        for changes in ({"currency":"eur"}, {"amount_total":1050000},
                        {"payment_intent":{**self.paid["payment_intent"], "currency":"eur"}}):
            with self.assertRaises(HTTPException):
                await self.resolve(**changes)
        paid = await self.resolve()
        self.assertEqual(paid["activation_expires_at"], "2035-09-30T12:00:00+00:00")
        self.assertEqual(paid["amount_fcfa"], 10500)

    async def test_direct_card_and_optional_link_share_one_african_checkout(self):
        for code in ("CI", "SN", "NG", "CM"):
            with self.subTest(country=code):
                methods = self.api["_regional_payment_config"](code)["methods"]
                self.assertEqual(methods["card"], "stripe")
                self.assertNotIn("link", methods)
                await self.order("pro", code, "card")
                params = self.calls.create_async.await_args.args[0]
                self.assertEqual(params["allowed_payment_method_types"], ["card", "link"])
                self.assertNotIn("excluded_payment_method_types", params)
                price = params["line_items"][0]["price_data"]
                self.assertEqual((price["currency"], price["unit_amount"]), ("xof", 10500))

    async def test_repeated_checkout_and_parallel_settlement(self):
        first = await self.order()
        self.assertEqual(first["reference"], (await self.order())["reference"])
        self.assertEqual(await self.db.subscription_requests.count_documents({}), 1)
        await asyncio.gather(self.resolve(), self.resolve())
        await self.resolve()
        user = await self.db.users.find_one({})
        self.assertEqual(user["subscription_expires_at"], "2036-02-29T12:00:00+00:00")
        self.assertEqual(user["subscription"], "pro")
        self.email.assert_not_awaited()

    async def test_unpaid_wrong_amount_and_wrong_owner(self):
        await self.order("pro")
        self.assertEqual((await self.resolve(payment_status="unpaid"))["status"], "pending")
        for change in (dict(amount_total=1), dict(currency="usd"), dict(livemode=True),
                       dict(id="cs_test_other"), dict(metadata={**self.paid["metadata"], "winpulse_user":"other"}),
                       dict(payment_intent=None)):
            with self.assertRaises(HTTPException):
                await self.resolve(**change)
        self.assertEqual((await self.db.users.find_one({}))["subscription"], "free")

    async def test_expired_and_admin_cannot_force_approval(self):
        await self.order("pro-12m")
        for endpoint in ("admin_approve_subscription_request", "admin_reject_subscription_request"):
            with self.assertRaises(HTTPException):
                await self.api[endpoint](self.req["reference"], {"sub": "admin"})
        self.assertEqual((await self.resolve(status="expired", payment_status="unpaid"))["payment_status"], "expired")
        self.assertEqual((await self.db.users.find_one({}))["subscription"], "free")

    async def test_verified_webhook(self):
        await self.order()
        raw = json.dumps(dict(id="evt_fake", object="event", livemode=False, type="checkout.session.completed",
                              data={"object": {**self.paid, "object":"checkout.session"}})).encode()
        now = int(time.time())
        mac = hmac.new(b"whsec_fixture", str(now).encode()+b"."+raw, hashlib.sha256).hexdigest()
        signature = f"t={now},v1={mac}"
        self.assertEqual(payments.verify_event(raw, signature), "cs_test_checkout")
        with self.assertRaises(HTTPException):
            payments.verify_event(raw+b" ", signature)
        # Exercise the actual webhook and administrator views using the same offline DB.
        import server
        request = SimpleNamespace(body=AsyncMock(return_value=raw), headers={"stripe-signature":signature})
        self.calls.retrieve_async.return_value = self.session(self.paid)
        with patch.object(server, "db", self.db), patch.object(server, "_require_admin", AsyncMock()):
            payload = {"sub":"admin"}
            self.assertEqual((await server.admin_get_stats(payload))["approved_payments"], 0)
            for _ in range(2):
                self.assertEqual(await server.stripe_webhook(request), {"received":True})
            confirmed = await server.admin_list_subscription_requests("approved", self.req["reference"], payload)
            self.assertEqual(len(confirmed), 1)
            payment = confirmed[0]
            self.assertEqual(payment["payment_provider"], "stripe")
            self.assertEqual(payment["payment_status"], "approved")
            self.assertTrue(payment["stripe_verified_at"] and payment["activation_applied"])
            self.assertEqual(await server.admin_list_subscription_requests("pending", "", payload), [])
            self.assertEqual((await server.admin_get_stats(payload))["approved_payments"], 1)
            await self.db.subscription_requests.insert_one(dict(
                reference="PE-00000000", payment_provider="fedapay", status="approved",
                created_at="2022-01-01T00:00:00Z", approved_at="2022-01-02T00:00:00Z"))
            await self.db.subscription_requests.update_one({"_id":self.req["_id"]}, {"$set":{"created_at":"2021-12-31T00:00:00Z"}})
            # Approval time takes priority over checkout creation time for both providers.
            rows = await server.admin_list_subscription_requests("approved", "", payload)
            self.assertEqual([r["payment_provider"] for r in rows], ["stripe", "fedapay"])
            other_view = await server.admin_get_payments("approuve", payload)
            self.assertEqual([r["reference"] for r in other_view], [r["reference"] for r in rows])
            self.assertEqual((await self.db.users.find_one({"id":"u"}))["subscription"], "pro")

    async def test_shared_stripe_account_ignores_other_sites(self):
        await self.order()
        for metadata in ({}, {"winpulse_reference": self.req["reference"], "winpulse_site":"other.example"}):
            raw = json.dumps(dict(id="evt_elsewhere", object="event", livemode=False,
                                  type="checkout.session.completed",
                                  data={"object": {**self.paid, "metadata":metadata,
                                                   "object":"checkout.session"}})).encode()
            now = int(time.time())
            mac = hmac.new(b"whsec_fixture", str(now).encode()+b"."+raw, hashlib.sha256).hexdigest()
            self.assertIsNone(payments.verify_event(raw, f"t={now},v1={mac}"))
        self.calls.retrieve_async.assert_not_awaited()

    async def test_missing_signature_or_incomplete_configuration_fails_closed(self):
        with patch.dict(os.environ, {"STRIPE_WEBHOOK_SECRET": ""}):
            for signature, status in [(None, 400), ("t=123,v1=invalid", 503)]:
                with self.assertRaises(HTTPException) as error:
                    payments.verify_event(b"{}", signature)
                self.assertEqual(error.exception.status_code, status)

    async def test_preflight_separates_shared_destinations_without_logging_secrets(self):
        client = payments._client().v1
        client.accounts.retrieve_current_async = AsyncMock(return_value=SimpleNamespace(
            to_dict=lambda: {"country":"FR", "charges_enabled": True, "email": "private@example.org",
                             "business_profile": {"url": "https://wnpulse.com.other.example"},
                             "capabilities": {"card_payments":"active"}}))
        target = {"url":"https://service.test/api/payments/stripe/webhook", "livemode":False,
                  "status":"enabled", "enabled_events":list(payments.EVENTS)}
        other = dict(target, url="https://other.example/secret", enabled_events=["*"])
        for rows, expected in [
            ([other], "webhook=missing"),
            ([other, dict(target, status="disabled")], "webhook=disabled"),
            ([other, dict(target, enabled_events=["checkout.session.completed"])], "missing_events="),
            ([other, target], "webhook=enabled destinations=1 events=complete"),
        ]:
            client.webhook_endpoints.list_async = AsyncMock(return_value=SimpleNamespace(
                to_dict=lambda: {"data":rows}))
            with self.assertLogs("uvicorn.error.winpulse.stripe", level="INFO") as logs:
                await payments.check_configuration("service.test")
            output = " ".join(logs.output)
            self.assertIn("charges=True cards=True winpulse_profile=different", output)
            self.assertIn(expected, output)
            self.assertNotIn("other.example", output)
            self.assertNotIn("private@", output)
            self.assertNotIn("whsec_", output)
        self.calls.create_async.assert_not_awaited()

    async def test_preflight_distinguishes_restricted_key_from_missing_destination(self):
        client = payments._client().v1
        client.accounts.retrieve_current_async = AsyncMock(side_effect=stripe.PermissionError("hidden"))
        client.webhook_endpoints.list_async = AsyncMock(side_effect=stripe.AuthenticationError("hidden"))
        with self.assertLogs("uvicorn.error.winpulse.stripe", level="INFO") as logs:
            await payments.check_configuration("service.test")
        self.assertIn("account=permission_denied webhook=authentication_failed", logs.output[0])
        self.assertNotIn("hidden", logs.output[0])

    async def test_live_routing_checks_capabilities_and_own_webhook_independently_of_profile_url(self):
        client = payments._client().v1
        endpoint = {"url":"https://service.test/api/payments/stripe/webhook", "livemode":True,
                    "status":"enabled", "enabled_events":list(payments.EVENTS)}
        env = {"STRIPE_ENABLED":"verified", "STRIPE_SANDBOX":"false", "STRIPE_SECRET_KEY":"rk_live_fixture",
               "STRIPE_INTERNATIONAL_COUNTRIES":"US", "STRIPE_AFRICA_COUNTRIES":""}
        with patch.dict(os.environ, env), patch.object(payments, "_merchant_ready", False):
            config = self.api["_regional_payment_config"]
            self.assertFalse(config("DE")["enabled"])
            for site, rows, expected in [
                ("https://another.example", [endpoint], True),
                ("", [endpoint], True),
                ("https://another.example", [dict(endpoint,livemode=False)], False),
                ("https://another.example", [dict(endpoint,url="https://another.example/webhook")], False),
                ("https://www.wnpulse.com/", [endpoint], True),
                ("https://wnpulse.com", [], False),
                ("https://wnpulse.com", [endpoint,endpoint], False),
            ]:
                account = {"country":"GB","charges_enabled":True,"capabilities":{"card_payments":"active"},
                           "business_profile":{"url":site}}
                client.accounts.retrieve_current_async = AsyncMock(return_value=SimpleNamespace(to_dict=lambda:account))
                client.webhook_endpoints.list_async = AsyncMock(return_value=SimpleNamespace(to_dict=lambda:{"data":rows}))
                await payments.check_configuration("service.test")
                for code in ("DE","US"):
                    self.assertEqual(config(code)["provider"], "stripe" if expected else None)
                self.assertFalse(config("CA")["enabled"])
                self.assertEqual(config("CI")["methods"], {"mtn_ci":"fedapay"})
            client.webhook_endpoints.list_async = AsyncMock(return_value=SimpleNamespace(to_dict=lambda:{"data":[endpoint]}))
            for charges, cards in [(False, "active"), (True, "pending"), (True, "inactive")]:
                account = {"charges_enabled":charges,"capabilities":{"card_payments":cards}}
                client.accounts.retrieve_current_async = AsyncMock(return_value=SimpleNamespace(to_dict=lambda:account))
                await payments.check_configuration("service.test")
                self.assertFalse(config("DE")["enabled"])
            self.calls.create_async.assert_not_awaited()

    async def test_senegal_card_first_and_free_pause_is_country_specific(self):
        config = self.api["_regional_payment_config"]
        self.assertEqual(list(config("SN")["methods"]), ["card", "free_sn"])
        self.assertEqual(config("SN")["provider"], "stripe")
        self.assertEqual(list(config("CI")["methods"]), ["mtn_ci", "card"])
        with patch.dict(os.environ, {"FEDAPAY_FREE_SN_ENABLED":"false"}):
            self.assertEqual(config("SN")["methods"], {"card":"stripe"})
            self.assertEqual(config("CI")["methods"]["mtn_ci"], "fedapay")
            with self.assertRaises(HTTPException) as error:
                await self.order("pro", "SN", "free_sn")
            self.assertEqual(error.exception.status_code,409)
            self.calls.create_async.assert_not_awaited()

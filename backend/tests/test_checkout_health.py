from datetime import datetime, timezone
from unittest import IsolatedAsyncioTestCase
from mongomock_motor import AsyncMongoMockClient
from checkout_health import checkout_summary, browser_summary

class CheckoutHealth(IsolatedAsyncioTestCase):
    async def test_no_raw_customer_or_error_fields(self):
        db = AsyncMongoMockClient().test
        now = datetime.now(timezone.utc)
        base = dict(created_at=now.isoformat(), country="SN", requested_method="free_sn", payment_provider="fedapay")
        await db.subscription_requests.insert_many([
            dict(base, provider_error="FedaPay HTTP 422: Firstname invalid secret@example.org", user_id="secret"),
            dict(base, fedapay_token_created_at=now.isoformat(), payment_url="secret"),
            dict(base, country="secret", activation_applied=True),
        ])
        self.assertEqual(await checkout_summary(db, now), {"SN_network_create_422_name_no_input_name":1,
                         "SN_network_link":1, "other_hosted_activated":1})
        self.assertEqual(browser_summary({"routes":{"secret":5,"home":2}}), {"home":2})

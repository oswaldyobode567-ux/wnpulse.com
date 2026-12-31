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
                         "SN_network_link":1, "other_hosted_activated":1, "affected_accounts":1, "also_obtained_link":0})
        self.assertEqual(browser_summary({"routes":{"secret":5,"home":2}}), {"home":2})


class ArchiveWorker(IsolatedAsyncioTestCase):
    async def test_nonblocking_first_capture_and_retry(self):
        import asyncio
        from shadow_archive import ShadowArchive
        from unittest.mock import AsyncMock
        coll = AsyncMock()
        queue = ShadowArchive()
        event = asyncio.Event()
        async def hold(*args, **kwargs):
            await event.wait()
        coll.bulk_write.side_effect = hold
        first = {"commence_time": "2099-12-30T00:00:00+00:00", "pick": "First"}
        queue.submit(coll, {"a":first})
        await asyncio.sleep(.01)
        queue.submit(coll, {"a":dict(first, pick="Later")})
        self.assertIs(queue.pending["a"], first)
        event.set()
        await queue.stop()
        queue.submit(coll, {"a":first})
        self.assertFalse(queue.pending)
        coll.bulk_write.assert_awaited_once()
        self.assertEqual(coll.bulk_write.await_args.args[0][0]._doc, {"$setOnInsert":first})

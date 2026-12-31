import asyncio
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch, AsyncMock
from fastapi import HTTPException
from mongomock_motor import AsyncMongoMockClient
import server
from fedapay_checkout import hosted_url


class HostedCheckout(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMongoMockClient().test
        self.enterContext(patch.object(server, "db", self.db))
        self.enterContext(patch.object(server, "FEDAPAY_ENABLED", True))
        self.enterContext(patch.object(server, "FEDAPAY_SECRET_KEY", "fixture"))
        self.enterContext(patch.object(server, "FEDAPAY_ENV", "sandbox"))
        self.call = self.enterContext(patch.object(server, "_fedapay_request", AsyncMock()))
        self.user = {"id": "test", "email": "test@example.org", "name": "unverified.profile"}
        await self.db.users.insert_one(dict(self.user))
        self.created = {"v1/transaction":{"id": 123, "status": "pending"}}
        self.link = {"url":"https://process.fedapay.com/fixture", "token":"private"}

    async def start(self, country="SN", method="free_sn"):
        return await server.subscription_checkout(server.CheckoutPayload(
            country=country, tier="pro", payment_method=method, expected_provider="fedapay",
            payer_name="Demo Name" if method=="default" else ""), {"sub": "test"})

    async def test_hosted_networks(self):
        for country,method in [("SN","free_sn"),("CI","mtn_ci"),("NE","airtel_ne"),("BJ","default"),("TG","default")]:
            self.call.side_effect=[self.created, self.link]
            result=await self.start(country,method)
            self.assertEqual(result["payment_url"], self.link["url"])
            self.assertNotIn("payment_token", result)
            create=self.call.await_args_list[-2].args[2]
            self.assertEqual(create["amount"], 10500)
            self.assertEqual(create["merchant_reference"],result["reference"])
            self.assertEqual(create["custom_metadata"]["winpulse_method"],method)
            self.assertEqual("customer" in create,method=="default")
            again=await self.start(country,method)
            self.assertEqual(again["reference"],result["reference"])
        self.assertEqual(self.call.await_count,10)

    async def test_concurrent_clicks_create_one_transaction(self):
        self.call.side_effect=[self.created,self.link]
        responses=await asyncio.gather(self.start(),self.start(),return_exceptions=True)
        self.assertEqual(self.call.await_count,2)
        self.assertEqual(await self.db.subscription_requests.count_documents({}),1)
        for response in responses:
            if isinstance(response,Exception):
                self.assertEqual(response.status_code,409)
            else:
                self.assertEqual(response["payment_url"],self.link["url"])

    async def test_rejection_reports_reference_without_replaying(self):
        self.call.side_effect=HTTPException(502,"FedaPay HTTP 400: error with secret@example.org")
        for code in (422,409):
            with self.assertRaises(HTTPException) as ctx:
                await self.start()
            self.assertEqual(ctx.exception.status_code,code)
            self.assertNotIn("secret",str(ctx.exception.detail))
        self.call.assert_awaited_once()
        doc=await self.db.subscription_requests.find_one({})
        self.assertEqual(doc["payment_status"],"provider_error")
        self.assertEqual(doc["provider_stage"],"create")
        self.assertNotIn("secret",doc["provider_error"])

    async def test_unsafe_link_and_payment_confirmation_race(self):
        for url in ["https://fedapay.com.example.org", "http://process.fedapay.com", "https://x:y@fedapay.com",None]:
            self.assertFalse(hosted_url(url))
        async def handler(method,path,*args):
            if path=="/transactions":
                await self.db.subscription_requests.update_one({}, {"$set":{"activation_applied":True,"status":"approved","payment_status":"approved"}})
                return self.created
            return {"url": "https://example.org"}
        self.call.side_effect=handler
        with self.assertRaises(HTTPException):
            await self.start()
        self.assertEqual((await self.db.subscription_requests.find_one({}))["payment_status"],"approved")

    async def test_old_missing_archives_retry_daily_not_every_cycle(self):
        from datetime import datetime, timedelta, timezone
        now = datetime.now(timezone.utc)
        old = dict(commence_time=(now-timedelta(days=6)).isoformat(), result="pending",
                   settlement_diagnostic="outside_primary_window_no_archive")
        await self.db.predictions_history.insert_many([
            dict(old, match_id="later", settlement_checked_at=now.isoformat()),
            dict(old, match_id="due", settlement_checked_at=(now-timedelta(days=2)).isoformat()),
            dict(old, match_id="new"),
            dict(old, match_id="recent", commence_time=(now-timedelta(hours=4)).isoformat()),
        ])
        batch = await server._results_priority_batch(self.db, now, [])
        self.assertEqual(batch[0]["match_id"], "recent")
        self.assertEqual({row["match_id"] for row in batch}, {"recent","new","due"})

    async def test_complete_order(self):
        import hashlib, hmac, json, time
        from types import SimpleNamespace
        mail=self.enterContext(patch.object(server,"send_subscription_activated_email",AsyncMock()))
        self.enterContext(patch.object(server,"FEDAPAY_WEBHOOK_SECRET","fixture-only"))
        self.call.side_effect=[self.created,self.link]
        order=await self.start()
        tx=dict(self.call.await_args_list[0].args[2],id=123,status='approved',mode='free_sn')
        self.call.side_effect=[{'v1/transaction':tx}]
        raw=json.dumps({'id':100,'name':'transaction.approved','entity':{'id':123}}).encode()
        now=str(int(time.time()))
        req=SimpleNamespace(body=AsyncMock(return_value=raw),headers={})
        with self.assertRaises(HTTPException):
            await server.fedapay_webhook(req)
        self.assertFalse((await self.db.subscription_requests.find_one({})).get('activation_applied'))
        signature=hmac.new(b"fixture-only",now.encode()+b"."+raw,hashlib.sha256).hexdigest()
        req.headers['X-FEDAPAY-SIGNATURE']=f't={now},s={signature}'
        assert (await server.fedapay_webhook(req))['result']['activated']
        assert (await server.fedapay_webhook(req))['duplicate']
        record=await self.db.subscription_requests.find_one({'reference':order['reference']})
        assert record['payment_status']=='approved' and record['fedapay_verified_at'] and record['activation_applied']
        assert (await self.db.users.find_one({}))['subscription']=='pro'
        mail.assert_awaited_once()

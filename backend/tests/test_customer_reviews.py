"""Run locally with mongomock-motor. No production connections or real payments."""
import asyncio
import unittest
from datetime import datetime, timedelta, timezone
from fastapi import FastAPI, Header, HTTPException
from httpx import ASGITransport, AsyncClient

from customer_reviews import install_reviews, invitation
try:
    from mongomock_motor import AsyncMongoMockClient
except ImportError:
    AsyncMongoMockClient = None


def app_and_db():
    db = AsyncMongoMockClient().test
    api = FastAPI()

    def auth(authorization: str = Header("")):
        if not authorization:
            raise HTTPException(401)
        return {"sub": authorization.split()[-1]}

    async def account(p):
        return {"id": p["sub"], "is_admin": p["sub"] == "staff", "created_at": "2021-01-01T00:00:00Z"}

    async def admin(p):
        if p["sub"] != "staff":
            raise HTTPException(403)
        return await account(p)

    async def rate(*a, **k):
        pass

    install_reviews(api, db, auth, account, admin, rate)
    return api, db


class Invitations(unittest.TestCase):
    def test_windows(self):
        now = datetime.now(timezone.utc)
        old = now-timedelta(days=8)
        user = {"created_at": old.isoformat()}
        self.assertEqual(invitation(user, None, [], now), "week")
        self.assertEqual(invitation(user, None, [old], now), "pro-week")
        self.assertIsNone(invitation(user, None, [now], now))
        self.assertTrue(invitation(user, {"updated_at": old.isoformat(), "hidden": False}, [now, old], now).startswith("renewal"))
        self.assertIsNone(invitation(user, {"updated_at": now.isoformat(), "hidden": False}, [now, old], now))


@unittest.skipUnless(AsyncMongoMockClient, "Install mongomock-motor for API integration tests")
class Reviews(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        api, self.db = app_and_db()
        self.c = AsyncClient(transport=ASGITransport(app=api), base_url="https://test/api/")
        self.user = {"Authorization": "Bearer secret-client"}
        self.staff = {"Authorization": "Bearer staff"}
        self.form = dict(alias="Alex", country="FR", rating=1, scores={"speed": 3}, text="Les pages prennent du temps.")
        self.addAsyncCleanup(self.c.aclose)

    async def publish(self, **fields):
        return await self.c.put("reviews/mine", headers=self.user, json={**self.form, **fields})

    async def listing(self):
        return (await self.c.get("reviews")).json()

    async def test_real_review(self):
        self.assertEqual(await self.listing(), {"average": None, "count": 0, "items": []})
        self.assertEqual((await self.c.put("reviews/mine", json=self.form)).status_code, 401)
        self.assertEqual((await self.c.put("reviews/mine", headers=self.staff, json=self.form)).status_code, 403)
        for data in [dict(verified=True),dict(text="Mail à faux@example.org"),dict(rating=True),dict(scores={"speed": 6})]:
            self.assertEqual((await self.publish(**data)).status_code, 422)
        self.assertEqual((await self.publish()).status_code, 200)
        data = await self.listing()
        self.assertEqual(data["average"], 1)
        self.assertNotIn("secret-client", str(data))
        await asyncio.gather(self.publish(rating=3), self.publish(rating=3))
        self.assertEqual((await self.listing())["count"], 1)
        self.assertEqual((await self.listing())["average"], 3)
        await self.c.delete("reviews/mine", headers=self.user)
        self.assertEqual((await self.listing())["count"], 0)

    async def test_payment(self):
        for provider, environment, verified in [("fedapay", "sandbox", False), ("fedapay", "live", True), ("manual_wero", None, True)]:
            await self.db.subscription_requests.delete_many({})
            now = datetime.now(timezone.utc).isoformat()
            await self.db.subscription_requests.insert_one(dict(user_id="secret-client", payment_provider=provider,
                payment_environment=environment, status="approved", payment_status="approved", activation_applied=False,
                approved_at=now, fedapay_verified_at=now, wero_verified_at=now))
            await self.publish()
            self.assertFalse((await self.listing())["items"][0]["verified"])
            await self.db.subscription_requests.update_one({}, {"$set": {"activation_applied": True}})
            await self.publish()
            self.assertEqual((await self.listing())["items"][0]["verified"], verified)

    async def test_moderation(self):
        await self.publish()
        item = (await self.listing())["items"][0]
        path = "reviews/" + item["id"]
        for _ in range(2):
            await self.c.post(path+"/report", headers={"Authorization":"Bearer reader"})
        audit = (await self.c.get("admin/reviews?flagged=true", headers=self.staff)).json()
        self.assertEqual(audit["items"][0]["reports"], 1)
        self.assertNotIn("reader", str(await self.listing()))
        async def change(action, headers=self.staff, **fields):
            return await self.c.post("admin/"+path, headers=headers,
                json={"action":action,"version":item["updated_at"],**fields})
        self.assertEqual((await change("hide", self.user, reason="spam")).status_code, 403)
        self.assertEqual((await change("hide")).status_code, 422)
        await change("reply",reply="Merci pour ce retour")
        await change("feature")
        featured = (await self.listing())["items"][0]
        self.assertTrue(featured["featured"])
        self.assertEqual(featured["reply"], "Merci pour ce retour")
        await change("hide", reason="spam")
        self.assertEqual((await self.listing())["count"], 0)
        self.assertEqual((await self.publish()).status_code, 409)
        await change("restore")
        self.assertEqual((await self.listing())["count"], 1)
        await self.publish(rating=2)
        self.assertEqual((await change("feature")).status_code, 409)


@unittest.skipUnless(AsyncMongoMockClient, "Install mongomock-motor")
class TranslatedReviews(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from unittest.mock import patch
        app, self.db = app_and_db()
        self.c = AsyncClient(transport=ASGITransport(app=app), base_url="https://test/api/")
        self.addAsyncCleanup(self.c.aclose)
        self.user = {"Authorization": "Bearer client"}
        self.staff = {"Authorization": "Bearer staff"}
        self.form = dict(alias="Alex", country="FR", rating=2, text="La page est lente.")
        self.enterContext(patch("review_translation.ai_service.GEMINI_API_KEY", "test"))
        self.provider = self.enterContext(patch("review_translation.translate"))
        self.provider.return_value = {"de": "Die Seite ist langsam.", "en": "The page is slow."}
        await self.c.put("reviews/mine", headers=self.user, json=self.form)

    async def read(self, lang="de-DE"):
        return (await self.c.get("reviews", params={"lang":lang, "highlights": True})).json()

    async def test_language_cache_edits_and_replies(self):
        self.assertTrue((await self.read())["translation_pending"])
        item = (await self.read())["items"][0]
        self.assertEqual(item["text"], self.form["text"])
        self.assertEqual(item["rating"], 2)
        self.assertEqual(item["text_translation"], "Die Seite ist langsam.")
        self.assertNotIn("text_translations", item)
        self.assertNotIn("text_translation", (await self.read("fr"))["items"][0])
        self.assertEqual((await self.read("en"))["items"][0]["text_translation"], "The page is slow.")
        self.provider.assert_awaited_once_with(self.form["text"])
        path = "admin/reviews/"+item["id"]
        self.provider.return_value = {"de":"Vielen Dank!"}
        await self.c.post(path, headers=self.staff,
                          json={"version":item["updated_at"], "action":"reply","reply":"Merci !"})
        await self.read()
        result = (await self.read())["items"][0]
        self.assertEqual(result["reply_translation"], "Vielen Dank!")
        self.assertEqual(result["text_translation"], item["text_translation"])
        self.assertNotIn("translation", (await self.c.get("reviews/mine", headers=self.user)).text)
        self.assertNotIn("translation", (await self.c.get("admin/reviews", headers=self.staff)).text)
        await self.c.put("reviews/mine", headers=self.user, json={**self.form, "text":"Nouvel avis ici."})
        result = (await self.read())["items"][0]
        self.assertNotIn("reply_translation", result)
        self.assertNotIn("text_translation", result)
        self.assertFalse(result["reply"])

    async def test_failure_does_not_block_or_repeat(self):
        self.provider.side_effect = TimeoutError()
        for _ in range(2):
            item = (await self.read())["items"][0]
            self.assertEqual(item["text"], self.form["text"])
            self.assertNotIn("text_translation", item)
        self.provider.assert_awaited_once()

    async def test_concurrent_edit_discards_late_translation(self):
        async def edit(_):
            await self.c.put("reviews/mine", headers=self.user, json={**self.form,"text":"Un autre avis."})
            return {"de":"Old"}
        self.provider.side_effect = edit
        await self.read()
        doc = await self.db.customer_reviews.find_one({"_id":"client"})
        self.assertNotIn("text_translations",doc)
        self.assertEqual(doc["text"], "Un autre avis.")
        await self.db.customer_reviews.update_one({"_id":"client"}, {"$set":{"hidden":True}})
        self.assertEqual((await self.read())["items"],[])
        self.provider.assert_awaited_once()


class TranslationProvider(unittest.IsolatedAsyncioTestCase):
    async def test_retired_model_uses_available_text_model(self):
        import httpx
        from review_translation import generate

        def respond(request):
            if request.method == "GET":
                return httpx.Response(200, json={"models": [
                    {"name":"models/gemini-3.1-flash-lite", "supportedGenerationMethods":["generateContent"]},
                    {"name":"models/gemini-3-flash-image", "supportedGenerationMethods":["generateContent"]}]})
            if request.url.path.endswith("/gemini-3.1-flash-lite:generateContent"):
                return httpx.Response(200, json={"candidates":[{"finishReason":"STOP"}]})
            return httpx.Response(404)

        async with AsyncClient(transport=httpx.MockTransport(respond)) as client:
            self.assertEqual(await generate(client, {}), {"finishReason":"STOP"})

    def test_keep_original_and_reject_bad_outputs(self):
        import json
        from review_translation import parse_translations, TranslationError
        text = "Excellente application."
        def result(**fields):
            data = dict(source="fr", en="Great app.", de="Tolle App.", ar="تطبيق ممتاز.",
                        es="Excelente aplicación.", pt="Excelente aplicação.")
            return {"finishReason":"STOP", "content":{"parts":[{"text":json.dumps({**data,**fields})}]}}
        self.assertNotIn("fr",parse_translations(text, result(fr="Paraphrase")))
        self.assertEqual(parse_translations(text,result())["de"],"Tolle App.")
        for invalid in ("", "https://example.com", "<a>"):
            with self.assertRaises(TranslationError):
                parse_translations(text,result(de=invalid))

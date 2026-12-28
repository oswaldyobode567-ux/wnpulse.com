"""Public customer reviews. One document per account, separate public identifier."""
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import uuid4
import re
import unicodedata

from fastapi import BackgroundTasks, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pymongo.errors import DuplicateKeyError

from review_translation import FIELDS, LANGUAGES, localize


Rating = Annotated[int, Field(strict=True, ge=1, le=5)]
Criteria = Literal["analysis", "ease", "speed", "value", "support"]
PUBLIC = ("id", "alias", "country", "rating", "scores", "text", "verified", "created_at",
          "updated_at", "reply", "reply_at", "featured")
REASONS = Literal["spam", "abuse", "privacy", "unrelated"]


def clean(value):
    value = " ".join(unicodedata.normalize("NFKC", value).split())
    if re.search(r"@|(?:https?://|www\.|t\.me/|wa\.me/)|(?:\d[\s().+-]*){8}|[<>\u202a-\u202e\u2066-\u2069]", value, re.I):
        raise ValueError("contact")
    return value


class Review(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    alias: str = Field(min_length=2, max_length=30)
    country: str = Field(default="", max_length=2, pattern="^(?:[A-Z]{2})?$")
    rating: Rating
    scores: dict[Criteria, Rating] = Field(default_factory=dict)
    text: str = Field(min_length=10, max_length=800)

    @field_validator("alias", "text", mode="before")
    @classmethod
    def validate_text(cls, value):
        return clean(value) if isinstance(value, str) else value

    @field_validator("alias")
    @classmethod
    def valid_alias(cls, value):
        if not any(c.isalpha() for c in value) or not all(c.isalnum() or c in " ._’-'" for c in value):
            raise ValueError("alias")
        if re.search("winpulse|wnpulse|admin|moderator", re.sub(r"[\W_]", "", value.casefold())):
            raise ValueError("reserved")
        return value


class Moderation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["hide", "restore", "reply", "feature", "unfeature", "dismiss"]
    reason: REASONS | None = None
    reply: str = Field(default="", max_length=500)
    version: str = Field(max_length=60)

    @field_validator("reply")
    @classmethod
    def valid_reply(cls, value):
        return clean(value)


def present(row, private=False):
    data = {field: row.get(field) for field in PUBLIC}
    if private:
        data.update(hidden=row["hidden"], reason=row.get("reason"), reports=len(row.get("reports", [])))
    return data


def parsed(value):
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


async def payments(db, uid):
    # Only a settled production payment can confer a badge. Ignore admin grants,
    # pending declarations and test transactions.
    query = {"user_id": uid, "status": "approved", "payment_status": "approved",
             "activation_applied": True, "health_monitor_run_id": {"$exists": False},
             "$or": [
                 {"payment_provider": "stripe", "payment_environment": "live",
                  "stripe_verified_at": {"$type": "string", "$ne": ""}},
                 {"payment_provider": "manual_wero", "wero_verified_at": {"$type": "string", "$ne": ""}},
                 {"payment_provider": "fedapay", "payment_environment": "live",
                  "fedapay_verified_at": {"$type": "string", "$ne": ""}}]}
    rows = await db.subscription_requests.find(query, {"approved_at": 1, "paid_at": 1}).sort(
        "approved_at", -1).to_list(length=2)
    return [stamp for row in rows if (stamp := parsed(row.get("approved_at") or row.get("paid_at")))]


def invitation(user, mine, paid, now):
    if user.get("is_admin") or (mine and mine["hidden"]):
        return None
    updated = parsed(mine["updated_at"]) if mine else None
    week = now - timedelta(days=7)
    if paid:
        if len(paid) > 1 and (not updated or updated < paid[0]):
            return "renewal-" + paid[0].date().isoformat()
        if paid[0] <= week and (not updated or updated < paid[0]):
            return "pro-week"
    elif not mine and (created := parsed(user.get("created_at"))) and created <= week:
        return "week"
    return None


def install_reviews(app, db, auth, account, admin, limit):
    reviews = db.customer_reviews

    async def member(payload=Depends(auth)):
        user = await account(payload)
        if not user:
            raise HTTPException(401, "Account required")
        return user

    async def summary():
        rows = await reviews.aggregate([
            {"$match": {"hidden": False}},
            {"$group": {"_id": None, "count": {"$sum": 1}, "average": {"$avg": "$rating"}}}
        ]).to_list(length=1)
        return {"count": rows[0]["count"], "average": round(rows[0]["average"], 2)} if rows and rows[0]["count"] else {
            "count": 0, "average": None}

    @app.get("/api/reviews")
    async def public_reviews(response: Response, tasks: BackgroundTasks, page: int = Query(1, ge=1, le=100000),
                             highlights: bool = False, lang: str = Query("", max_length=32)):
        lang = lang.lower().replace("_", "-").split("-")[0]
        response.headers["Cache-Control"] = "no-store"
        order = [("created_at", -1), ("id", -1)]
        if highlights:
            order.insert(0, ("featured", -1))
        size = 3 if highlights else 10
        projection = {k: 1 for k in PUBLIC}
        if lang in LANGUAGES:
            for field in FIELDS:
                projection[field + "_translations"] = 1
                projection[field + "_translation_lease"] = 1
        rows = await reviews.find({"hidden": False}, projection).sort(order).skip(
            (page-1)*size).to_list(length=size)
        result = {**await summary(), "items": [present(r) for r in rows]}
        if lang in LANGUAGES:
            for row, item in zip(rows, result["items"]):
                if localize(row, item, lang, tasks, reviews):
                    result["translation_pending"] = True
        return result

    @app.get("/api/reviews/mine")
    async def mine(response: Response, user=Depends(member)):
        response.headers["Cache-Control"] = "private, no-store"
        row = await reviews.find_one({"_id": user["id"]})
        paid = await payments(db, user["id"])
        return {"item": present(row, True) if row else None, "verified": bool(paid),
                "invite": invitation(user, row, paid, datetime.now(timezone.utc))}

    @app.put("/api/reviews/mine")
    async def publish(body: Review, user=Depends(member)):
        uid = user["id"]
        if user.get("is_admin"):
            raise HTTPException(403, "Staff cannot review")
        await limit("reviews_write", uid, limit=8, window_seconds=3600)
        now = datetime.now(timezone.utc).isoformat()
        fields = {**body.model_dump(), "updated_at": now, "verified": bool(await payments(db, uid)),
                  "featured": False, "reply": "", "reply_at": None}
        try:
            # Atomic account key prevents duplicates. A moderated review cannot
            # be republished by editing it, including during concurrent requests.
            await reviews.update_one({"_id": uid, "hidden": False}, {"$set": fields,
                "$unset": {field + suffix: "" for field in FIELDS
                           for suffix in ("_translations", "_translation_lease")},
                "$setOnInsert": {"id": uuid4().hex, "created_at": now, "reports": []}}, upsert=True)
        except DuplicateKeyError:
            raise HTTPException(409, "Review under moderation")
        return {"ok": True}

    @app.delete("/api/reviews/mine")
    async def remove(user=Depends(member)):
        await reviews.delete_one({"_id": user["id"]})
        return {"ok": True}

    @app.post("/api/reviews/{review_id}/report")
    async def report(review_id: str, user=Depends(member)):
        await limit("reviews_report", user["id"], limit=12, window_seconds=3600)
        result = await reviews.update_one({"id": review_id, "hidden": False, "_id": {"$ne": user["id"]}},
                                          {"$addToSet": {"reports": user["id"]}})
        if not result.matched_count:
            raise HTTPException(404, "Review not found")
        return {"ok": True}

    @app.get("/api/admin/reviews")
    async def moderation(response: Response, page: int = Query(1, ge=1, le=100000),
                         flagged: bool = False, payload=Depends(auth)):
        await admin(payload)
        response.headers["Cache-Control"] = "private, no-store"
        query = {"reports.0": {"$exists": True}} if flagged else {}
        rows = await reviews.find(query).sort([("updated_at", -1), ("id", -1)]).skip(
            (page-1)*10).to_list(length=10)
        since = (datetime.now(timezone.utc)-timedelta(days=60)).isoformat()
        daily = await reviews.aggregate([
            {"$match": {"hidden": False, "created_at": {"$gte": since}}},
            {"$group": {"_id": {"$substr": ["$created_at", 0, 10]}, "total": {"$sum": "$rating"},
                        "count": {"$sum": 1}}}, {"$sort": {"_id": 1}}
        ]).to_list(length=61)
        return {"items": [present(r, True) for r in rows], "count": await reviews.count_documents(query),
                "published": await summary(), "daily": daily}

    @app.post("/api/admin/reviews/{review_id}")
    async def moderate(review_id: str, body: Moderation, payload=Depends(auth)):
        actor = await admin(payload)
        change = {"moderated_at": datetime.now(timezone.utc).isoformat(), "moderator": actor["id"]}
        query = {"id": review_id, "updated_at": body.version}
        if body.action == "reply":
            change.update(reply=body.reply, reply_at=change["moderated_at"] if body.reply else None)
        elif body.action == "hide":
            if not body.reason:
                raise HTTPException(422, "Reason required")
            change.update(hidden=True, reason=body.reason, featured=False)
        elif body.action == "restore":
            change.update(hidden=False, reason=None, reports=[])
        elif body.action == "dismiss":
            change.update(reports=[])
        else:
            query["hidden"] = False
            change["featured"] = body.action == "feature"
        update = {"$set": change}
        if body.action == "reply":
            update["$unset"] = {"reply_translations": "", "reply_translation_lease": ""}
        result = await reviews.update_one(query, update)
        if not result.matched_count:
            raise HTTPException(409, "Review changed")
        return {"ok": True}

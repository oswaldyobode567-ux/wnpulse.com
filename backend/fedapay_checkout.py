"""One rolling hosted checkout per account, plan, rail and currency amount."""
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
import hashlib

from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError


def hosted_url(url):
    try:
        parts = urlparse(url)
        return bool(parts.scheme == "https" and parts.hostname and
                    (parts.hostname == "fedapay.com" or parts.hostname.endswith(".fedapay.com"))
                    and not parts.username and not parts.password and parts.port in (None, 443))
    except (ValueError, AttributeError, TypeError):
        return False


async def reserve(db, doc, plan):
    now = datetime.now(timezone.utc)
    identity = [str(doc[k]) for k in ("user_id", "plan_id", "amount_fcfa", "country", "requested_method", "payment_environment")]
    key = "hosted:" + hashlib.sha256("|".join(identity).encode()).hexdigest()
    try:
        await db.system_meta.update_one(
            {"_id": key, "until": {"$lte": now.isoformat()}},
            {"$set": {"until": (now + timedelta(seconds=120)).isoformat(), "reference": doc["reference"]}},
            upsert=True)
    except DuplicateKeyError:
        current = await db.system_meta.find_one({"_id": key}) or {}
        ref = current.get("reference")
        prior = await db.subscription_requests.find_one({
            "reference": ref, "user_id": doc["user_id"], "payment_provider": "fedapay",
            "status": "pending", "payment_status": "pending", "activation_applied": {"$ne": True},
            **{k: doc[k] for k in ("plan_id", "amount_fcfa", "country", "requested_method", "payment_environment")},
        })
        if prior and hosted_url(prior.get("payment_url")):
            return key, {"payment_url": prior["payment_url"], "reference": ref, "plan": plan,
                         "payment_status": "pending", "payment_provider": "fedapay",
                         "environment": doc["payment_environment"]}
        raise HTTPException(409, {"code": "checkout_pending", "reference": ref}) from None
    return key, None

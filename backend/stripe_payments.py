"""Hosted Checkout for fixed-term EUR and XOF access. No card data reaches WinPulse."""
import asyncio
import logging
import os
import re
from datetime import datetime, timezone
from urllib.parse import urlparse

import stripe
from fastapi import HTTPException
from pymongo import ReturnDocument

SITE = "https://www.wnpulse.com/app/abonnement"
EVENTS = {"checkout.session.completed", "checkout.session.async_payment_succeeded",
          "checkout.session.async_payment_failed", "checkout.session.expired"}
log = logging.getLogger("uvicorn.error.winpulse.stripe")
log.setLevel(logging.INFO)
WEBHOOK_PATH = "/api/payments/stripe/webhook"


def environment():
    key = os.getenv("STRIPE_SECRET_KEY", "").strip()
    if not os.getenv("STRIPE_WEBHOOK_SECRET", "").strip().startswith("whsec_"):
        return None
    sandbox = os.getenv("STRIPE_SANDBOX", "").lower() == "true"
    if not sandbox and key.startswith(("rk_live_", "sk_live_")):
        return "live"
    if (key.startswith(("rk_test_", "sk_test_"))
            and sandbox
            and os.getenv("RAILWAY_ENVIRONMENT_NAME", "").lower() != "production"):
        return "test"
    return None


_merchant_ready = False


def available(country):
    # Merchant onboarding countries and customer billing countries differ.
    markets = {item.strip().upper()
               for key in ("STRIPE_EUROPE_COUNTRIES", "STRIPE_INTERNATIONAL_COUNTRIES", "STRIPE_AFRICA_COUNTRIES")
               for item in os.getenv(key, "").split(",")}
    mode = environment()
    return bool(country and country in markets and country not in {"RU", "BY", "UA", "BJ", "TG"}
                and mode and (mode == "test" or _merchant_ready))


def _client():
    if not environment():
        raise HTTPException(503, "Paiement Stripe indisponible.")
    return stripe.StripeClient(os.environ["STRIPE_SECRET_KEY"].strip(), max_network_retries=1)


async def check_configuration(host):
    """Check configuration at startup without creating a checkout or touching a customer.

    A restricted Checkout key may legitimately lack account or webhook-list
    access. Report this separately from a missing destination or invalid key.
    Never log Stripe responses, credentials, IDs or other sites' URLs.
    """
    global _merchant_ready
    _merchant_ready = False
    mode = environment()
    if not mode or not host:
        return
    client = _client()
    target = f"https://{host}{WEBHOOK_PATH}"

    async def account_state():
        account = (await client.v1.accounts.retrieve_current_async()).to_dict()
        country = str(account.get("country", ""))
        if not re.fullmatch("[A-Z]{2}", country):
            country = "unknown"
        cards = (account.get("capabilities") or {}).get("card_payments") == "active"
        # A match helps identify a key from a different site without logging
        # any account details. It is not proof of business eligibility.
        site = (account.get("business_profile") or {}).get("url") or ""
        profile = "unlisted"
        if site:
            profile = "match" if re.fullmatch(
                r"(?:https?://)?(?:www\.)?wnpulse\.com(?:/.*)?", site.strip(), re.I) else "different"
        charges = account.get("charges_enabled") is True
        return (f"country={country} charges={charges} cards={cards} winpulse_profile={profile}",
                charges and cards and profile == "match")

    async def destination_state():
        endpoints = await client.v1.webhook_endpoints.list_async({"limit": 100})
        page = endpoints.to_dict()
        matches = [row for row in page.get("data", []) if row.get("url") == target
                   and row.get("livemode") is (mode == "live")]
        if not matches:
            return "incomplete_list" if page.get("has_more") else "missing"
        active = [row for row in matches if row.get("status") == "enabled"]
        if not active:
            return "disabled"
        if len(active) != 1:
            return "ambiguous_destination"
        subscribed = set(active[0].get("enabled_events") or [])
        missing = set() if "*" in subscribed else EVENTS - subscribed
        if missing:
            return "missing_events=" + ",".join(sorted(missing))
        return "enabled destinations=1 events=complete", True

    async def inspect(read):
        try:
            result = await asyncio.wait_for(read(), timeout=10)
            return result if isinstance(result, tuple) else (result, False)
        except stripe.PermissionError:
            return "permission_denied", False
        except stripe.AuthenticationError:
            return "authentication_failed", False
        except Exception as exc:
            return type(exc).__name__, False

    (account, profile_ok), (destination, webhook_ok) = await asyncio.gather(
        inspect(account_state), inspect(destination_state))
    _merchant_ready = profile_ok and webhook_ok
    log.info("WinPulse Stripe preflight mode=%s account=%s webhook=%s ready=%s",
             mode, account, destination, _merchant_ready)


async def _call(operation):
    try:
        return (await asyncio.wait_for(operation, timeout=9)).to_dict()
    except (stripe.StripeError, asyncio.TimeoutError) as error:
        log.warning("Stripe request deferred (%s)", type(error).__name__)
        raise HTTPException(502, "Stripe est momentanément indisponible.") from None


async def create_checkout(db, user, plan, country, journey_id, reference):
    mode = environment()
    currency = plan["currency"]
    if not available(country) or currency not in {"EUR", "XOF"}:
        raise HTTPException(503, "Paiement Stripe indisponible.")
    now = datetime.now(timezone.utc)
    # Concurrent submits in a five-minute window reuse a single Checkout session.
    slot = f"stripe:{mode}:{user['id']}:{country}:{plan['id']}:{int(now.timestamp())//300}"
    req = await db.subscription_requests.find_one_and_update({"_id": slot}, {"$setOnInsert": {
        "reference": reference, "user_id": user["id"], "user_email": user["email"],
        "currency": currency, "country": country, "plan_name": plan["name"], "plan_id": plan["id"],
        **({"amount_fcfa": plan["amount_minor"]} if currency == "XOF" else {}),
        "amount_minor": plan["amount_minor"], "duration_days": plan["duration_days"],
        "duration_months": plan["duration_months"], "payment_provider": "stripe",
        "payment_environment": mode, "status": "pending", "payment_status": "creating",
        "created_at": now.isoformat(), **({"journey_id": journey_id} if journey_id else {}),
    }}, upsert=True, return_document=ReturnDocument.AFTER)
    if req["status"] != "pending" or req["currency"] != currency or req["amount_minor"] != plan["amount_minor"]:
        raise HTTPException(409, "Cette commande est déjà traitée ou a changé.")
    ref = req["reference"]
    site = SITE
    if mode == "test":
        origin = os.getenv("STRIPE_TEST_ORIGIN", "http://127.0.0.1:5193").rstrip("/")
        if not (re.fullmatch(r"https://[a-zA-Z0-9.-]+", origin) or
                re.fullmatch(r"http://(?:127[.]0[.]0[.]1|localhost):[0-9]+", origin)):
            raise HTTPException(503, "Adresse de test incorrecte.")
        site = origin + "/app/abonnement"
    params = {
        "mode": "payment", "customer_email": req["user_email"],
        # Keep direct card entry available even when Link is not eligible.
        # Checkout filters these methods using the account and session settings.
        "allowed_payment_method_types": ["card", "link"],
        # Local currency is offered by Stripe when eligible. Keep the order and
        # settlement checks in the original integration currency.
        "adaptive_pricing": {"enabled": True},
        "client_reference_id": ref,
        "metadata": {"winpulse_site": "wnpulse.com", "winpulse_reference": ref, "winpulse_plan": plan["id"],
                     "winpulse_user": str(user["id"]), "winpulse_country": country},
        "success_url": f"{site}?payment=return&reference={ref}",
        "cancel_url": f"{site}?payment=cancel&reference={ref}",
        "line_items": [{"quantity": 1, "price_data": {"currency": currency.lower(),
                        "unit_amount": plan["amount_minor"], "product_data": {"name": plan["name"]}}}],
    }
    session = await _call(_client().v1.checkout.sessions.create_async(
        params, options={"idempotency_key": f"winpulse:{slot}:{ref}"}))
    redirect = urlparse(session.get("url") or "")
    sid = session.get("id")
    if (redirect.scheme != "https" or redirect.netloc != "checkout.stripe.com"
            or not re.fullmatch(r"cs_[a-zA-Z0-9_]+", sid or "")
            or session.get("livemode") is not (mode == "live")):
        raise HTTPException(502, "Session de paiement invalide.")
    bound = await db.subscription_requests.update_one(
        {"_id": slot, "status": "pending", "stripe_session_id": {"$in": [None, sid]}},
        {"$set": {"stripe_session_id": sid, "payment_status": "open"}})
    if not bound.matched_count:
        raise HTTPException(409, "Commande déjà traitée.")
    return {"reference": ref, "payment_provider": "stripe", "payment_url": session["url"], "plan": plan}


def verify_event(raw_body, signature):
    if not signature:
        raise HTTPException(400, "Signature Stripe manquante.")
    mode = environment()
    if not mode:
        raise HTTPException(503, "Stripe indisponible.")
    try:
        event = stripe.Webhook.construct_event(raw_body, signature or "",
            os.environ["STRIPE_WEBHOOK_SECRET"].strip()).to_dict()
    except (ValueError, stripe.SignatureVerificationError, KeyError, TypeError):
        raise HTTPException(400, "Notification Stripe invalide.") from None
    if event.get("livemode") is not (mode == "live"):
        raise HTTPException(400, "Environnement Stripe incorrect.")
    log.info("WinPulse Stripe webhook signature verified mode=%s", mode)
    if event.get("type") not in EVENTS:
        return None
    session = (event.get("data") or {}).get("object") or {}
    meta = session.get("metadata") or {}
    # Stripe sends account-wide events to the destination, including other sites.
    if meta.get("winpulse_site") != "wnpulse.com":
        return None
    if (session.get("object") != "checkout.session"
            or not re.fullmatch(r"cs_[a-zA-Z0-9_]+", session.get("id") or "")
            or not re.fullmatch(r"PE-[A-F0-9]{8}", meta.get("winpulse_reference") or "")
            or meta["winpulse_reference"] != session.get("client_reference_id")):
        raise HTTPException(400, "Session de paiement invalide.")
    return session["id"]


async def reconcile(db, req, plans, expiry, send_email):
    """Both the signed webhook and authenticated return use the same authoritative read."""
    mode = environment()
    if not mode or req.get("payment_provider") != "stripe" or req.get("payment_environment") != mode:
        raise HTTPException(409, "Environnement de paiement incorrect.")
    if req.get("status") != "pending":
        return req
    sid = req.get("stripe_session_id")
    if not sid:
        return req
    session = await _call(_client().v1.checkout.sessions.retrieve_async(
        sid, params={"expand": ["payment_intent.latest_charge"]}))
    plan = next((p for p in plans if p["id"] == req["plan_id"]), None)
    meta = session.get("metadata") or {}
    ref = req["reference"]
    if (not plan or session.get("id") != sid or session.get("mode") != "payment"
            or session.get("livemode") is not (mode == "live")
            or meta.get("winpulse_site") != "wnpulse.com"
            or session.get("client_reference_id") != ref or meta.get("winpulse_reference") != ref
            or meta.get("winpulse_user") != str(req["user_id"]) or meta.get("winpulse_plan") != plan["id"]
            or plan["currency"] not in {"EUR", "XOF"} or req.get("currency") != plan["currency"]
            or session.get("currency") != plan["currency"].lower()
            or session.get("amount_total") != plan["amount_minor"]
            or any(req.get(k) != plan[k] for k in ("amount_minor", "duration_days", "duration_months"))):
        raise HTTPException(409, "Commande Stripe incohérente.")
    if session.get("status") == "expired":
        await db.subscription_requests.update_one({"_id": req["_id"], "status": "pending"},
            {"$set": {"status": "rejected", "payment_status": "expired"}})
        return await db.subscription_requests.find_one({"_id": req["_id"]})
    if session.get("payment_status") != "paid" or session.get("status") != "complete":
        return req
    intent = session.get("payment_intent")
    charge = intent.get("latest_charge") if isinstance(intent, dict) else None
    if (not isinstance(charge, dict) or intent.get("status") != "succeeded"
            or intent.get("currency") != plan["currency"].lower() or intent.get("amount_received") != plan["amount_minor"]
            or charge.get("paid") is not True or charge.get("amount_refunded") != 0
            or charge.get("disputed") is not False):
        raise HTTPException(409, "Règlement Stripe non confirmé.")
    # Atomically record the grant on the user alongside the new expiry. A retry
    # after a process restart or concurrent return cannot extend the same payment twice.
    marker = "stripe_grants." + sid
    for _ in range(4):
        user = await db.users.find_one({"id": req["user_id"]}, {"subscription_expires_at": 1, marker: 1})
        if not user:
            raise HTTPException(404, "Compte introuvable.")
        until = user.get("stripe_grants", {}).get(sid)
        if until:
            break
        until = expiry(user, plan["duration_days"], plan["duration_months"])
        applied = await db.users.update_one({"_id": user["_id"], marker: {"$exists": False},
            "subscription_expires_at": user.get("subscription_expires_at")},
            {"$set": {"subscription": "pro", "subscription_expires_at": until, marker: until}})
        if applied.modified_count:
            break
    else:
        raise HTTPException(503, "Activation à réessayer.")
    now = datetime.now(timezone.utc).isoformat()
    presentment = session.get("presentment_details") or intent.get("presentment_details") or {}
    paid_local = {}
    if (isinstance(presentment, dict) and isinstance(presentment.get("presentment_amount"), int)
            and re.fullmatch("[a-z]{3}", str(presentment.get("presentment_currency")))):
        paid_local = {"presentment_amount": presentment["presentment_amount"],
                      "presentment_currency": presentment["presentment_currency"].upper()}
    result = await db.subscription_requests.update_one(
        {"_id": req["_id"], "status": "pending", "activation_applied": {"$ne": True}},
        {"$set": {"status": "approved", "payment_status": "approved", "stripe_verified_at": now, **paid_local,
                  "stripe_payment_intent": intent["id"], "paid_at": now, "approved_at": now,
                  "activation_applied": True, "activation_expires_at": until}})
    if result.modified_count and mode == "live":
        await send_email(req["user_email"], plan["name"], until)
    return await db.subscription_requests.find_one({"_id": req["_id"]})

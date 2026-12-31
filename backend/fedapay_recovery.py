"""Recheck recent unfinished checkouts without relying on a browser or webhook."""
import asyncio
import logging
from datetime import datetime, timedelta, timezone

log = logging.getLogger("uvicorn.error")
BATCH_SIZE = 15
TERMINAL = ("refunded", "reversed", "chargeback", "declined", "cancelled", "canceled", "failed", "expired")


def _senegal_diagnostic(tx):
    """Report only fixed categories from the verified transaction, never customer data."""
    mode = str(tx.get("mode") or "").lower().strip()
    selected = "free_sn" if mode == "free_sn" else ("other" if mode else "unset")
    code = str(tx.get("last_error_code") or "").lower().strip()
    issue = "other" if code else "none"
    for label, terms in (
        ("funds", ("insufficient", "balance", "funds", "solde")),
        ("phone", ("phone", "msisdn", "subscriber")),
        ("availability", ("unavailable", "disabled", "maintenance", "unsupported")),
        ("timeout", ("timeout", "expired")),
        ("cancel", ("cancel", "declined", "rejected")),
        ("limit", ("limit", "threshold")),
        ("operator", ("operator", "network", "provider")),
    ):
        if any(term in code for term in terms):
            issue = label
            break
    return selected, bool(tx.get("payment_method_id")), issue


async def reconcile(db, environment, retrieve, activate, reference_of):
    now = datetime.now(timezone.utc)
    eligible = {
        "payment_provider": "fedapay",
        "payment_environment": environment,
        "status": {"$in": ["pending", "processing"]},
        "activation_applied": {"$ne": True},
        # A canceled/declined FedaPay collection can be retried on the hosted
        # page before expiry. Recheck those SN links as well, never re-initiate.
        "$and": [{"$or": [
            {"payment_status": {"$nin": list(TERMINAL)}},
            {"country": "SN", "requested_method": "free_sn",
             "payment_status": {"$in": ["canceled", "cancelled", "declined"]},
             "created_at": {"$gte": (now - timedelta(hours=24)).isoformat()}},
        ]}],
        "fedapay_transaction_id": {"$exists": True, "$nin": [None, ""]},
        "created_at": {"$gte": (now - timedelta(days=7)).isoformat(),
                       "$lte": (now - timedelta(seconds=45)).isoformat()},
        "$or": [{"recheck_at": {"$exists": False}}, {"recheck_at": {"$lte": now.isoformat()}}],
    }
    fields = {"reference": 1, "fedapay_transaction_id": 1, "created_at": 1, "user_id": 1,
              "user_email": 1, "plan_id": 1, "recheck_at": 1, "payment_status": 1,
              "country": 1, "requested_method": 1}
    requests = db.subscription_requests
    rows = await requests.find(eligible, fields).sort(
        [("recheck_at", 1), ("created_at", -1)]
    ).limit(BATCH_SIZE).to_list(length=BATCH_SIZE)
    for row in rows:
        ref = row["reference"]
        try:
            # Reserve before I/O, so a failed read or a restart cannot starve the queue.
            age = now - datetime.fromisoformat(row["created_at"].replace("Z", "+00:00"))
            delay = 2 if age < timedelta(minutes=30) else 15 if age < timedelta(hours=6) else 180
            if row.get("payment_status") in TERMINAL:
                delay = max(delay, 30)
            claim = await requests.update_one(
                {**eligible, "_id": row["_id"]},
                {"$set": {"recheck_at": (now + timedelta(minutes=delay)).isoformat()}},
            )
            if not claim.modified_count:
                continue
            tx_id = row["fedapay_transaction_id"]
            tx = await asyncio.wait_for(retrieve(tx_id), timeout=12)
            if str(tx.get("id")) != str(tx_id) or reference_of(tx) != ref:
                log.warning("FedaPay recovery ref=%s transaction mismatch", ref)
                continue
            status = str(tx.get("status") or "").strip().lower()
            if row.get("country") == "SN" and row.get("requested_method") == "free_sn":
                selected, has_method, issue = _senegal_diagnostic(tx)
                log.info("FedaPay SN verified state=%s mode=%s has_method=%s issue=%s",
                         status if status in (*TERMINAL, "approved", "pending", "transferred") else "other",
                         selected, has_method, issue)
            if not row.get("recheck_at") and status != "approved":
                log.info("FedaPay recovery ref=%s initial status=%s", ref, status[:32])
            if status == "approved":
                # All paths share the same verification and one-time expiry reservation.
                await activate(tx)
                receipt = await requests.find_one(
                    {"_id": row["_id"], "activation_applied": True, "status": "approved",
                     "payment_status": "approved", "fedapay_verified_at": {"$ne": None}},
                    {"activation_expires_at": 1, "paid_at": 1, "amount_fcfa": 1},
                )
                account = await db.users.find_one({"id": row["user_id"]},
                                                  {"email": 1, "subscription": 1, "subscription_expires_at": 1})
                expiry = (account or {}).get("subscription_expires_at")
                if not receipt or not expiry or account.get("subscription") != "pro" or expiry < receipt["activation_expires_at"]:
                    log.error("FedaPay recovery ref=%s activation readback failed", ref)
                    continue
                log.info("FedaPay recovery ref=%s verified plan=%s amount_xof=%s paid_at=%s expires=%s account_matches=%s",
                         ref, row["plan_id"], receipt["amount_fcfa"], receipt["paid_at"], expiry,
                         bool(row.get("user_email")) and account.get("email") == row["user_email"])
            elif status in TERMINAL:
                await requests.update_one(
                    {"_id": row["_id"], "status": "pending", "activation_applied": {"$ne": True},
                     "payment_status": {"$ne": "approved"}},
                    {"$set": {"payment_status": status, "payment_status_checked_at": now.isoformat()}},
                )
            elif status != "pending":
                log.warning("FedaPay recovery ref=%s unresolved status=%s", ref, status[:32])
        except Exception as exc:
            # Never include the API response, credentials or customer details in logs.
            log.warning("FedaPay recovery ref=%s retry after %s (%s)", ref, type(exc).__name__,
                        getattr(exc, "status_code", "local"))

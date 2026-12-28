"""Small pure helpers for first-party journey and public results measurement."""
import hashlib
import math
import re

JOURNEY_EVENTS = ("visit", "free_pick", "signup", "return", "telegram", "pro")
JOURNEY_SOURCES = ("direct", "telegram", "facebook", "fb_analysis", "fb_pro", "instagram", "tiktok", "campaign")


def journey_key(token):
    if not isinstance(token, str) or not re.fullmatch(r"[0-9a-f]{32}", token):
        return None
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def summarize_journeys(journeys, requests, now, parse_date):
    by_id = {row["_id"]: row for row in journeys}
    result = {}
    for row in by_id.values():
        source = row.get("source")
        source = source if source in JOURNEY_SOURCES else "direct"
        data = result.setdefault(source, {"visits": 0, "free_pick": 0, "telegram": 0, "pro": 0,
                                           "signup": 0, "return": 0, "checkout": 0, "paid": 0})
        data["visits"] += 1
        events = row.get("events") or []
        for name in ("free_pick", "signup", "telegram", "pro"):
            data[name] += int(name in events)
        data["return"] += int("signup" in events and "return" in events)
    checkout, paid = set(), set()
    for row in requests:
        key = row.get("journey_id")
        visit = by_id.get(key)
        created = parse_date(row.get("created_at"))
        started = parse_date(visit.get("started_at")) if visit else None
        if not started or not created or not started <= created <= now:
            continue
        user = str(row.get("user_id") or "")
        env = str(row.get("payment_environment") or "").lower()
        if not user or user.startswith("health-") or row.get("health_monitor_run_id") or env in {"sandbox", "test"}:
            continue
        checkout.add(key)
        confirmed = _valid_payment_date(row, parse_date)
        if confirmed and created <= confirmed <= now:
            paid.add(key)
    for name, keys in (("checkout", checkout), ("paid", paid)):
        for key in keys:
            source = by_id[key].get("source")
            result[source if source in JOURNEY_SOURCES else "direct"][name] += 1
    return {"sources": result, "totals": {k: sum(v[k] for v in result.values())
        for k in ("visits", "free_pick", "signup", "return", "telegram", "pro", "checkout", "paid")}}


def record_published_roi(bucket, result, odds):
    try:
        price = float(odds)
    except (TypeError, ValueError, OverflowError):
        return
    if result not in ("won", "lost") or not math.isfinite(price) or price <= 1:
        return
    bucket["priced"] = bucket.get("priced", 0) + 1
    bucket["net"] = bucket.get("net", 0.0) + (price - 1 if result == "won" else -1)


def published_roi(bucket):
    priced = bucket.get("priced", 0)
    return {"roi_sample": priced,
            "roi_percent": round(100 * bucket.get("net", 0.0) / priced, 2) if priced else None}


def football_total_band(row):
    """Classify an archived full-match 2.5 selection without guessing."""
    if row.get("market") != "totals":
        return None
    raw = str(row.get("pick_raw") or "").strip().lower()
    point = row.get("pick_point")
    if raw in {"over", "under"} and point is not None:
        return raw if str(point).strip() in {"2.5", "2,5"} else None
    label = str(row.get("pick") or "").strip().lower().replace("\u00a0", " ")
    match = re.fullmatch(r"(over|under|plus de|moins de)\s+2[.,]5(?:\s+(?:goals?|buts?))?", label)
    if not match:
        return None
    return "over" if match[1] in {"over", "plus de"} else "under"

def _valid_payment_date(row, parse_date):
    env = str(row.get("payment_environment") or "").lower()
    if (row.get("health_monitor_run_id") or str(row.get("user_id") or "").startswith("health-")
            or env in ("sandbox", "test") or row.get("status") != "approved"
            or str(row.get("payment_status") or "").lower() in
            {"refunded", "reversed", "chargeback", "canceled", "cancelled", "declined", "failed"}):
        return None
    provider = row.get("payment_provider")
    if provider == "stripe":
        if env == "live" and row.get("activation_applied") is True and row.get("payment_status") == "approved":
            return parse_date(row.get("stripe_verified_at"))
        return None
    if provider == "manual_wero":
        if row.get("activation_applied") is True and row.get("payment_status") == "approved":
            return parse_date(row.get("wero_verified_at"))
        return None
    if provider in {"manual_momo", "manual_legacy"} or (
        provider == "fedapay" and env == "live" and row.get("activation_applied") is True
        and row.get("fedapay_verified_at")
    ):
        return parse_date(row.get("paid_at")) or parse_date(row.get("approved_at"))
    return None


def buyer_cohorts(journeys, history, now, parse_date):
    """First confirmed, non-refunded purchase per account, including prior unattributed orders."""
    visits = {row["_id"]: row for row in journeys}
    earliest, purchases, repeats = {}, {}, {}
    counts = {}
    for row in history:
        user = row.get("user_id")
        stamp = _valid_payment_date(row, parse_date)
        if not user or not stamp or stamp > now:
            continue
        order = (stamp, str(row.get("_id") or ""))
        purchases.setdefault(user, set()).add(str(row.get("reference") or row.get("_id") or stamp))
        if user not in earliest or order < earliest[user][0]:
            earliest[user] = (order, row)
    for user, ((stamp, _), row) in earliest.items():
        visit = visits.get(row.get("journey_id"))
        start = parse_date(visit.get("started_at")) if visit else None
        created = parse_date(row.get("created_at"))
        if start and created and start <= created <= stamp:
            source = visit.get("source") if visit.get("source") in JOURNEY_SOURCES else "direct"
            counts[source] = counts.get(source, 0) + 1
            if len(purchases[user]) > 1:
                repeats[source] = repeats.get(source, 0) + 1
    return counts, repeats


def first_buyers(journeys, history, now, parse_date):
    return buyer_cohorts(journeys, history, now, parse_date)[0]

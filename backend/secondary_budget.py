"""One rolling Odds-API.io allowance shared by all workers and endpoints."""
import logging
import re
import time
from email.utils import parsedate_to_datetime

from pymongo.errors import DuplicateKeyError

log = logging.getLogger("winpulse.secondary_budget")
KEY = "odds_api_io_window_v1"
# Keep headroom under 100/hour and 500/day, including around midnight.
# A catalogue burst must leave room for results and near-kickoff recovery.
LIMITS = {"catalogue": (60, 324), "repair": (8, 60), "results": (27, 96)}
TOTAL = (95, 480)


class Deferred(Exception):
    """No provider call was made."""


def available(calls, purpose, now):
    hourly, daily = LIMITS[purpose]
    own = [t for t, kind in calls if kind == purpose]
    return (len(calls) < TOTAL[1] and len(own) < daily
            and sum(t > now - 3600 for t, _ in calls) < TOTAL[0]
            and sum(t > now - 3600 for t in own) < hourly)


async def reserve(db, purpose):
    """A failed request still counts. Deny when the shared ledger is unavailable."""
    if db is None:
        raise Deferred("missing ledger")
    collection = db.scores_cache
    for _ in range(8):
        doc = await collection.find_one({"_id": KEY}) or {}
        now = time.time()
        if doc.get("retry_at", 0) > now:
            raise Deferred("provider cooldown")
        calls = [row for row in doc.get("calls", []) if row[0] > now - 86400]
        if not available(calls, purpose, now):
            raise Deferred("rolling limit")
        try:
            result = await collection.update_one(
                {"_id": KEY, "revision": doc.get("revision", 0)},
                {"$inc": {"revision": 1}, "$set": {"calls": calls + [[now, purpose]]}},
                upsert=not doc)
        except DuplicateKeyError:
            continue
        if result.matched_count or result.upserted_id:
            return
    raise Deferred("busy ledger")


def retry_delay(response, now):
    value = response.headers.get("retry-after", "").strip()
    if value.isdigit():
        return max(1, int(value))
    if value:
        try:
            return max(1, parsedate_to_datetime(value).timestamp() - now)
        except (ValueError, TypeError, OverflowError):
            pass
    # Free accounts can return the reset countdown in the JSON error only.
    match = re.search(r"resets in (?:(\d+) hours?(?: and |, )?)?(?:(\d+) minutes?(?: and |, )?)?(\d+) seconds?",
                      response.text[:500], re.I)
    if match:
        hours, minutes, seconds = (int(n or 0) for n in match.groups())
        return hours * 3600 + minutes * 60 + seconds + 2
    return 3600 if response.status_code == 429 else 60


async def get(db, client, url, *, params, purpose):
    try:
        await reserve(db, purpose)
    except Deferred:
        raise
    except Exception as exc:
        log.warning("Secondary ledger unavailable (%s)", type(exc).__name__)
        raise Deferred("ledger unavailable") from None
    response = await client.get(url, params=params)
    if response.status_code in (401, 429, 503):
        now = time.time()
        delay = 21600 if response.status_code == 401 else retry_delay(response, now)
        await db.scores_cache.update_one({"_id": KEY}, {
            "$max": {"retry_at": now + delay}, "$inc": {"revision": 1},
            "$set": {"last_http_status": response.status_code}})
        log.warning("Odds-API.io HTTP %d, shared pause for %ds", response.status_code, delay)
    return response

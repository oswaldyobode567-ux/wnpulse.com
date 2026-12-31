"""Lossless storage for temporary supplemental odds. Never touches forecasts."""
import asyncio
import zlib
from datetime import datetime, timezone, timedelta

from bson import BSON
from pymongo import UpdateOne

_LIMIT = 4 * 1024 * 1024


def unpack_quotes(value):
    if isinstance(value, dict):
        return value
    if not isinstance(value, bytes):
        return None
    decoder = zlib.decompressobj()
    raw = decoder.decompress(value, _LIMIT + 1)
    if len(raw) > _LIMIT or not decoder.eof or decoder.unused_data:
        raise ValueError("Invalid compressed quote")
    return BSON(raw).decode()


def pack_quotes(value):
    raw = BSON.encode(value)
    if not 1024 <= len(raw) <= _LIMIT:
        return value
    packed = zlib.compress(raw, 3)
    if len(packed) >= len(raw) or BSON.encode(unpack_quotes(packed)) != raw:
        return value
    return packed


def _updates(rows):
    updates = []
    for row in rows:
        key = row["_id"]
        data = row.get("data")
        if not key.startswith("extra_odds:") or not isinstance(data, dict) or key != "extra_odds:" + str(data.get("id")):
            continue
        packed = pack_quotes(data)
        if isinstance(packed, bytes):
            updates.append(UpdateOne({"_id":key, "fetched_at":row["fetched_at"], "data":{"$type":"object"}},
                                     {"$set":{"data":packed}}))
    return updates


async def compact_batch(db, cursor):
    """One indexed page per tick. Ignore recent quotes and stop at end of range."""
    cutoff = (datetime.now(timezone.utc)-timedelta(days=2)).isoformat()
    query = {"_id":{"$gt":cursor, "$lt":"extra_odds;"}, "data":{"$type":"object"}, "fetched_at":{"$lt":cutoff}}
    rows = await db.scores_cache.find(query, {"data":1,"fetched_at":1}).sort("_id",1).limit(24).to_list(length=24)
    eligible = [r for r in rows if isinstance(r.get("fetched_at"),str) and r["fetched_at"] < cutoff]
    updates = await asyncio.to_thread(_updates, eligible)
    if updates:
        await db.scores_cache.bulk_write(updates, ordered=False)
    return rows[-1]["_id"] if len(rows)==24 else None


async def expire_supplemental_quotes(db, now):
    """These prices are valid for 6 hours. Allow 72 hours and respect any newer retry."""
    import re
    cutoff = (now.astimezone(timezone.utc) - timedelta(days=3)).isoformat()
    # Only the supplemental event cache uses these IDs. Exclude quotas, scores,
    # rotation cursors, snapshots and malformed dates. Recheck on every write.
    stamp = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)$")
    old = {"$regex": stamp, "$lt": cutoff}
    expired = {"$or": [
        {"fetched_at": old, "retry_at": {"$exists": False}},
        {"retry_at": old, "fetched_at": {"$exists": False}},
        {"fetched_at": old, "retry_at": old},
    ]}
    cursor = "extra_odds:"
    removed = 0
    for _ in range(150):
        query = {"_id": {"$gt": cursor, "$lt": "extra_odds;", "$regex": r"^extra_odds:[a-f0-9]{32}$"}, **expired}
        rows = await db.scores_cache.find(query, {"_id": 1}).sort("_id", 1).limit(100).to_list(length=100)
        if not rows:
            break
        ids = [row["_id"] for row in rows]
        result = await db.scores_cache.delete_many({"_id": {"$in": ids}, **expired})
        removed += result.deleted_count
        if len(rows) < 100:
            break
        cursor = ids[-1]
        await asyncio.sleep(.4)
    return removed

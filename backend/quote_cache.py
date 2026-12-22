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

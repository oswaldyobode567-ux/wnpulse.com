"""Lossless compaction of cold market snapshots. The forecast ledger stays untouched."""
import asyncio
import logging
from datetime import datetime, timedelta, timezone

from bson import BSON
from pymongo import UpdateOne
from quote_cache import pack_quotes, unpack_quotes

log = logging.getLogger("uvicorn.error")
_FIELD = "market_analysis_snapshot"
_CODEC = "bson_zlib_v1"


def read_snapshot(snapshot):
    if not isinstance(snapshot, dict) or _CODEC not in snapshot:
        return snapshot
    value = unpack_quotes(snapshot[_CODEC])
    if not isinstance(value, dict) or value.get("captured_at") != snapshot.get("captured_at"):
        raise ValueError("Invalid archive")
    if "commence_time" in snapshot and value.get("commence_time") != snapshot["commence_time"]:
        raise ValueError("Invalid archive kickoff")
    return value


def compact_snapshot(snapshot):
    if not isinstance(snapshot, dict) or _CODEC in snapshot:
        return snapshot
    packed = pack_quotes(snapshot)
    if not isinstance(packed, bytes):
        return snapshot
    stored = {"captured_at": snapshot["captured_at"], "commence_time": snapshot["commence_time"],
              _CODEC: packed}
    # Check the on-disk representation through the same reader as the match page.
    raw = BSON.encode(snapshot)
    encoded = BSON.encode(stored)
    if len(encoded) < len(raw) and BSON.encode(read_snapshot(encoded.decode())) == raw:
        return stored
    return snapshot


def archive_updates(rows, cutoff):
    operations = []
    for row in rows:
        snapshot = row.get(_FIELD)
        if not isinstance(snapshot, dict) or _CODEC in snapshot:
            continue
        try:
            kickoff = datetime.fromisoformat(snapshot["commence_time"].replace("Z", "+00:00"))
            captured = datetime.fromisoformat(snapshot["captured_at"].replace("Z", "+00:00"))
            if not captured < kickoff < cutoff:
                continue
            stored = compact_snapshot(snapshot)
        except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
            continue
        if stored is snapshot:
            continue
        # The publisher replaces a snapshot as a whole with a strictly newer timestamp.
        operations.append(UpdateOne(
            {"_id": row["_id"], _FIELD+".captured_at": snapshot["captured_at"],
             _FIELD+".commence_time": snapshot["commence_time"], _FIELD+"."+_CODEC: {"$exists": False}},
            {"$set": {_FIELD: stored}},
        ))
    return operations


async def compact_archives(db, now):
    cutoff = now.astimezone(timezone.utc) - timedelta(days=1)
    collection = db.official_prediction_registry
    query = {_FIELD+".commence_time": {"$lt": cutoff.isoformat()},
             _FIELD+".captured_at": {"$exists": True}, _FIELD+"."+_CODEC: {"$exists": False}}
    changed = 0
    # Short _id-ordered reads and guarded writes allow safe interruption/retry.
    for batch in range(160):
        rows = await collection.find(query, {_FIELD: 1}).sort("_id", 1).limit(80).to_list(length=80)
        if not rows:
            break
        updates = await asyncio.to_thread(archive_updates, rows, cutoff)
        if updates:
            result = await collection.bulk_write(updates, ordered=False)
            changed += result.modified_count
        if batch % 12 == 0:
            log.info("Storage audit compressed snapshots=%d in progress", changed)
        if len(rows) < 80:
            break
        query["_id"] = {"$gt": rows[-1]["_id"]}
        await asyncio.sleep(.35)
    log.info("Storage audit compressed snapshots=%d complete", changed)
    return changed

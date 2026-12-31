"""Coalesce experimental prematch records away from the catalogue response path."""
import asyncio
import logging
from datetime import datetime, timezone

from pymongo import UpdateOne

log = logging.getLogger("uvicorn.error")


class ShadowArchive:
    def __init__(self):
        self.pending = {}
        self.saved = {}
        self.task = None

    def submit(self, collection, records):
        now = datetime.now(timezone.utc).isoformat()
        self.saved = {key: start for key, start in self.saved.items() if start > now}
        for key, row in records.items():
            if key not in self.saved and key not in self.pending:
                if len(self.pending) >= 5000:
                    log.warning("Experimental archive queue full")
                    break
                self.pending[key] = row
        if self.pending and (not self.task or self.task.done()):
            self.task = asyncio.create_task(self._flush(collection))

    async def _flush(self, collection):
        failures = 0
        while self.pending:
            keys = list(self.pending)[:64]
            operations = [UpdateOne({"_id": key}, {"$setOnInsert": self.pending[key]}, upsert=True)
                          for key in keys]
            try:
                await asyncio.wait_for(collection.bulk_write(operations, ordered=False), timeout=30)
            except Exception as exc:
                failures += 1
                log.warning("Experimental archive batch deferred (%s), queued=%d",
                            type(exc).__name__, len(self.pending))
                if failures >= 3:
                    return  # retain first captures for the next catalogue update
                await asyncio.sleep(failures * 3)
                continue
            failures = 0
            for key in keys:
                self.saved[key] = self.pending.pop(key)["commence_time"]
            await asyncio.sleep(.2)

    async def stop(self):
        if self.task and not self.task.done():
            try:
                await asyncio.wait_for(self.task, timeout=5)
            except asyncio.TimeoutError:
                log.warning("Experimental archive interrupted at shutdown, queued=%d", len(self.pending))

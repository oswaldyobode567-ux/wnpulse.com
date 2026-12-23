"""Bound expensive work per API worker. No user or session cache."""
import asyncio
import gzip
import time
from concurrent.futures import ThreadPoolExecutor

from fastapi import HTTPException, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse


class PasswordWorkers:
    def __init__(self, workers=2, timeout=1.5):
        self.slots = asyncio.Semaphore(workers)
        self.pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="password")
        self.timeout = timeout

    async def __call__(self, operation, *args):
        try:
            await asyncio.wait_for(self.slots.acquire(), timeout=self.timeout)
        except asyncio.TimeoutError:
            raise HTTPException(503, "AUTH_BUSY", headers={"Retry-After": "3"}) from None
        try:
            work = asyncio.get_running_loop().run_in_executor(self.pool, operation, *args)
        except BaseException:
            self.slots.release()
            raise
        # A disconnect does not cancel a running bcrypt operation.
        work.add_done_callback(lambda future: self.slots.release())
        return await asyncio.shield(work)


password_work = PasswordWorkers()


def _encode(render):
    body = JSONResponse(jsonable_encoder(render())).body
    return body, gzip.compress(body, compresslevel=3, mtime=0)


class CompactCatalogue:
    """One audience per instance. Accept only the shared, non-personalised view."""

    def __init__(self, ttl=5):
        self.lock = asyncio.Lock()
        self.ttl = ttl
        self.entry = None

    async def response(self, version, manifest, render, accept_encoding):
        async with self.lock:
            now = time.monotonic()
            if (version and self.entry and self.entry[0] == version
                    and self.entry[1] is manifest and self.entry[2] > now):
                pair = self.entry[3]
            else:
                pair = await asyncio.to_thread(_encode, render)
                self.entry = (version, manifest, now + self.ttl, pair)
        headers = {"Cache-Control": "private, no-store", "Vary": "Accept-Encoding, Authorization"}
        # Other encodings and weighted requests go through normal middleware.
        if "gzip" in (item.strip().lower() for item in accept_encoding.split(",")):
            headers["Content-Encoding"] = "gzip"
            return Response(pair[1], media_type="application/json", headers=headers)
        return Response(pair[0], media_type="application/json", headers=headers)


class PublicReads:
    """Coalesce identical public reads. Never put credentials or user views here."""

    def __init__(self, capacity=64, concurrency=4):
        self.capacity = capacity
        self.slots = asyncio.Semaphore(concurrency)
        self.results = {}
        self.tasks = {}

    async def get(self, key, ttl, loader, *, stale_seconds=0):
        entry = self.results.get(key)
        if entry and time.monotonic() < entry[0]:
            return entry[1]
        if key not in self.tasks:
            if len(self.tasks) >= self.capacity:
                raise HTTPException(503, "BUSY", headers={"Retry-After": "5"})

            async def load():
                try:
                    async with self.slots:
                        result = await loader()
                    if len(self.results) >= self.capacity and key not in self.results:
                        self.results.pop(next(iter(self.results)))
                    self.results[key] = (time.monotonic() + ttl, result)
                    return result
                finally:
                    self.tasks.pop(key, None)

            task = asyncio.create_task(load())
            task.add_done_callback(lambda t: None if t.cancelled() else t.exception())
            self.tasks[key] = task
        # Only opt-in historical reads may reuse an expired result during refresh.
        if stale_seconds > 0 and entry and time.monotonic() < entry[0] + stale_seconds:
            return entry[1]
        return await asyncio.shield(self.tasks[key])

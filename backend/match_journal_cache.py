"""One publisher per API process. Only the public default page survives restarts."""
import asyncio
import logging
import time
from datetime import datetime, timezone

log = logging.getLogger("winpulse.results")


class MatchJournalCache:
    def __init__(self, build, storage, policy, *, max_age=300):
        self.build = build
        self.storage = storage
        self.policy = policy
        self.max_age = max_age
        self.key = "winning_results:" + policy
        self.page = self.snapshot = None
        self.full_snapshot = False
        self.expires = 0
        self.ready = asyncio.Event()
        self.worker = None

    def start(self):
        if not self.worker or self.worker.done():
            self.worker = asyncio.create_task(self._run())

    async def read(self, default_page):
        self.start()
        deadline = time.monotonic() + 15
        while True:
            if time.monotonic() < self.expires:
                value = self.page if default_page else self.snapshot
                if value is not None:
                    return value
            # Readers never cancel a refresh or start a competing archive scan.
            signal = self.ready
            await asyncio.wait_for(signal.wait(), timeout=deadline - time.monotonic())

    def _publish(self, page, snapshot, remaining):
        self.page, self.snapshot = page, snapshot
        self.full_snapshot = snapshot is not None and page["history_scope"] == "full"
        self.expires = time.monotonic() + remaining
        self._wake_readers()

    def _wake_readers(self):
        self.ready.set()
        self.ready = asyncio.Event()

    async def _restore(self):
        try:
            row = await asyncio.wait_for(self.storage.find_one({"_id": self.key}), timeout=2)
            if row and row["page"]["track_policy"] == self.policy:
                age = (datetime.now(timezone.utc) - datetime.fromisoformat(row["saved_at"])).total_seconds()
                if 0 <= age < self.max_age:
                    self._publish(row["page"], None, self.max_age - age)
        except Exception as exc:
            log.warning("Results restore unavailable (%s)", type(exc).__name__)

    async def _refresh(self):
        snapshot, page = await self.build()
        if page["history_scope"] == "recent_matches":
            # Never replace a fresh complete history with a partially graded batch.
            if not self.page or self.page["history_scope"] != "full" or time.monotonic() >= self.expires:
                self._publish(page, snapshot, self.max_age)
            elif not self.full_snapshot:
                # A restored page has no searchable rows. Serve the contiguous
                # recent snapshot to filters without extending the page's TTL.
                self.snapshot = snapshot
                self._wake_readers()
            return 2
        self._publish(page, snapshot, self.max_age)
        try:
            saved = datetime.now(timezone.utc).isoformat()
            await asyncio.wait_for(self.storage.update_one(
                {"_id": self.key}, {"$set": {"page": page, "saved_at": saved}}, upsert=True
            ), timeout=3)
        except Exception as exc:
            log.warning("Results checkpoint unavailable (%s)", type(exc).__name__)
        return 45

    async def _run(self):
        await self._restore()
        while True:
            try:
                delay = await self._refresh()
            except Exception as exc:
                log.warning("Results refresh deferred (%s)", type(exc).__name__)
                delay = 8
            await asyncio.sleep(delay)

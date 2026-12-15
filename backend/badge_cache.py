"""Bounded in-process cache for identification badges served by the existing image proxy."""
import asyncio
import re
import time
from collections import OrderedDict

import httpx

BADGE_SOURCE = re.compile(
    r"https://(?:media(?:-1)?\.api-sports\.io/(?:[a-z-]+/)?teams/[0-9]+\.png|"
    r"crests\.football-data\.org/[a-zA-Z0-9_-]+\.png)"
)
MAX_IMAGE_BYTES = 500_000
MAX_CACHE_BYTES = 12_000_000
TTL = 86400
PNG = b"\x89PNG\r\n\x1a\n"


class BadgeCache:
    def __init__(self):
        self.entries = OrderedDict()
        self.size = 0
        self.pending = {}
        self.limit = asyncio.Semaphore(6)

    async def get(self, source):
        if not BADGE_SOURCE.fullmatch(source):
            return None
        cached = self.entries.get(source)
        if cached:
            expires, image = cached
            if expires > time.monotonic():
                self.entries.move_to_end(source)
                return image
            self.entries.pop(source)
            self.size -= len(image)
        task = self.pending.get(source)
        if task is None:
            if len(self.pending) >= 32:
                return None
            task = asyncio.create_task(self._download(source))
            self.pending[source] = task
            task.add_done_callback(lambda _: self.pending.pop(source, None))
        return await asyncio.shield(task)

    async def _download(self, source):
        data = bytearray()
        try:
            async with self.limit:
                async with httpx.AsyncClient(timeout=3, follow_redirects=False) as client:
                    async with client.stream("GET", source) as upstream:
                        if upstream.status_code != 200:
                            return None
                        async for chunk in upstream.aiter_bytes():
                            if len(data) + len(chunk) > MAX_IMAGE_BYTES:
                                return None
                            data.extend(chunk)
        except httpx.HTTPError:
            return None
        if not data.startswith(PNG):
            return None
        image = bytes(data)
        while self.entries and self.size + len(image) > MAX_CACHE_BYTES:
            _, (_, removed) = self.entries.popitem(last=False)
            self.size -= len(removed)
        self.entries[source] = (time.monotonic() + TTL, image)
        self.size += len(image)
        return image


badge_cache = BadgeCache()

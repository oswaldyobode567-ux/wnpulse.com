import asyncio
import unittest
from unittest.mock import patch

from badge_cache import BadgeCache, PNG


class BadgeCacheTests(unittest.IsolatedAsyncioTestCase):
    async def test_invalid_source_never_fetches(self):
        cache = BadgeCache()
        with patch("badge_cache.httpx.AsyncClient") as client:
            self.assertIsNone(await cache.get("https://example.org/teams/1.png"))
            client.assert_not_called()

    async def test_concurrent_requests_share_download_and_cache(self):
        cache = BadgeCache()
        source = "https://media.api-sports.io/american-football/teams/1.png"
        image = PNG + b"sample"
        async def download(url):
            await asyncio.sleep(0)
            cache.entries[url] = (float("inf"), image)
            cache.size += len(image)
            return image
        with patch.object(cache, "_download", side_effect=download) as fetch:
            self.assertEqual(await asyncio.gather(cache.get(source), cache.get(source)), [image, image])
            self.assertEqual(await cache.get(source), image)
            fetch.assert_awaited_once_with(source)

    async def test_failure_is_retriable(self):
        cache = BadgeCache()
        source = "https://media.api-sports.io/rugby/teams/123.png"
        with patch.object(cache, "_download", return_value=None) as fetch:
            self.assertIsNone(await cache.get(source))
            await asyncio.sleep(0)
            self.assertIsNone(await cache.get(source))
            self.assertEqual(fetch.await_count, 2)

    async def test_only_licensed_sources_persist_between_instances(self):
        import tempfile
        import os
        from pathlib import Path
        source = "https://crests.football-data.org/1.png"
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ,
                WNP_BADGE_DIR=folder,WNP_LICENSED_BADGES=source):
            with patch.object(BadgeCache,"_fetch",return_value=PNG+b"test") as fetch:
                await BadgeCache().get(source)
                self.assertEqual(await BadgeCache().get(source),PNG+b"test")
                fetch.assert_awaited_once()
                await BadgeCache().get("https://crests.football-data.org/2.png")
                self.assertEqual(len(list(Path(folder).glob("*.png"))),1)

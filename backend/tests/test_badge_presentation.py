import asyncio
import time
import unittest
from unittest.mock import patch

import stats_service as stats


class BadgePresentation(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.cache = dict(stats={}, media={}, broken=set(), attempted_at=0., signature=None)
        self.row = dict(home_team="Brooklyn Nets", sport_key="basketball_nba")
        self.url = "https://media.api-sports.io/basketball/teams/133.png"
        self.key = stats._visual_key(stats.media_sport(self.row), self.row["home_team"])
        self.enterContext(patch.object(stats, "_BADGE_PRESENTATION", self.cache))
        self.enterContext(patch.object(stats, "_badge_presentation_task", None))

    async def test_timeout_keeps_cached_badge_without_cancelling_refresh(self):
        self.cache["media"][self.key] = {"cached_candidates": [self.url]}
        done = asyncio.Event()
        async def load(*args):
            await done.wait()
        with patch.object(stats, "_refresh_badge_presentation", load):
            rows = await stats.enrich_match_badges(None, [self.row], refresh_wait=.01)
            self.assertEqual(rows[0]["home_logo"], self.url)
            self.assertFalse(stats._badge_presentation_task.done())
            done.set()
            await stats._badge_presentation_task

    async def test_catalogue_in_flight_does_not_skip_journal_team_lookup(self):
        async def load(db, stat_ids, media_ids, signature):
            await asyncio.sleep(.01)
            if self.key in media_ids:
                self.cache["media"][self.key] = {"cached_candidates": [self.url]}
            self.cache.update(signature=signature, attempted_at=time.monotonic())

        with patch.object(stats, "_refresh_badge_presentation", load):
            _, rows = await asyncio.gather(
                stats.enrich_match_badges(None, [dict(self.row, home_team="Utah Jazz")]),
                stats.enrich_match_badges(None, [self.row]))
            self.assertEqual(rows[0]["home_logo"], self.url)

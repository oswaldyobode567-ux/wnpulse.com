import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1]))
from montante_service import MontanteService


class MontanteFallbackTests(unittest.TestCase):
    def select(self, probabilities):
        service = MontanteService()
        candidates = [
            {"event_id": str(i), "home_team": f"home {i}", "away_team": f"away {i}",
             "start_time": f"2026-12-05T1{i}:00:00Z", "model_probability": probability,
             "stability_score": 80, "edge": .03, "expected_return": .04,
             "selection_score": 100 - i, "legacy_selection_score": 100 - i,
             "verified_bookmakers": ["book"]}
            for i, probability in enumerate(probabilities)
        ]
        with patch.object(service, "_extract_markets", lambda match: [match]), patch.object(
            service, "_normalize", lambda match, market: match
        ):
            picks = service.select_daily_picks(candidates)
        return [row["model_probability"] for row in picks], service.last_diagnostic

    def test_prefers_two_picks_above_seventy_percent(self):
        picks, diagnostic = self.select([.66, .76, .71])
        self.assertEqual(picks, [.76, .71])
        self.assertFalse(diagnostic["fallback_used"])

    def test_accepts_strong_enough_pair_with_one_sub_seventy_pick(self):
        picks, diagnostic = self.select([.66, .76])
        self.assertEqual(picks, [.66, .76])
        self.assertTrue(diagnostic["fallback_used"])

    def test_rejects_pair_under_combined_floor(self):
        picks, _ = self.select([.69, .69])
        self.assertEqual(picks, [])

    def test_rejects_pick_under_individual_floor(self):
        picks, _ = self.select([.64, .80])
        self.assertEqual(picks, [])

    def test_alternative_qualified_market_can_rescue_incompatible_pair(self):
        service=MontanteService()
        def row(event,market,book,score,p=.75):
            return {"event_id":event,"home_team":"Home "+event,"away_team":"Away "+event,
                "start_time":"2026-12-13T12:00:00Z","market":market,"pick":market,
                "model_probability":p,"stability_score":80,"edge":.03,"expected_return":.04,
                "selection_score":score,"legacy_selection_score":score,"verified_bookmakers":[book]}
        rows=[row("1","totals","A",95),row("1","spreads","B",85),row("2","h2h","B",90)]
        with patch.object(service,"_extract_markets",lambda match:[match]),patch.object(service,"_normalize",lambda match,market:match):
            selected=service.select_daily_picks(rows)
        self.assertEqual({r["market"] for r in selected},{"spreads","h2h"})
        self.assertTrue(service.last_diagnostic["market_compatibility_fallback"])
        self.assertEqual(len({r["event_id"] for r in selected}),2)

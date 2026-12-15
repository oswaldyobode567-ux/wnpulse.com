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

    def test_higher_probability_challenger_is_observed_not_published(self):
        service=MontanteService()
        rows=[{"event_id":str(i),"home_team":f"H{i}","away_team":f"A{i}",
                "start_time":"2026-12-13T12:00:00Z","market":"h2h","pick":str(i),
                "model_probability":p,"stability_score":80,"edge":.03,"expected_return":.04,
                "selection_score":score,"legacy_selection_score":score,"verified_bookmakers":["B"]}
                for i,(p,score) in enumerate(((.71,100),(.72,99),(.91,70)))]
        with patch.object(service,"_extract_markets",lambda match:[match]),patch.object(service,"_normalize",lambda match,market:match):
            selected=service.select_daily_picks(rows)
        self.assertEqual({r["event_id"] for r in selected},{"0","1"})
        self.assertEqual({r["event_id"] for r in service.last_observation["probability_first_pair"]},{"1","2"})

    def test_matched_challenger_report_uses_only_settled_comparable_pairs(self):
        from montante_service import evaluate_selection_observations
        start="2026-12-13T12:00:00Z"
        def pick(i):
            return {"match_id":str(i),"home_team":f"H{i}","away_team":f"A{i}","start_time":start,
                "pick":f"H{i}","pick_raw":f"H{i}","market":"h2h","odds":1.5}
        a,b,c=map(pick,range(3))
        observation={"captured_at":"2026-12-12T12:00:00Z","selected":[a,b],"probability_first_pair":[a,c]}
        results=[{**r,"commence_time":start,"result":result} for r,result in ((a,"won"),(b,"lost"),(c,"won"))]
        report=evaluate_selection_observations([observation],results,lambda *args:None)
        self.assertEqual(report["matched_pair_comparison"]["selected"]["losses"],1)
        self.assertEqual(report["matched_pair_comparison"]["probability_first_pair"]["wins"],1)
        report=evaluate_selection_observations([observation],results[:2],lambda *args:None)
        self.assertEqual(report["matched_pair_comparison"]["selected"]["evaluated"],0)

class ExpandedPairTests(unittest.TestCase):
    def choose(self, prob):
        service=MontanteService()
        def make(i,key,p,score,book):
            return dict(event_id=i,home_team='H'+i,away_team='A'+i,market=key,pick=key,
                start_time='2026-12-15T20:00:00Z',model_probability=p,stability_score=80,
                edge=.03,expected_return=.04,selection_score=score,legacy_selection_score=score,
                verified_bookmakers=[book])
        rows=[make('1','totals',.71,95,'A'),make('1','spreads',prob,93,'B'),
              make('2','h2h',.72,74,'A'),make('3','h2h',.78,94,'B')]
        with patch.object(service,'_extract_markets',lambda m:[m]),patch.object(service,'_normalize',lambda m,r:r):
            return {r['event_id'] for r in service.select_daily_picks(rows)}
    def test_existing_pair_can_be_improved(self):
        self.assertEqual(self.choose(.8),{'1','3'})
    def test_do_not_downgrade_probability_for_score(self):
        self.assertEqual(self.choose(.65),{'1','2'})

import ast
import sys
import unittest
from types import ModuleType
from unittest.mock import patch
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).parents[1]
sys.path.insert(0, str(ROOT))
stats = ModuleType("stats_service")
stats.lookup_real_stats = lambda *_: None
# The ranking test uses the real quote and settlement logic, with no database.
with patch.dict(sys.modules, {"stats_service": stats}):
    import prediction_engine
    from ranking_evaluation import PROTOCOL, compare_premier_league_selection, comparison_forecast, select_candidate, summarize


class RankingEvaluationTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 11, 10, 12, tzinfo=timezone.utc)
        self.match = {"id": "m1", "sport_key": "soccer_test", "home_team": "Alpha",
                      "away_team": "Beta", "commence_time": (self.now + timedelta(hours=1)).isoformat()}
        self.row = {"pick": "Alpha", "market": "h2h", "pick_raw": "Alpha", "pick_odds": 1.60,
                    "best_bookmaker": "Fixture", "estimated_win_probability": 69, "num_books": 3}
        self.add_quote()

    def test_premier_league_comparison_uses_the_same_outcome(self):
        match = {**self.match, "match_id": "m1", "sport_key": "soccer_epl"}
        snapshot = {**match, "market": "h2h", "pick_raw": "Draw", "estimated_win_probability": 30}
        official = {**match, "official_snapshot": snapshot, "is_primary_official": True,
                    "official_frozen_at": self.now.isoformat(), "result": "won"}
        observed = {**match, "captured_at": self.now.isoformat(), "evaluation": {"outcome": "Draw"},
                    "sport_probabilities": {"Alpha": .45, "Draw": .35, "Beta": .20},
                    "market_probabilities": {"Alpha": .5, "Draw": .25, "Beta": .25}}
        comparison = compare_premier_league_selection(official, observed)
        self.assertEqual(comparison["probabilities"], {"official": .30, "score_model": .35, "market": .25})
        self.assertAlmostEqual(comparison["brier"]["official"], .49)
        self.assertIsNone(compare_premier_league_selection(
            official, {**observed, "captured_at": match["commence_time"]}))
        self.assertIsNone(compare_premier_league_selection(
            {**official, "official_snapshot": {**snapshot, "market": "totals"}}, observed))
        self.assertIsNone(compare_premier_league_selection({**official, "result": "lost"}, observed))

    def add_quote(self, age=10):
        self.match["bookmakers"] = [{"title": "Fixture", "last_update": (self.now-timedelta(minutes=age)).isoformat(),
            "markets": [{"key": "h2h", "outcomes": [{"name": "Alpha", "price": 1.60}]}]}]

    def test_fresh_quote_with_evidence_can_be_selected(self):
        self.assertEqual(select_candidate([self.row], self.match, self.now)["pick"], "Alpha")
        self.add_quote(age=91)
        self.assertIsNone(select_candidate([self.row], self.match, self.now))

    def test_price_first_compares_quoted_markets_without_lowering_the_evidence_floor(self):
        quote_books = self.match["bookmakers"]
        quote_books[0]["markets"].append({"key": "totals", "outcomes": [
            {"name": "Over", "point": 2.5, "price": 1.90},
        ]})
        total = {**self.row, "pick": "Over 2.5 goals", "market": "totals",
                 "pick_raw": "Over", "pick_point": 2.5, "pick_odds": 1.90,
                 "estimated_win_probability": 66, "push_probability": 0}
        self.assertEqual(select_candidate([self.row, total], self.match, self.now)["market"], "h2h")
        self.assertEqual(select_candidate([self.row, total], self.match, self.now, price_first=True)["market"], "totals")
        self.assertEqual(select_candidate([self.row, {**total, "num_books": 2}], self.match, self.now,
                                          price_first=True)["market"], "h2h")

    def test_rejects_unsupported_price_low_evidence_and_conditional_only(self):
        for change in ({"pick_odds": 1.29}, {"num_books": 2}, {"synthetic": True},
                       {"estimated_win_probability": None, "confidence": 90},
                       {"estimated_win_probability": 60}, {"market":"corners"}):
            with self.subTest(change=change):
                self.assertIsNone(select_candidate([{**self.row, **change}], self.match, self.now))

    def test_preserves_published_baseline_on_abstention_and_does_not_capture_after_start(self):
        pred = {**self.row, "pick_odds": 1.77, "is_primary_official": True,
                "official_frozen_at": (self.now-timedelta(hours=2)).isoformat(), "markets": []}
        pair = comparison_forecast(pred, self.match, self.now)
        self.assertEqual(pair["baseline"]["pick_odds"], 1.77)
        self.assertIsNone(pair["challenger"])
        self.assertIsNone(comparison_forecast(pred, self.match, self.now+timedelta(hours=2)))

    def test_reports_coverage_and_fair_paired_comparison(self):
        won = {"result": "won", "unit_return": 1.6}
        lost = {"result": "lost", "unit_return": 0}
        rows = [{"state": "resolved", "evaluation": {"baseline": lost, "challenger": won, "same_selection": False}},
                {"state": "resolved", "evaluation": {"baseline": won, "challenger": None}},
                {"state": "pending"}]
        report = summarize(rows)
        self.assertEqual((report["coverage"], report["pending"], report["passed"]), (50, 1, 1))
        self.assertEqual(report["same_event_arms"]["baseline"]["roi"], -100)
        self.assertEqual(report["arms"]["challenger"]["roi"], 60)
        self.assertEqual(report["arms"]["challenger"]["net_per_100_events"], 30)
        self.assertFalse(report["automatic_promotion"])

    def test_verified_final_score_settles_abstention_without_inventing_bet(self):
        ns = {"_parse_iso": lambda v: datetime.fromisoformat(v), "_settlement_integer": int,
              "RANKING_PROTOCOL": PROTOCOL}
        tree = ast.parse((ROOT/"server.py").read_text())
        fn = next(node for node in tree.body if getattr(node, "name", None) == "_model_comparison_outcome")
        exec(compile(ast.Module(body=[fn], type_ignores=[]), "settlement", "exec"), ns)
        record = {**self.match, "protocol": PROTOCOL, "captured_at": self.now.isoformat(),
                  "comparison": {"baseline": self.row, "challenger": None}}
        score = {**self.match, "completed": True,
                 "scores": [{"name": "Alpha", "score": 2}, {"name": "Beta", "score": 1}]}
        with patch.dict(sys.modules, {"prediction_engine": prediction_engine}):
            outcome = ns["_model_comparison_outcome"](record, score)
            self.assertEqual(outcome["baseline"]["result"], "won")
            self.assertIsNone(outcome["challenger"])
            self.assertIsNone(ns["_model_comparison_outcome"](record, {**score, "completed": False}))

class MultisportTrialTests(unittest.TestCase):
    def setUp(self):
        modules=patch.dict(sys.modules, {"prediction_engine":prediction_engine})
        modules.start()
        self.addCleanup(modules.stop)
        from ranking_evaluation import multisport_trial
        self.now=datetime.now(timezone.utc)
        self.match=dict(id="demo",sport_key="basketball_test",home_team="Alpha",away_team="Beta",
                        commence_time=(self.now+timedelta(hours=1)).isoformat())
        markets=[{"key":"spreads","outcomes":[dict(name="Alpha",point=1.5,price=1.6),dict(name="Beta",point=-1.5,price=2.3)]},
                 {"key":"totals","outcomes":[dict(name="Over",point=195.5,price=1.6),dict(name="Under",point=195.5,price=2.3)]},
                 {"key":"h2h","outcomes":[dict(name="Alpha",price=1.6),dict(name="Beta",price=2.3)]}]
        self.match["bookmakers"]=[dict(key=str(i),last_update=self.now.isoformat(),markets=markets) for i in range(3)]
        self.first=dict(market="spreads",pick_raw="Alpha",pick_point=1.5,estimated_win_probability=69,
                        push_probability=0,evidence_team_games=12,probability_source="observed_score_scenarios_pilot")
        self.second=dict(self.first,market="totals",pick_raw="Over",pick_point=195.5,estimated_win_probability=73)
        self.run_trial=lambda *rows:multisport_trial(self.match,{"multi_market":{"analysis":list(rows)}},self.now)

    def test_explanation_tracks_last_remaining_candidate(self):
        for probability,reason in [(55, "probability"), (66, None), (90, "consistency")]:
            result = self.run_trial(dict(self.first,estimated_win_probability=probability))
            self.assertEqual(result["blocker"], reason)
            self.assertEqual(bool(result["selection"]), reason is None)
        self.match["bookmakers"].pop()
        self.assertEqual(self.run_trial(self.first,self.second)["blocker"], "sources")
        self.match["bookmakers"].append(dict(self.match["bookmakers"][0],key="more"))
        self.match["bookmakers"][0]["markets"][0]["outcomes"][0]["price"] = 1.4
        self.assertEqual(self.run_trial(self.first)["blocker"], "return")

    def test_compare_and_decline(self):
        self.assertEqual(self.run_trial(self.first,self.second)["selection"]["market"],"totals")
        for value in (45,99):
            self.assertIsNone(self.run_trial(dict(self.first,estimated_win_probability=value))["selection"])
        self.assertIsNone(self.run_trial(self.first,dict(self.first,estimated_win_probability=74))["selection"])
        self.assertIsNone(self.run_trial(dict(self.first,pick_point=-1.5))["selection"])
        self.match["bookmakers"][0]["last_update"]=(self.now-timedelta(hours=2)).isoformat()
        self.assertIsNone(self.run_trial(self.first)["selection"])

    def test_tennis_does_not_infer_games_from_sets(self):
        self.match["sport_key"]="tennis_atp"
        row=dict(self.first,probability_source="observed_tennis_form_pilot")
        trial=self.run_trial(row,dict(row,market="h2h",pick_point=None))
        self.assertEqual([r["market"] for r in trial["ranked"]],["h2h"])
        self.assertEqual(trial["unsupported"],["spreads","totals"])

    def test_football_large_loss_and_kickoff(self):
        self.match["sport_key"]="soccer_test"
        row=dict(self.first,probability_source="recent_form_pilot")
        trial=self.run_trial(row)
        self.assertEqual(prediction_engine.settle_comparison_candidate(trial["selection"],0,4,"Alpha","Beta")["result"],"lost")
        self.match["commence_time"]=self.now.isoformat()
        self.assertIsNone(self.run_trial(row))

    def test_duplicates_and_stale_quotes(self):
        books=self.match["bookmakers"]
        books[2]["key"]=books[1]["key"]
        self.assertIsNone(self.run_trial(self.first)["selection"])
        books[2]["key"]="new"
        books[2]["last_update"]=(self.now-timedelta(minutes=91)).isoformat()
        self.assertIsNone(self.run_trial(self.first)["selection"])
        books[2]["last_update"]=(self.now-timedelta(minutes=89)).isoformat()
        self.assertEqual(self.run_trial(self.first)["selection"]["num_books"],3)

    def test_seven_football_markets(self):
        self.match["sport_key"]="soccer_test"
        markets=self.match["bookmakers"][0]["markets"]
        markets[2]["outcomes"].append(dict(name="Draw",price=5.0))
        for key,names in [("double_chance",["1X","X2","12"]),("btts",["Yes","No"]),
                          ("draw_no_bet",["Alpha","Beta"]),("team_totals",["Over","Under"])]:
            extra={"point":1.5,"description":"Alpha"} if key=="team_totals" else {}
            markets.append(dict(key=key,outcomes=[dict(name=n,price=1.6 if i==0 else 2.3,**extra)
                                                  for i,n in enumerate(names)]))
        rows=[]
        for m in markets:
            o=m["outcomes"][0]
            rows.append(dict(self.first,market=m["key"],pick_raw=o["name"],pick_point=o.get("point"),
                             team=o.get("description"),probability_source="recent_form_pilot",
                             push_probability=5 if m["key"]=="draw_no_bet" else 0))
        trial=self.run_trial(*rows)
        self.assertEqual(trial["compared_lines"],7)
        self.assertEqual({r["market"] for r in trial["ranked"]},{m["key"] for m in markets})
        self.assertIsNone(self.run_trial(dict(rows[-1],team="Beta"))["selection"])

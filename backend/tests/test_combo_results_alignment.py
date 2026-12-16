"""Regression: public alternative results and absolute win probabilities.
Synthetic fixtures test logic only; no production results are rewritten.
"""
import ast
import datetime as dt
import math
import re
import sys
import types
import unicodedata
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
def load_functions(path, names, context):
    tree = ast.parse(path.read_text(encoding="utf-8"))
    nodes = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names]
    assert len(nodes) == len(names)
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(path), "exec"), context)

class ComboResultTests(unittest.TestCase):
    def setUp(self):
        self.engine = types.ModuleType("prediction_engine")
        load_functions(ROOT / "prediction_engine.py", {"_hybrid_number","_absolute_win_probability","_today_joint"}, self.engine.__dict__)
        self.context = {"re":re,"math":math,"unicodedata":unicodedata,"Dict":dict,"Optional":__import__("typing").Optional,
                        "_parse_iso":dt.datetime.fromisoformat}
        load_functions(ROOT / "server.py", {"_normalize_sport","_evaluate_pick_result","_ranked_match_outcome"}, self.context)

    def test_absolute_win_not_conditional(self):
        p = self.engine._absolute_win_probability({"model_probability":80,"probability_basis":"conditional","push_probability":25})
        self.assertEqual(p,60)
        self.assertAlmostEqual(self.engine._today_joint([{"estimated_win_probability":60},{"estimated_win_probability":70}]),.42)

    def test_all_sports_ranked_alternative(self):
        for sport in ("soccer_france","basketball_nba","tennis_atp","icehockey_nhl","volleyball","americanfootball_nfl","baseball_mlb"):
            with self.subTest(sport=sport), patch.dict(sys.modules, {"prediction_engine":self.engine}):
                row={"sport_key":sport,"final_score":"3-1","home_team":"Alpha","away_team":"Beta","result":"lost",
                     "commence_time":"2026-01-02T10:00:00+00:00","reconciled_at":"2026-01-02T12:00:00+00:00"}
                valid={"quote_status":"fresh","best_bookmaker":"Test","num_books":2,"pick_odds":1.8,"estimated_win_probability":70}
                first={**valid,"market":"totals","pick":"Under 1.5","pick_point":1.5}
                second={**valid,"market":"h2h","pick":"Alpha"}
                snapshot={"captured_at":"2026-01-02T09:00:00+00:00","multi_market":{"choices":[first]},"recommendations":[second]}
                outcome=self.context["_ranked_match_outcome"](row,snapshot)
                self.assertEqual(outcome["status"],"won")
                self.assertEqual(outcome["highlight"]["pick"],"Alpha")
                self.assertEqual(row["result"],"lost")
                self.assertIsNone(self.context["_ranked_match_outcome"](row,{**snapshot,"captured_at":row["commence_time"]}))
                outcome=self.context["_ranked_match_outcome"](row,{**snapshot,"recommendations":[]})
                self.assertEqual(outcome["status"],"pending" if sport in ("tennis_atp","volleyball") else "lost")

if __name__ == "__main__":
    unittest.main()

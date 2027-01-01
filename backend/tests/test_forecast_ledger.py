"""First-pick publication and final score settlement, without live APIs."""
from datetime import datetime, timedelta, timezone
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from mongomock_motor import AsyncMongoMockClient

import match_forecast as mf
import server


class ForecastLedger(IsolatedAsyncioTestCase):
    def setUp(self):
        self.db = AsyncMongoMockClient().ledger
        self.enterContext(patch.object(server, "db", self.db))
        self.now = datetime.now(timezone.utc)
        self.match = dict(id="fixture", sport_key="soccer_epl", sport_title="EPL",
                          home_team="Alpha", away_team="Beta",
                          commence_time=(self.now + timedelta(hours=1)).isoformat())
        self.pred = dict(self.match, match_id="fixture", pick=None, multi_market={
            "outcomes_1x2": [20.12, 25, 54.88],
            "analysis": [{"market": "h2h", "evidence_team_games": 10}]})
        self.forecasts = mf.build([self.match], [self.pred], server._sporting_outlook, [], self.now)

    async def test_published_internal_pick_is_stable_until_settled(self):
        proposed = mf.publication_rows([self.match], [self.pred], self.forecasts, self.now)
        row, = await server._freeze_official_predictions(proposed)
        self.assertTrue(row["is_primary_official"])
        self.assertEqual((row["pick_raw"], row["confidence"], row["label"]), ("X2", 79.88, "safe"))
        self.assertEqual(server._evaluate_pick_result(row, 2, 1), "lost")
        self.assertIsNone(server._dashboard_upcoming_builder_pick(self.match, row, self.now))
        public = server._discovery_prediction(row, {})
        self.assertEqual(public["estimated_win_probability"], 79.88)
        self.assertNotIn("multi_market", public)
        newer = dict(self.pred, pick="Alpha", pick_raw="Alpha", market="h2h", pick_odds=1.28, label="value")
        for predictions in ([newer], []):
            refreshed = mf.publication_rows([self.match], predictions, {}, self.now)
            frozen, = await server._freeze_official_predictions(refreshed)
            self.assertEqual(frozen["pick"], row["pick"])
            self.assertIsNone(frozen["pick_odds"])
            self.assertEqual(frozen["estimated_win_probability"], 79.88)
        self.assertEqual(await self.db.predictions_history.count_documents({}), 1)
        final = dict(self.match, completed=True, scores=[
            dict(name="Alpha", score="1"), dict(name="Beta", score="1")])
        await self.db.scores_cache.insert_one({"_id": "all_scores", "data": [final]})
        future = self.now + timedelta(hours=4)
        with patch.object(server, "datetime", wraps=datetime) as clock, \
                patch.object(server, "_track_refresh_task"), \
                patch.object(server, "_montante_sync_after_track_results", AsyncMock(return_value={})), \
                patch.object(server, "fetch_all_scores", AsyncMock(return_value=[])) as fetch:
            clock.now.return_value = future
            report = await server._reconcile_predictions_batch()
            fetch.assert_not_called()
            self.assertEqual(report["updated"], 1, report)
        prepared, _ = await server._prepare_match_journal()
        journal = await server.get_track_record_public(result_mode="match", prepared=prepared, label="safe")
        entry, = journal["results"]
        self.assertEqual((entry["status"], entry["pick"], entry["final_score"]), ("won", row["pick"], "1-1"))
        self.assertEqual((entry["estimated_win_probability"], entry["label"]), (79.88, "safe"))
        self.assertIsNone(entry["odds"])
        self.assertEqual(journal["stats"]["by_label"]["safe"]["wins"], 1)

    async def test_priced_loss_and_unpriced_win_are_both_counted_but_only_price_affects_roi(self):
        row = dict(self.pred, result="won", reconciled_at=self.now.isoformat(), label="value",
                   pick="Beta ou nul", pick_odds=None, published_forecast=self.forecasts["fixture"])
        rows = [row, dict(row, match_id="second", result="lost", published_forecast=None, pick_odds=1.42)]
        with patch.object(server, "_get_track_rows", AsyncMock(return_value=(rows, rows, False))):
            report = await server.get_track_record_public()
        self.assertEqual(report["stats"]["win_rate"], 50)
        self.assertEqual(report["stats"]["roi_percent"], -100)
        self.assertEqual(report["stats"]["avg_odds"], 1.42)
        self.assertIsNone(next(r for r in report["results"] if r["match_id"] == "fixture")["profit_xof"])

    async def test_no_late_publication_and_no_overwrite_of_a_priced_pick(self):
        for m in (dict(self.match, is_live=True), dict(self.match, completed=True),
                  dict(self.match, commence_time=self.now.isoformat())):
            self.assertFalse(mf.publication_rows([m], [], self.forecasts, self.now)[0]["pick"])
        priced = dict(self.pred, pick="Alpha", pick_odds=1.35, label="value")
        await server._freeze_official_predictions([priced])
        proposals = mf.publication_rows([self.match], [], self.forecasts, self.now)
        record, = await server._freeze_official_predictions(proposals)
        self.assertEqual((record["pick"], record["pick_odds"]), ("Alpha", 1.35))
        self.assertIsNone(record.get("published_forecast"))

    def test_scoring_contracts_and_limits(self):
        for market, side, point, team, won in (
                ("btts", "Yes", None, None, True), ("totals", "Under", 2.5, None, False),
                ("spreads", "away", 1.5, None, True), ("team_totals", "Over", 1.5, "away", False),
                ("double_chance", "12", None, None, True), ("h2h", "home", None, None, True)):
            f = dict(self.forecasts["fixture"], market=market, side=side, point=point, team=team)
            choice = mf.official_pick(self.match, f)
            self.assertEqual(server._evaluate_pick_result(dict(self.pred, **choice), 2, 1), "won" if won else "lost")
        base = self.forecasts["fixture"]
        self.assertIsNone(mf.official_pick(self.match, dict(base, regulation=True)))
        self.assertEqual(mf.official_pick(self.match, dict(base, quality="limited"))["label"], "value")
        self.assertEqual(mf.official_pick(self.match, dict(base, probability=53))["label"], "risky")

    def test_secondary_market_is_compared_but_never_using_stale_or_synthetic_quotes(self):
        line = dict(market="spreads", pick_point=1.5, pick_raw="Alpha", push_probability=0,
                    evidence_team_games=10, selection_available=True, analysis_only=True,
                    estimated_win_probability=82, pick_odds=1.28, quote_status="fresh")
        def select(**fields):
            return mf.best_outcome(self.match, [20, 25, 55], "model", [dict(line, **fields)])["market"]
        self.assertEqual(select(), "spreads")
        self.assertEqual(select(synthetic=True), "double_chance")
        self.assertEqual(select(quote_status="stale"), "double_chance")

from datetime import timedelta
import unittest

from mongomock_motor import AsyncMongoMockClient
import form_trial
import football_context as feed
from scripts.replay_form import replay
from stats_service import parse_openfootball


class FormTrial(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.now = feed.utcnow()
        self.match = {"id":"1","sport_key":"soccer_epl","home_team":"A","away_team":"B",
                      "commence_time": (self.now + timedelta(hours=1)).isoformat(),
                      "bookmakers":[{"key":str(i),"last_update":self.now.isoformat(),"markets":[
                          {"key":"h2h","outcomes":[{"name":name,"price":price} for name,price in
                                                  zip(["A","Draw","B"], [2.,3.4,3.8])]}]} for i in range(3)]}
        row = dict(matches=10, goals_for=16, goals_against=11, last=(self.now-timedelta(days=4)).isoformat())
        self.doc = {"_id":"1","match":feed.signature(self.match),"form":{
            "checked_at":self.now.isoformat(), "home":row, "away":row.copy()}}

    async def test_paired(self):
        db = AsyncMongoMockClient().test
        await db.football_context.insert_one(self.doc)
        pair, = await form_trial.collect(db, [self.match], self.now, lambda m: "fixture")
        for key in ("market","blend","form"):
            self.assertAlmostEqual(sum(pair["comparison"][key]),1.)
        evaluation = form_trial.evaluate(pair["comparison"], 2, 1)
        self.assertAlmostEqual(evaluation["market"],form_trial.brier(pair["comparison"]["market"],0))
        report = form_trial.summarize([pair,dict(pair,state="resolved",evaluation=evaluation)])
        self.assertEqual(report["tracked"],2)
        self.assertEqual(report["all"]["n"],1)
        self.assertIsNone(report["reported"]["blend"])

    def test_sheet_analysis_does_not_depend_on_quotes_or_create_selections(self):
        from prediction_engine import form_score_analysis, combo_market_rows
        fixture = dict(self.match, bookmakers=[])
        model = form_score_analysis(fixture, self.doc, self.now)
        self.assertEqual(len(model["analysis"]), 38)
        self.assertEqual(len({r["market"] for r in model["analysis"]}), 7)
        self.assertAlmostEqual(sum(model["outcomes_1x2"]), 100, delta=.02)
        self.assertFalse(list(combo_market_rows({"multi_market":model})))
        for row in model["analysis"]:
            self.assertTrue(row["analysis_only"] and not row["selection_available"])
            self.assertNotIn("pick_odds",row)
            self.assertAlmostEqual(row["estimated_win_probability"]+row["estimated_loss_probability"]+
                                   row["push_probability"],100,delta=.02)
        self.assertEqual(model, form_score_analysis(self.match, self.doc, self.now))
        self.assertIsNone(form_score_analysis(fixture,self.doc,self.now+timedelta(days=1)))
        self.doc["form"]["away"]["matches"] = 4
        self.assertIsNone(form_score_analysis(fixture,self.doc,self.now))

    def test_strict_market_and_timing(self):
        def read():
            return form_trial.capture(self.match,self.doc,self.now)
        self.assertTrue(read())
        self.doc["form"]["away"]["matches"] = 3
        self.assertFalse(read())
        self.doc["form"]["away"]["matches"] = 10
        self.match["bookmakers"][-1]["last_update"] = (self.now-timedelta(days=1)).isoformat()
        self.assertFalse(read())
        self.assertFalse(form_trial.capture(self.match,self.doc,self.now+timedelta(days=1)))

    def test_no_same_day_leakage_and_both_openfootball_formats(self):
        games = [dict(date=f"2024-01-0{i}", team1="A", team2="B", score=[1,0]) for i in range(1,8)]
        games[-1]["score"] = {"ft":[2,1]}
        self.assertEqual(len(parse_openfootball({"matches":games},"soccer_epl")),7)
        self.assertEqual(len(list(replay(games))),1)
        games[5]["date"] = games[6]["date"]
        games[5].update(team1="B",team2="A")
        self.assertFalse(list(replay(games)))

    async def test_close_observation_and_selection(self):
        db = AsyncMongoMockClient().test
        side = {"starters": list(range(11)), "reports":[]}
        self.doc["squad"] = {"home":side, "away":side, "checked_at":self.now.isoformat()}
        await db.football_context.insert_one(self.doc)
        early, late = await form_trial.collect(db,[self.match],self.now,lambda m:"match")
        self.assertNotEqual(early["_id"], late["_id"])
        self.assertNotIn("review",early["comparison"])
        self.assertTrue(late["comparison"]["review"]["confirmed"])
        self.assertNotIn("starters", str(late))
        late.update(state="resolved", evaluation=form_trial.evaluate(late["comparison"], 1, 0))
        report = form_trial.closing_report([late])
        self.assertEqual(report["confirmed"]["n"],1)
        pair = dict(form=[.5,.3,.2],market=[.51,.3,.19])
        review = lambda: form_trial.selection_review(self.doc,pair,self.now)
        self.assertTrue(review()["retained"])
        side["reports"] = [{"name":"not stored"}]
        self.assertEqual(review()["reason"],"availability")
        self.doc["squad"]["checked_at"] = (self.now-timedelta(hours=2)).isoformat()
        self.assertEqual(review()["reason"],"lineups")
        pair["market"] = [.2,.3,.5]
        self.assertEqual(review()["reason"],"disagreement")

    async def test_missing_lineups_and_expired_data(self):
        db = AsyncMongoMockClient().test
        await db.football_context.insert_one(self.doc)
        now = self.now+timedelta(minutes=45)
        early,late = await form_trial.collect(db,[self.match],now,lambda m:"match")
        self.assertFalse(late["comparison"]["review"]["retained"])
        panel = form_trial.comparison_panel(self.match,self.doc,now)
        self.assertAlmostEqual(sum(panel["form"]),100,delta=.2)
        self.assertIsNone(form_trial.comparison_panel(self.match,self.doc,now+timedelta(hours=1)))
        self.assertIsNone(form_trial.comparison_panel(dict(self.match,bookmakers=[]),self.doc,now))

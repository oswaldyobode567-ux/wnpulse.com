import os
import unittest
from datetime import timedelta
from unittest.mock import patch
import httpx
from mongomock_motor import AsyncMongoMockClient
import football_context as feed


class ContextTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMongoMockClient().test
        self.now = feed.utcnow()
        self.start = (self.now + timedelta(hours=4)).isoformat()
        self.match = dict(id="oaio-123", sport_key="soccer_saudi_arabia_super_cup",
                          home_team="Al Ahli Saudi FC", away_team="Al Nassr Club", commence_time=self.start)
        self.event = dict(id=45, event_date=self.start, status="notstarted", home_team="Al-Ahli Jeddah",
                          away_team="Al-Nassr FC", home_team_id=42, away_team_id=43)
        self.form = dict(team_id=42, to_date=(self.now-timedelta(days=5)).isoformat(),
                         overall=dict(matches=6, won=3, drawn=2, lost=1, goals_for=13, goals_against=7))
        self.lineup = dict(event_id=45, lineup_status="predicted",
                           lineups={"home": {"team_id": 42, "players": [
                               {"id": i, "name":str(i)} for i in range(1,12)]}},
                           unavailable_players={"home":[dict(id=1, name="Test", status="doubtful",reason="private")]})
        await self.db.odds_cache.insert_one({"_id":"all_matches","data":[self.match]})

    def test_strict_matching(self):
        def pairs(*events):
            return list(feed.pair_events([self.match],events))
        self.assertEqual(len(pairs(self.event)),1)
        self.assertFalse(pairs(self.event,dict(self.event,id=90)))
        for change in (dict(home_team="Al-Ahli Jeddah U21"),dict(status="postponed"),
                       dict(event_date=self.now.isoformat()),dict(replaced_by=11)):
            self.assertFalse(pairs(dict(self.event,**change)))

    def test_pre_match_only(self):
        self.assertFalse(feed.form(self.form,44,self.now))
        self.assertFalse(feed.form(dict(self.form,to_date=self.start),42,self.now))
        self.assertFalse(feed.form(dict(self.form,overall=dict(self.form["overall"],won=6)),42,self.now))

    def test_no_predicted_elevens_or_diagnoses(self):
        result = feed.squad(self.lineup,self.event,self.now)
        self.assertEqual(result["home"]["starters"],[])
        self.assertNotIn("private",str(result))
        self.lineup["lineup_status"]="confirmed"
        result = feed.squad(self.lineup,self.event,self.now)
        self.assertEqual(len(result["home"]["starters"]),11)
        self.assertFalse(result["home"]["reports"])
        self.assertIsNone(feed.squad(self.lineup,dict(self.event,home_team_id=54),self.now))

    def test_api_sports(self):
        row = dict(fixture=dict(id=5),team=dict(id=7),player=dict(id=11,name="A",type="Missing Fixture",reason="private"))
        mapping = dict(fixture_id=5,home_id=7,away_id=9)
        result = feed.api_sports_reports([row, row, dict(row,fixture=dict(id=6))],mapping,self.now)
        self.assertEqual(result["home"]["reports"],[dict(name="A",status="unavailable")])
        self.assertNotIn("private",str(result))

    @patch.dict(os.environ,BSD_API_KEY="test")
    async def test_real_cache_path(self):
        async def mock(client,path,params):
            if path=="events/":data=dict(count=1,results=[self.event])
            elif "lineups" in path:data=self.lineup
            else:data=dict(self.form,team_id=int(path.split("/")[1]))
            return httpx.Response(200,json=data)
        with patch.object(httpx.AsyncClient,"get",mock):
            await feed.refresh(self.db)
        data = await feed.read_context(self.db,self.match)
        self.assertEqual(data["form"]["away"]["won"],3)
        self.assertNotIn("private",str(data))
        self.assertFalse(await feed.read_context(self.db,dict(self.match,away_team="other")))
        with patch.object(feed,"utcnow",return_value=self.now+timedelta(hours=5)):
            self.assertFalse(await feed.read_context(self.db,self.match))

    @patch.dict(os.environ,BSD_API_KEY="test")
    async def test_backoff(self):
        with patch.object(httpx.AsyncClient,"get",return_value=httpx.Response(429,headers={"retry-after":"3600"})) as call:
            await feed.refresh(self.db)
            await feed.refresh(self.db)
            self.assertEqual(call.await_count,1)
        state=await self.db.enrichment_state.find_one({"_id":feed.STATE})
        self.assertGreaterEqual(feed.timestamp(state["retry_at"]),self.now+timedelta(hours=1))

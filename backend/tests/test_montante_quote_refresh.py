import ast
import asyncio
import logging
import copy
import re
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace


class Collection:
    def __init__(self, value=None, conflict=False):
        self.value = copy.deepcopy(value or {})
        self.conflict = conflict
        self.writes = []

    async def find_one(self, query):
        return copy.deepcopy(self.value)

    async def update_one(self, query, update, **kwargs):
        self.writes.append((query, update, kwargs))
        if self.conflict:
            return SimpleNamespace(modified_count=0, matched_count=0)
        for path, value in update['$set'].items():
            parts = path.split('.')
            target = self.value
            for part in parts[:-1]:
                target = target[int(part)] if isinstance(target, list) else target[part]
            key = int(parts[-1]) if isinstance(target, list) else parts[-1]
            target[key] = copy.deepcopy(value)
        return SimpleNamespace(modified_count=1, matched_count=1)


class QuoteRefresh(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        now = datetime.now(timezone.utc)
        stamp = now.isoformat()
        self.event = {'id':'a', 'sport_key':'soccer_epl', 'home_team':'Home', 'away_team':'Away',
                      'commence_time':(now+timedelta(hours=1)).isoformat(),
                      'bookmakers':[{'key':'book', 'last_update':stamp, 'markets':[
                          {'key':'h2h','outcomes':[{'name':'Home','price':1.4}]}]}]}
        self.original = {'_id':'all_matches', 'updated_at':'catalogue-revision', 'data':[
            {**copy.deepcopy(self.event),'bookmakers':[]},
            {'id':'unrelated','home_team':'Other','away_team':'Opponent','sport_key':'basketball_nba',
             'commence_time':(now+timedelta(days=5)).isoformat(),'bookmakers':[], 'logo':'keep'}]}
        tree = ast.parse((Path(__file__).parents[1]/'odds_service.py').read_text())
        names = {'refresh_montante_quote_window','_merge_market_quotes','_next_day_quote_priority'}
        nodes = [n for n in tree.body if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)) and n.name in names]
        async def get(*args, **kwargs):
            return SimpleNamespace(raise_for_status=lambda:None,json=lambda:[copy.deepcopy(self.event)])
        class Client:
            def __init__(self, **kwargs): pass
            async def __aenter__(self): return self
            async def __aexit__(self, *args): pass
        def dt(value):
            try:return datetime.fromisoformat(str(value).replace('Z','+00:00'))
            except ValueError:return None
        self.ns = dict(logger=logging.getLogger(__name__),asyncio=asyncio,datetime=datetime,timedelta=timedelta,timezone=timezone,re=re,
                       _result_dt=dt,httpx=SimpleNamespace(AsyncClient=Client),
                       _budgeted_primary_get=get,ODDS_API_BASE='https://invalid.test',ODDS_API_KEY='test',
                       PrimaryBudgetError=type('BudgetError',(Exception,),{}),_EXTRA_MARKET_CANONICAL={})
        exec(compile(ast.Module(body=nodes,type_ignores=[]),'quote-refresh-test','exec'),self.ns)

    async def run_refresh(self, conflict=False):
        db = SimpleNamespace(odds_cache=Collection(self.original,conflict),scores_cache=Collection())
        report = await self.ns['refresh_montante_quote_window'](db)
        return db, report

    async def test_stale_next_day_football_gets_one_slot_without_extra_requests(self):
        now = datetime.now(timezone.utc)
        event = dict(self.event, id="a"*32, commence_time=(now+timedelta(hours=24)).isoformat())
        event["bookmakers"] = []
        self.original["data"] = [dict(event, sport_key=key) for key in
                                 ("basketball_nba", "icehockey_nhl", "soccer_epl")]
        db, report = await self.run_refresh()
        self.assertEqual(report["sports_requested"], ["soccer_epl", "basketball_nba"])
        choose = self.ns["_next_day_quote_priority"]
        self.assertIsNone(choose([event], ["soccer_epl"], {"soccer_epl": now.isoformat()}, now))
        self.assertIsNone(choose([dict(event, id="oaio-7")], ["soccer_epl"], {}, now))
        self.assertIsNone(choose([dict(event, is_live=True)], ["soccer_epl"], {}, now))
        event["bookmakers"] = [dict(key=str(i), last_update=now.isoformat(),
            markets=[dict(key="h2h", outcomes=[{}, {}, {}])]) for i in range(3)]
        # Fresh 1X2 alone does not provide any totals or handicaps.
        self.assertEqual(choose([event], ["soccer_epl"], {}, now), "soccer_epl")
        for book in event["bookmakers"]:
            book["markets"].append(dict(key="totals",outcomes=[
                dict(name="Under", point=2.5, price=1.8), dict(name="Over", point=2.5, price=2)]))
        self.assertIsNone(choose([event], ["soccer_epl"], {}, now))
        event["bookmakers"][0]["markets"][1]["outcomes"][0]["_quote_updated_at"] = None
        self.assertEqual(choose([event], ["soccer_epl"], {}, now), "soccer_epl")

    async def test_prioritize_unselected_league_and_do_not_mark_paced_calls_as_checked(self):
        fixtures = [dict(self.event, id=letter*32, sport_key=key) for letter,key in
                    [("a","soccer_epl"), ("b","soccer_saudi_arabia_pro_league"), ("c","basketball_nba")]]
        db = SimpleNamespace(odds_cache=Collection(dict(self.original,data=fixtures)),scores_cache=Collection())
        async def paced(*a, **kw):
            raise self.ns["PrimaryBudgetError"]()
        self.ns["_budgeted_primary_get"] = paced
        report = await self.ns["refresh_montante_quote_window"](db, {"a"*32})
        self.assertEqual(report["sports_requested"], ["soccer_saudi_arabia_pro_league","basketball_nba"])
        self.assertEqual(report["checked"], {})

    async def test_updates_quotes_without_rewriting_catalogue_or_progress(self):
        db, report = await self.run_refresh()
        self.assertEqual(report['updated_events'],1)
        self.assertEqual(report['events_preserved'],2)
        patch = db.odds_cache.writes[0][1]['$set']
        self.assertNotIn('data',patch)
        self.assertNotIn('updated_at',patch)
        self.assertEqual(db.odds_cache.value['data'][1],self.original['data'][1])
        self.assertEqual(db.odds_cache.value['data'][0]['bookmakers'][0]['markets'][0]['outcomes'][0]['price'],1.4)
        self.assertEqual(db.odds_cache.writes[0][0]['updated_at'],'catalogue-revision')

    async def test_concurrent_refresh_is_not_overwritten(self):
        db, report = await self.run_refresh(conflict=True)
        self.assertEqual(db.odds_cache.value,self.original)
        self.assertEqual(report['updated_events'],0)
        self.assertTrue(report['cache_conflict'])

    async def test_wrong_teams_do_not_change_event(self):
        self.event['away_team']='Wrong'
        db, report = await self.run_refresh()
        self.assertEqual(db.odds_cache.writes,[])
        self.assertEqual(report['updated_events'],0)

    async def test_undated_line_stays_undated_after_merge(self):
        base=copy.deepcopy(self.event)
        base["bookmakers"][0]["markets"][0]["outcomes"][0]["_quote_updated_at"]=None
        extra=copy.deepcopy(self.event)
        extra["bookmakers"][0]["markets"][0]["outcomes"]=[{"name":"Away","price":2.5}]
        merged=self.ns["_merge_market_quotes"](base,extra)
        outcomes=merged["bookmakers"][0]["markets"][0]["outcomes"]
        self.assertIsNone(next(o for o in outcomes if o["name"]=="Home")["_quote_updated_at"])
        self.assertIsNotNone(next(o for o in outcomes if o["name"]=="Away")["_quote_updated_at"])

    async def test_no_new_quotes_does_not_rewrite_cache(self):
        merged=self.ns['_merge_market_quotes'](self.original['data'][0],self.event)
        self.original['data'][0]=merged
        db, report=await self.run_refresh()
        self.assertEqual(db.odds_cache.writes,[])
        self.assertEqual(report['updated_events'],0)

if __name__=='__main__':unittest.main()

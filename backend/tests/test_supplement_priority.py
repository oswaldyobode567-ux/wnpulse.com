import ast
import unittest
from pathlib import Path
from datetime import datetime,timezone,timedelta

class SupplementPriority(unittest.TestCase):
    def setUp(self):
        tree=ast.parse((Path(__file__).parents[1]/'odds_service.py').read_text())
        names={'_supplement_market_priority','_supplement_jobs','_dc_outcome_code'}
        ns={'_EXTRA_MARKET_CANONICAL':{'alternate_spreads':'spreads'},'_result_dt':lambda s:datetime.fromisoformat(s) if s else None}
        exec(compile(ast.Module(body=[n for n in tree.body if getattr(n,'name',None) in names],type_ignores=[]),'supplement-test','exec'),ns)
        self.priority=ns['_supplement_market_priority'];self.jobs=ns['_supplement_jobs'];self.now=datetime.now(timezone.utc)
    def match(self,markets=(),sport='soccer_epl'):
        return {'sport_key':sport,'home_team':'Home','away_team':'Away','bookmakers':[{'last_update':self.now.isoformat(),'markets':list(markets)}]}
    def test_partial_or_undated_handicap_remains_gap(self):
        rows=[{'name':'Home','point':1.5,'price':1.3},{'name':'Away','point':-1.5,'price':3.4,'_quote_updated_at':None}]
        self.assertEqual(self.priority(self.match([{'key':'spreads','outcomes':rows}]),self.now),6)
        rows[1]['_quote_updated_at']=self.now.isoformat()
        self.assertEqual(self.priority(self.match([{'key':'spreads','outcomes':rows}]),self.now),4)
    def test_earliest_missing_supplement_gets_one_slot_and_old_lines_expire(self):
        match = self.match([{"key":"btts","outcomes":[{"name":"Yes","price":2},{"name":"No","price":1.8}]}])
        self.assertEqual(self.priority(match,self.now),5)
        self.assertEqual(self.priority(match,self.now+timedelta(minutes=91)),6)
        match["multi_market_quote_status"]={"status":"not_collected"}
        match["commence_time"]=(self.now+timedelta(hours=3)).isoformat()
        later=dict(match,commence_time=(self.now+timedelta(hours=5)).isoformat())
        jobs=self.jobs([(0,self.match()),(1,later),(2,match)],0,2,self.now)
        self.assertEqual([i for i,_ in jobs],[2,0])

    def test_no_increase_and_sports_rotate(self):
        full=[{'key':'spreads','outcomes':[{'name':'Home','point':1.5,'price':1.3},{'name':'Away','point':-1.5,'price':3.4}]}]
        rows=[(0,self.match(full)),(1,self.match()),(2,self.match([],sport='basketball_nba'))]
        self.assertEqual({i for i,_ in self.jobs(rows,0,2,self.now)},{1,2})
        self.assertEqual(len(self.jobs(rows,1,1,self.now)),1)
if __name__=='__main__':unittest.main()

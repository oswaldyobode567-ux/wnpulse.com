import sys,unittest
from pathlib import Path
from datetime import datetime,timedelta,timezone
sys.path.insert(0,str(Path(__file__).parents[1]))
from data_coverage import build_coverage

class CoverageTests(unittest.TestCase):
    def test_all_upcoming_counted_even_without_markets(self):
        now=datetime.now(timezone.utc)
        future=(now+timedelta(hours=2)).isoformat()
        base={'sport_key':'soccer_test','commence_time':future,'home_team':'A','away_team':'B'}
        ready={'real_data_used':True,'history_fallback':True,'history_home':[1],'history_away':[1]}
        snapshot={'real_stats_map':{'A':ready},'predictions':[
          {**base,'match_id':'a','pick':'A','markets':[{'quote_status':'fresh','quote_updated_at':now.isoformat()}],
           'multi_market':{'analysis':[1],'expected_home_goals':2},'market_coverage':{'received':['h2h'],'analyzed':['h2h'],'selected_market':'h2h'}},
          {**base,'match_id':'b','home_team':'C','markets':[{'quote_status':'fresh','quote_updated_at':(now-timedelta(hours=8)).isoformat()}]},
          {**base,'match_id':'a'},{**base,'match_id':'c','is_live':True}]}
        r=build_coverage(snapshot,lambda db,h,a:db.get(h),lambda rows,now:rows,now)
        self.assertEqual(r['totals']['matches'],2)
        self.assertEqual(r['totals']['history_ready'],1)
        self.assertEqual(r['totals']['free_history_used'],1)
        self.assertEqual(r['totals']['missing_fresh_quote'],1)
        self.assertEqual(r['totals']['no_pick'],1)
        self.assertEqual(r['competitions']['soccer_test']['markets']['h2h']['selected'],1)

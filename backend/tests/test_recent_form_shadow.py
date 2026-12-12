import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import ModuleType
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).parents[1]))
stub=ModuleType('stats_service')
stub.lookup_real_stats=lambda stats,*_:stats
with patch.dict(sys.modules,{'stats_service':stub}):
    import prediction_engine as engine

class RecentFormTests(unittest.TestCase):
    def setUp(self):
        self.now=datetime.now(timezone.utc)
        self.match={'home_team':'A','away_team':'B','sport_key':'soccer_test','commence_time':(self.now+timedelta(days=1)).isoformat()}
    def history(self,side,gf,ga):
        return [{'id':f'{side}{i}','date':(self.now-timedelta(days=3+i*3)).isoformat(),'goals_for':gf,'goals_against':ga,'venue':side} for i in range(8)]
    def stats(self,gf=3):
        return {'real_data_used':True,'history_home':self.history('home',gf,1),'history_away':self.history('away',gf,1)}
    def grid(self,stats):
        with patch.object(engine,'lookup_real_stats',return_value=stats):
            return engine._verified_recent_score_grid(self.match,{},self.now)
    def test_attack_increases_over_probability_without_odds(self):
        low,_=self.grid(self.stats(0))
        high,evidence=self.grid(self.stats(4))
        self.assertGreater(engine._score_market_mass(high[0],'totals','Over',2.5)['win'],engine._score_market_mass(low[0],'totals','Over',2.5)['win'])
        self.assertEqual(evidence['home_games'],8)
    def test_rejects_ai_and_incomplete_history(self):
        self.assertIsNone(self.grid({**self.stats(),'estimated_ai':True}))
        self.assertIsNone(self.grid({**self.stats(),'history_away':[]}))
    def test_conflicting_duplicate_rejected(self):
        stats=self.stats(); stats['history_home'].append({**stats['history_home'][0],'goals_for':9})
        self.assertIsNone(self.grid(stats))
    def test_future_or_stale_rows_rejected(self):
        stats=self.stats()
        for row in stats['history_home']:row['date']=(self.now+timedelta(days=1)).isoformat()
        self.assertIsNone(self.grid(stats))
        for row in stats['history_home']:row['date']=(self.now-timedelta(days=90)).isoformat()
        self.assertIsNone(self.grid(stats))

    def test_active_selection_gate(self):
        good={'selection_available':True,'quote_status':'fresh','num_books':3,'estimated_win_probability':72,'pick_odds':1.5,'sport_probability':72,'market_probability':67}
        self.assertTrue(engine._recent_form_eligible(good))
        for bad in ({'quote_status':'stale'},{'num_books':1},{'market_probability':30},{'estimated_win_probability':50}):
            self.assertFalse(engine._recent_form_eligible({**good,**bad}))

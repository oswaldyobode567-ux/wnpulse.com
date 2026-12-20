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

    def test_five_verified_cup_games_analysis_only(self):
        league='soccer_uefa_europa_conference_league'
        match={**self.match,'sport_key':league}
        stats=dict(self.stats(),history_fallback=True,history_limited_cup=league,
                   history_home_competition=league,history_away_competition=league)
        for side in ('home','away'):
            stats['history_'+side]=stats['history_'+side][:5]
        with patch.object(engine,'lookup_real_stats',return_value=stats), patch.dict('os.environ',{
                'WNPULSE_HYBRID_MODE':'pilot','WNPULSE_FOOTBALL_PROBABILITY_MODE':'independent_pilot'}):
            pred=engine._independent_football_markets(match,{'pick':'unchanged'}, {})
            self.assertEqual(pred['pick'],'unchanged')
            model=pred['multi_market']
            self.assertTrue(model['limited_sample'])
            self.assertEqual(model['choices'],[])
            self.assertEqual(len(model['analysis']),38)
            self.assertTrue(all(r['analysis_only'] and not r['selection_available'] and
                                r['pick_odds'] is None and not r['probability_validated'] for r in model['analysis']))
            self.assertEqual(list(engine.combo_market_rows(pred)),[])
            self.assertAlmostEqual(sum(r['estimated_win_probability'] for r in model['analysis']
                                       if r['market']=='h2h'),100,delta=.02)
            self.assertIsNone(engine._verified_recent_score_grid(self.match,{},self.now))
            stats['history_home']=stats['history_home'][:4]
            self.assertIsNone(engine._verified_recent_score_grid(match,{},self.now))

    def test_outcomes_and_team_lines(self):
        with patch.object(engine,'lookup_real_stats',return_value=self.stats()):
            model=engine._independent_football_markets(self.match,{'pick':'unchanged'}, {})['multi_market']
        self.assertAlmostEqual(sum(model['outcomes_1x2']),100,delta=.02)
        grid=[(2,0,.3),(0,1,.5),(1,1,.2)]
        def mass(key,raw,line,team=None):
            return engine._score_market_mass(grid,key,raw,line,team,'A','B')
        self.assertAlmostEqual(mass('spreads','A',-1.5)['win'],.3)
        self.assertAlmostEqual(mass('spreads','B',1.5)['win'],.7)
        self.assertAlmostEqual(mass('team_totals','Over',.5,'B')['win'],.7)
        self.assertAlmostEqual(mass('team_totals','Over',1,'A')['push'],.2)
        self.assertIsNone(mass('spreads','A',.25))

    def test_exhaustive_score_contracts(self):
        for h in range(9):
            for a in range(9):
                grid=[(h,a,1.)]
                def settle(market,raw,line,team=None):
                    r=engine._score_market_mass(grid,market,raw,line,team,'A','B')
                    self.assertEqual(sum(r.values()),1)
                    return max(r,key=r.get)
                for side,scored,against in [('A',h,a),('B',a,h)]:
                    for line in (-1.5,-.5,0,.5,1.5):
                        margin=scored+line-against
                        self.assertEqual(settle('spreads',side,line),'win' if margin>0 else 'loss' if margin<0 else 'push')
                    for line in (.5,1,1.5,2.5):
                        for direction in ('Over','Under'):
                            expected='push' if scored==line else 'win' if (scored>line)==(direction=='Over') else 'loss'
                            self.assertEqual(settle('team_totals',direction,line,side),expected)

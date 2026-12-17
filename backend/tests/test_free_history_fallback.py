import ast, asyncio, unittest, logging
from datetime import datetime, timedelta, timezone
from pathlib import Path

def load():
    tree=ast.parse((Path(__file__).parents[1]/'stats_service.py').read_text())
    names={'_engine_recent_history','_enrich_engine_history','_engine_history_scopes','_display_date'}
    ns={'datetime':datetime,'timedelta':timedelta,'timezone':timezone,'asyncio':asyncio,
        '_normalize_name':lambda x:x.lower(),'entity_name':lambda x,s:x.lower(),'logger':logging.getLogger('test'), '_ENGINE_HISTORY_CACHE':{'signature':None,'rows':[],'checked_at':None},'_ENGINE_HISTORY_TASK':None}
    exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)) and n.name in names],type_ignores=[]),'stats-extract','exec'),ns)
    return ns

class Cursor:
    def __init__(self,rows):self.rows=rows
    def sort(self,*args):return self
    def limit(self,*args):return self
    async def to_list(self,**kwargs):return self.rows

class Store:
    def __init__(self,rows):self.rows=rows;self.queries=[]
    def find(self,query,projection):self.queries.append(query);return Cursor(self.rows)

class Tests(unittest.IsolatedAsyncioTestCase):
    async def test_cached_results_feed_uncovered_league(self):
        now=datetime.now(timezone.utc);ns=load()
        rows=[]
        for i in range(8):
            for team in ('a','b'):
                rows.append({'_id':team+str(i),'sport_key':'soccer_example','home_key':team,'away_key':'opponent','score_home':2,'score_away':1,'date':(now-timedelta(days=2+i*3)).isoformat(),'source':'OpenFootball'})
        db=type('DB',(),{'observed_results':Store(rows)})()
        matches=[{'sport_key':'soccer_example','home_team':'A','away_team':'B','commence_time':(now+timedelta(days=1)).isoformat()}]
        result={}
        await ns['_enrich_engine_history'](db,matches,result)
        self.assertTrue(result['a|b']['real_data_used'])
        self.assertEqual(len(result['a|b']['history_home']),8)
        self.assertEqual(result['a|b']['history_fallback_source'],'OpenFootball')
        self.assertEqual(db.observed_results.queries[0]['sport_key'],{'$in':['soccer_example']})
        self.assertEqual(db.observed_results.queries[0]['conflicting'],{'$ne':True})
    async def test_invalid_and_old_history_rejected(self):
        ns=load();now=datetime.now(timezone.utc)
        rows=[{'id':str(i),'date':(now-timedelta(days=90+i)).isoformat(),'goals_for':2,'goals_against':1} for i in range(8)]
        self.assertEqual(ns['_engine_recent_history'](rows,now),[])
        rows=[{'id':str(i),'date':(now-timedelta(days=2+i)).isoformat(),'goals_for':2,'goals_against':1} for i in range(8)]
        self.assertEqual(len(ns['_engine_recent_history'](rows,now)),8)
        rows.append({**rows[0],'goals_for':3})
        self.assertEqual(ns['_engine_recent_history'](rows,now),[])

    async def test_cross_league_rows_not_used(self):
        now=datetime.now(timezone.utc);ns=load()
        rows=[{'_id':str(i),'sport_key':'soccer_other','home_key':team,'away_key':'opponent','score_home':2,'score_away':1,'date':(now-timedelta(days=2+i)).isoformat(),'source':'OpenFootball'} for team in ('a','b') for i in range(8)]
        db=type('DB',(),{'observed_results':Store(rows)})()
        matches=[{'sport_key':'soccer_example','home_team':'A','away_team':'B','commence_time':(now+timedelta(days=1)).isoformat()}]
        result={}
        await ns['_enrich_engine_history'](db,matches,result)
        self.assertEqual(result,{})
    async def test_reuses_cached_results_without_new_query(self):
        now=datetime.now(timezone.utc);ns=load()
        rows=[{'_id':team+str(i),'sport_key':'soccer_example','home_key':team,'away_key':'opponent','score_home':2,'score_away':1,'date':(now-timedelta(days=2+i)).isoformat(),'source':'OpenFootball'} for team in ('a','b') for i in range(8)]
        db=type('DB',(),{'observed_results':Store(rows)})()
        matches=[{'sport_key':'soccer_example','home_team':'A','away_team':'B','commence_time':(now+timedelta(days=1)).isoformat()}]
        await ns['_enrich_engine_history'](db,matches,{})
        result={}
        await ns['_enrich_engine_history'](db,matches,result)
        self.assertEqual(len(db.observed_results.queries),1)
        self.assertEqual(len(result['a|b']['history_away']),8)

    async def test_national_cup_uses_verified_domestic_history(self):
        now=datetime.now(timezone.utc);ns=load()
        rows=[{'_id':team+str(i),'sport_key':'soccer_epl' if team=='a' else 'soccer_efl_champ','home_key':team,'away_key':'opponent','score_home':2,'score_away':1,'date':(now-timedelta(days=2+i)).isoformat(),'source':'OpenFootball'} for team in ('a','b') for i in range(8)]
        db=type('DB',(),{'observed_results':Store(rows)})()
        matches=[{'sport_key':'soccer_england_efl_cup','home_team':'A','away_team':'B','commence_time':(now+timedelta(days=1)).isoformat()}]
        result={}
        await ns['_enrich_engine_history'](db,matches,result)
        self.assertTrue(result['a|b']['history_cross_competition'])
        self.assertEqual(result['a|b']['history_home_competition'],'soccer_epl')
        self.assertEqual(result['a|b']['history_away_competition'],'soccer_efl_champ')
        self.assertEqual(len(db.observed_results.queries),1)
    async def test_cup_rejects_multiple_possible_domestic_leagues(self):
        now=datetime.now(timezone.utc);ns=load()
        rows=[{'_id':team+league+str(i),'sport_key':league,'home_key':team,'away_key':'opponent','score_home':2,'score_away':1,'date':(now-timedelta(days=2+i)).isoformat(),'source':'OpenFootball'} for team in ('a','b') for league in ('soccer_epl','soccer_efl_champ') for i in range(8)]
        db=type('DB',(),{'observed_results':Store(rows)})()
        matches=[{'sport_key':'soccer_england_efl_cup','home_team':'A','away_team':'B','commence_time':(now+timedelta(days=1)).isoformat()}]
        result={}
        await ns['_enrich_engine_history'](db,matches,result)
        self.assertEqual(result,{})

    async def test_cup_short_sample_is_scoped_and_flagged(self):
        now=datetime.now(timezone.utc)
        async def sample(league,count,conflict=False):
            ns=load()
            rows=[dict(_id=team+str(i), sport_key=league, home_key=team, away_key='other',
                       date=(now-timedelta(days=2+i*4)).isoformat(),score_home=1,score_away=0,
                       conflicting=conflict and i==0) for i in range(count) for team in ('a','b')]
            db=type('DB',(),{'observed_results':Store(rows)})()
            games=[dict(sport_key=league,home_team='A',away_team='B',
                        commence_time=(now+timedelta(days=1)).isoformat())]
            result={}
            await ns['_enrich_engine_history'](db,games,result)
            return result
        for league in ('soccer_uefa_europa_conference_league','soccer_uefa_europa_league','soccer_uefa_champs_league'):
            self.assertEqual((await sample(league,5))['a|b']['history_limited_cup'],league)
            self.assertFalse((await sample(league,6))['a|b']['history_limited_cup'])
            self.assertEqual(await sample(league,4),{})
            self.assertEqual(await sample(league,5,True),{})
        self.assertEqual(await sample('soccer_epl',5),{})

    def test_domestic_cup_scopes(self):
        scopes=load()['_engine_history_scopes']
        self.assertIn('soccer_epl',scopes('soccer_fa_cup'))
        self.assertIn('soccer_france_national',scopes('soccer_france_coupe_de_france'))
        self.assertNotIn('soccer_epl',scopes('soccer_uefa_europa_league'))

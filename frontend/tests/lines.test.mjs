import test from 'node:test'
import assert from 'node:assert/strict'
import {lineBoard} from '../src/utils/lineBoard.mjs'
const now=Date.parse('2026-12-01T10:00Z')
const book=(key,description='A',point=90.5,market='team_totals',age=0)=>({key,last_update:new Date(now-age).toISOString(),markets:[{key:market,outcomes:['Over','Under'].map(name=>({name,description,point,price:2}))}]})
const rows=(...bookmakers)=>lineBoard({commence_time:'2026-12-01T13:00Z',bookmakers},now)
test('exact team, period, line and duplicate operators',()=>{
 const r=rows(book('a'),book('b'),book('a'),book('c','B'),book('d','A',91.5),book('e','A',90.5,'team_totals_h1'))
 assert.equal(r.length,8)
 assert.equal(r.filter(x=>x.consensus===.5 && x.books===2).length,2)
})
test('unpaired, stale, refunded and unknown lines have no consensus',()=>{
 const b=book('a');b.markets[0].outcomes.pop()
 const r=rows(b,book('b'),book('c','A',90.5,'team_totals',22000000),book('d','A',90),book('e','A',90),book('g','A',90.5,'other'))
 assert.ok(r.every(x=>x.consensus===null))
 assert.equal(r.length,6)
})
test('best recent quote and no in-play leakage',()=>{
 const b=book('b');b.markets[0].outcomes[0].price=2.1
 assert.equal(rows(book('a'),b).find(x=>x.name==='Over').best.source,'b')
 assert.deepEqual(lineBoard({commence_time:new Date(now).toISOString(),bookmakers:[b]},now),[])
})
test('consensus requires complete team markets, excludes MMA',()=>{
 const match={home_team:'A',away_team:'B',sport_key:'tennis_atp',commence_time:'2026-12-01T13:00Z',
 bookmakers:['x','y'].map(key=>({key,last_update:new Date(now).toISOString(),markets:[
 {key:'h2h',outcomes:[{name:'A',price:1.5},{name:'B',price:3}]},
 {key:'spreads',outcomes:[{name:'A',point:-2.5,price:2},{name:'B',point:2.5,price:2}]}]}))}
 assert.equal(lineBoard(match,now).filter(r=>r.books===2).length,4)
 assert.equal(lineBoard({...match,sport_key:'soccer_epl'},now).find(r=>r.key==='h2h').consensus,null)
 assert.deepEqual(lineBoard({...match,sport_key:'mma_mixed_martial_arts'},now),[])
})
import {pricedForecasts} from '../src/utils/lineBoard.mjs'
test('model first with a single exact quote, never substitutes team, period or line',()=>{
 const r={market:'team_totals',pick:'A +90.5',pick_raw:'Over',pick_point:90.5,team:'A',estimated_win_probability:72,probability_source:'observed_score_scenarios_pilot',selection_available:true}
 const m={commence_time:'2026-12-01T13:00Z',sport_key:'basketball_nba',prediction:{multi_market:{analysis:[r,{...r,estimated_win_probability:98,probability_source:'bookmaker_consensus'}]}}}
 for(const bad of [book('x','B'),book('x','A',91.5),book('x','A',90.5,'team_totals_h1'),book('x','A',90.5,'team_totals',23000000)]) assert.equal(pricedForecasts({...m,bookmakers:[bad]},now).length,0)
 m.bookmakers=[book('x','A',90.5,'alternate_team_totals')]
 assert.deepEqual(pricedForecasts(m,now).map(x=>x.prob),[72])
 m.prediction.locked=true
 assert.equal(pricedForecasts(m,now).length,0)
})
import {leadForecasts} from '../src/utils/lineBoard.mjs'
test('keep legacy ranking when independent evidence, probability or price is weak',()=>{
 const r={market:'team_totals',pick:'A Under 90.5',pick_raw:'Under',pick_point:90.5,team:'A',estimated_win_probability:70,probability_source:'observed_score_scenarios_pilot',selection_available:true}
 const m={commence_time:'2026-12-01T13:00Z',sport_key:'basketball_nba',bookmakers:[book('x')],prediction:{recommendations:[{pick:'original'}],multi_market:{analysis:[r]}}}
 assert.equal(leadForecasts(m,now).length,1)
 for(const change of [{estimated_win_probability:69.99},{evidence_team_games:5},{evidence_level:'insufficient'},{selection_available:false}]){
   const data={...m,prediction:{...m.prediction,multi_market:{analysis:[{...r,...change}]}}}
   assert.equal(leadForecasts(data,now).length,0)
 }
 m.bookmakers[0].markets[0].outcomes[1].price=1.1
 assert.equal(leadForecasts(m,now).length,0)
 assert.deepEqual(m.prediction.recommendations,[{pick:'original'}])
})

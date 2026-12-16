import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { canShareEstimates, estimateMessage, winPercent } from '../src/lib/comboProbability.mjs';

const i18n={language:'fr', locale:'fr-FR',bet:s=>s,t:s=>s};
const start=Date.now(), expires=new Date(start+60000).toISOString();
const leg={match_id:'1',home_team:'Crystal Palace',away_team:'Sunderland',commence_time:expires,
  market:'spreads',market_label:'Handicap',pick:'Sunderland (+1.5)',pick_point:1.5,
  analysis_only:true,estimated_win_probability:82.74,pick_odds:null};

test('a single projection can be copied without prices or a bookmaker',()=>{
  const text=estimateMessage([leg],'Analyses',i18n);
  for(const s of ['82,74 %','Sunderland (+1.5)','Sans cote','Handicap']) assert.ok(text.includes(s));
  assert.doesNotMatch(text,/null|undefined|@|Cote totale/);
  assert.equal(winPercent({...leg,estimated_win_probability:null},i18n),'');
  assert.ok(canShareEstimates([leg],expires,start));
  for (const bad of [{locked:true},{is_live:true},{commence_time:new Date(start).toISOString()},{estimated_win_probability:null}])
    assert.equal(canShareEstimates([{...leg,...bad}],expires,start),false);
  assert.equal(canShareEstimates([leg],expires,start+60001),false);
});
test('builder allows a handicap without odds and swaps selections on the same match',()=>{
  const src=readFileSync(new URL('../src/pages/ComboBuilderPage.jsx',import.meta.url),'utf8');
  const f=vm.runInNewContext(src.slice(src.indexOf('const FRESH_MS'),src.indexOf('function savePayload'))+
    '\n;({normalizeCatalogue,applyPick,ticketMetrics,ticketUsable,marketGroup})');
  const match=f.normalizeCatalogue({matches:[{...leg,sport_key:'soccer_epl',picks:[leg,{...leg,pick:'Sunderland (-1.5)',pick_point:-1.5},{...leg,locked:true}]}]}).matches[0];
  const [a,b,c]=match.picks;
  assert.equal(f.marketGroup(a),'handicap');
  const chosen=f.applyPick([],match,a,start);
  assert.equal(chosen.length,1);
  assert.ok(f.ticketUsable(chosen,start,start));
  assert.equal(f.ticketMetrics(chosen).totalOdds,null);
  assert.equal(f.applyPick(chosen,match,b,start)[0].pick_point,-1.5);
  assert.equal(f.applyPick([],match,c,start).length,0);
  assert.equal(f.applyPick([],match,a,start+60000).length,0);
});
test('a handicap present only on match detail is selectable after expansion',()=>{
  const src=readFileSync(new URL('../src/pages/ComboBuilderPage.jsx',import.meta.url),'utf8');
  const f=vm.runInNewContext(src.slice(src.indexOf('const FRESH_MS'),src.indexOf('function savePayload'))+
    '\n;({withDetailMarkets,applyPick})');
  const match={...leg,sport_key:'soccer_epl',picks:[]};
  const prediction={match_id:'1',multi_market:{analysis:[leg],choices:[leg]}};
  const prob=r=>r.estimated_win_probability;
  const expanded=f.withDetailMarkets(match,{prediction},prob);
  assert.equal(expanded.picks.length,1);
  assert.equal(f.applyPick([],expanded,expanded.picks[0],start)[0].pick,'Sunderland (+1.5)');
  for (const flag of [{locked:true},{is_live:true},{match_id:'other'},{analysis_snapshot:{archived:true}}])
    assert.equal(f.withDetailMarkets(match,{prediction:{...prediction,...flag}},prob),match);
});

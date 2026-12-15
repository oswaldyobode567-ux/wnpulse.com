import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const source=readFileSync(new URL('../src/components/MatchCard.jsx',import.meta.url),'utf8');
const start=source.indexOf('function finiteNumber(');const finite=source.slice(start,source.indexOf('\n}',start)+2);
const helpers=source.slice(source.indexOf('export function marketWinProbability'),source.indexOf('export function MultiMarketBoard')).replaceAll('export function','function');
const context={};vm.createContext(context);vm.runInContext(finite+'\n'+helpers,context);
test('highest absolute probability among result, double chance and totals comes first',()=>{
 const handicap={market:'spreads',estimated_win_probability:99,pick_odds:1.3};
 const total={market:'totals',confidence:70,pick_odds:1.5};
 const chance={market:'double_chance',estimated_win_probability:85,pick_odds:1.25};
 assert.equal(context.preferredDetailChoice([handicap,total,chance]),chance);
});
test('93.7 percent calculated total outranks 81.3 percent quoted total',()=>{
 const quoted={market:'totals',estimated_win_probability:81.3,pick_odds:2.6};
 const calculated={market:'totals',estimated_win_probability:93.7,analysis_only:true,selection_available:false};
 assert.equal(context.preferredDetailChoice([quoted,calculated]),calculated);
 assert.equal(calculated.pick_odds,undefined);
});
test('unknown conditional probabilities are not ranked as absolute win probabilities',()=>{
 const real={market:'h2h',confidence:70,pick_odds:1.7};
 assert.equal(context.preferredDetailChoice([{market:'double_chance',confidence:99,probability_basis:'conditional_on_no_draw',pick_odds:1.3},real]),real);
});

const summarySource=source.slice(source.indexOf('export function observedSummary'),source.indexOf('export function MatchInsights')).replaceAll('export function','function');
vm.runInContext(summarySource,context);
test('sport summary reports real samples only and preserves zero goals',()=>{
 const data={status:'ready',metric_family:'football',home:{overall:{played:6,wins:4,goals_for:2,goals_against:0}},away:{overall:{played:0,wins:0}}};
 const rows=context.observedSummary(data);
 assert.equal(rows.length,1);
 assert.equal(rows[0].goalsAgainst,0);
 assert.equal(rows[0].played,6);
 assert.equal(context.observedSummary({status:'unavailable'}).length,0);
});

test('opening summary follows current qualified engine order, not archived pick or unverified calculations',()=>{
 const a={market:'spreads',pick:'A',pick_odds:1.45,estimated_win_probability:76,best_bookmaker:'A',num_books:2,quote_status:'fresh'};
 const b={market:'totals',pick:'B',pick_odds:1.70,estimated_win_probability:59.8,best_bookmaker:'A',num_books:2,quote_status:'fresh'};
 const stale={...a,pick:'old',quote_status:'stale'};
 const theoretical={...a,pick:'no quote',analysis_only:true};
 const payload={multi_market:{choices:[stale,theoretical,a,b]},market:'totals',pick:'Published'};
 const rows=context.currentMarketPreview(payload);
 assert.equal(rows.length,2);assert.equal(rows[0],a);assert.equal(rows[1],b);
 assert.equal(context.currentMarketPreview({recommendations:[a,{...b,market:'h2h'},{...b,best_bookmaker:null}]}).length,1);
 assert.equal(context.currentMarketPreview({...payload,analysis_snapshot:{archived:true}}).length,0);
 assert.equal(context.currentMarketPreview({...payload,is_live:true}).length,0);
});

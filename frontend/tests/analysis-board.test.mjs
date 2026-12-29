import test from 'node:test';
import assert from 'node:assert/strict';
import {analysisBoard,breakEven} from '../src/utils/analysisBoard.mjs';

const now = Date.parse("2026-03-01T10:00:00Z");
const match = {sport_key:'soccer_epl',commence_time:new Date(now+3600000).toISOString()};
const line = (market,pick,p,extra={}) => ({
  market,pick,estimated_win_probability:p,quote_updated_at:new Date(now).toISOString(),
  verified_price:true,analysis_only:true,pick_odds:1.55,...extra
});
const one=line("totals","Plus de 1.5 buts",75,{pick_point:1.5});
const two=line("totals","Moins de 3.5 buts",73);
const three=line("h2h","Alpha",71);
const four=line("btts","Oui",65);
test("three different markets before a second threshold, without modifying input",()=>{
  const data = Object.freeze([two,one,three,four]);
  const result=analysisBoard(match,{priced_analysis:data},[one],[],now);
  assert.deepEqual(result.priced,[one,three,four,two]);
  assert.deepEqual(result.other,[]);
  assert.deepEqual(data,[two,one,three,four]);
});
test("no repricing of published selections and no invalid, speculative or expired prices",()=>{
  const rejected=[{pick_odds:1.02},{synthetic:true},{analysis_only:false},{verified_price:false},
    {quote_updated_at:new Date(now-5400001).toISOString()},{quote_updated_at:new Date(now+1).toISOString()},
    {estimated_win_probability:NaN},{quote_updated_at:null}].map((x,i)=>line("h2h",String(i),70,x));
  const result=analysisBoard(match,{priced_analysis:[...rejected,one,two]},[],
    [{...one,pick:"Plus de 1,5 buts",pick_point:"1.5"}],now);
  assert.deepEqual(result.priced,[two]);
});
test("no current quotes after kickoff or when locked or archived",()=>{
  for (const flags of [{locked:true},{analysis_snapshot:{archived:true}},{is_live:true},{is_finished:true}])
    assert.deepEqual(analysisBoard(match,{priced_analysis:[one],...flags},[],[],now).priced,[]);
  assert.deepEqual(analysisBoard(match,{priced_analysis:[one]},[],[],now+3600000).priced,[]);
});
test("statistical estimates preserve low-information lines without putting them first",()=>{
  const low=line("team_totals","Beta",98,{pick_odds:1.02});
  const open=line("btts","Non",52);
  const result=analysisBoard(match,{priced_analysis:[low]},[low,open],[],now);
  assert.deepEqual(result,{priced:[],other:[open,low]});
});
test("break-even percentage accounts for stake refunds",()=>{
  assert.equal(breakEven({push_probability:10,pick_odds:1.50}),60);
  assert.equal(breakEven({push_probability:0,pick_odds:2}),50);
  assert.equal(breakEven({pick_odds:2}),null);
});

import test from "node:test";
import assert from "node:assert/strict";
import {footballForm} from "../src/lib/footballForm.mjs";
const recent=[1,2,3].map(id=>({id,date:"2026-03-0"+id,venue:"away",score_home:2,score_away:id}));
const match={metric_family:"football",home:{recent},away:{recent:[...recent,...recent,{...recent[0],id:5,date:"2026-03-04"}]}};
const read=data=>footballForm(data,"2026-03-04",Date.parse("2026-03-10"));
test("form excludes duplicates and future games and uses each team's venue",()=>{
  assert.deepEqual(read(match).teams[1],{matches:3,won:1,drawn:1,lost:1,last:"2026-03-03",goals_for:6,goals_against:6});
  assert.equal(read({...match,home:{recent:recent.slice(0,2)}}),null);
});
test("form uses one source, preferring recent observations on both sides",()=>{
  const row={matches:10,last:"2026-03-03"};
  const form={home:row,away:row,source:"Bzzoiro"};
  const enriched={...match,football_context:{form}};
  assert.equal(read(enriched).source,"Bzzoiro");
  form.home={...row,last:"2026-03-01"};
  assert.equal(read(enriched).teams[1].matches,3);
  assert.equal(read({football_context:{form}}).source,"Bzzoiro");
});

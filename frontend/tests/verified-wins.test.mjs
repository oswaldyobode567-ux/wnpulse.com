import {test} from "node:test";
import assert from "node:assert/strict";
import {verifiedWins} from "../src/lib/verifiedWins.mjs";
const now = Date.parse("2026-12-22T13:00:00Z");
const row={id:"p1", home_team:"A",away_team:"B",pick:"A",pick_odds:1.75,result:"won",status:"won",
  result_verified:true,final_score:"3-2",published_at:"2026-12-22T08:00:00Z",
  start_time:"2026-12-22T10:00:00Z",settled_at:"2026-12-22T12:00:00Z"};
test("only verified winners published before kickoff can promote Pro",()=>{
  for (const change of [{result:"lost"},{result:"void"},{status:"pending"},{result_verified:false},
    {final_score:""},{settled_at:null},{published_at:row.start_time},{pick_odds:1},{settled_at:"2032-01-01"}]) {
    assert.deepEqual(verifiedWins({example:{...row,...change}},now),[]);
  }
  assert.deepEqual(verifiedWins({example:row},now),[row]);
});
test("no fall-through to a stale example and at most three distinct matches",()=>{
  assert.deepEqual(verifiedWins({examples:[],example:row},now),[]);
  const examples=[row,{...row,id:"dup"},...[1,2,3].map(n=>({...row,id:"match"+n,home_team:"team"+n}))];
  assert.deepEqual(verifiedWins({examples},now).map(r=>r.id),["p1","match1","match2"]);
});

import assert from "node:assert/strict";
import test from "node:test";
import {currentDisplay} from "../src/lib/dailyDisplay.mjs";

const now = Date.parse("2027-01-02T13:00:00Z");
const later = new Date(now+3600000).toISOString();
const ticket = {proposal:"a",result:"pending",start:later,active:true,valid_until:later};
const review = {proposal:"a",decision:"accepted",commence_time:later};
const data = {tickets:[ticket],archive:[{proposal:"a",changes:[{}]}],reviews:[review]};
test("a started single leaves every list without waiting for the server",()=>{
  const visible = currentDisplay(data,now,false);
  assert.equal(visible.tickets.length,1);
  assert.equal(visible.reviews.length,1);
  const started = currentDisplay(data,Date.parse(later),false);
  for(const key of ["tickets","reviews","archive"]) assert.deepEqual(started[key],[]);
  const done = currentDisplay({...data,tickets:[{...ticket,result:"lost"}]},now,false);
  assert.deepEqual(done.tickets,[]);
  assert.deepEqual(done.reviews,[]);
});
test("only a currently confirmed ticket or opportunity can display a review",()=>{
  const response={...data,tickets:[],opportunities:[ticket],reviews:[review,
    {...review,proposal:"outside"}, {...review,decision:"history"}]};
  assert.deepEqual(currentDisplay(response,now,false).reviews,[review]);
  assert.deepEqual(currentDisplay(response,now,true).reviews,[]);
  assert.deepEqual(currentDisplay({...data,tickets:[{...ticket,active:false}]},now,false).reviews,[]);
  assert.deepEqual(currentDisplay({...data,tickets:[{...ticket,valid_until:new Date(now).toISOString()}]},now,false).reviews,[]);
});

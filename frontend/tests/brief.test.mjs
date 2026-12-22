import test from "node:test";
import assert from "node:assert/strict";
import {formSample} from "../src/lib/matchBrief.mjs";
import {publicRead} from "../src/lib/publicRead.mjs";
const recent=[0,1,2,3].map((n,i)=>({id:i+1,date:"2020-01-01",venue:i?"away":"home",score_home:1,score_away:n}));
const read=(rows,family="football")=>formSample({metric_family:family,away:{recent:rows}},"away","2022-01-01");
test("visitor goals and thresholds use the venue sample",()=>{
 assert.deepEqual(read(recent),{n:3,venue:true,scored:2,conceded:1,wins:67,total:3,both:100,over:[100,67,33]});
 assert.equal(read(recent.slice(0,3)).venue,false);
});
test("no small, duplicated, future, incomplete or other sport samples",()=>{
 assert.equal(read([recent[1],recent[1],recent[2],{...recent[3],score_home:null},{...recent[0],date:"2022-01-01"}]),null);
 assert.equal(read(recent,"basketball"),null);
});
test("public relay retries without credentials",async t=>{
 const urls=[];
 t.mock.method(globalThis,"fetch",async (url,options)=>{
   assert.equal(options.credentials,"omit"); urls.push(url);
   return new Response("[]",{status:urls.length===1?503:200});
 });
 await publicRead("/discovery/fixtures",{base:"/api",relay:true,signal:new AbortController().signal,wait:async()=>{}});
 assert.deepEqual(urls,["/api/discovery/fixtures","/gateway/discovery/fixtures"]);
});

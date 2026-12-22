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

import {matchStory} from "../src/lib/matchStory.mjs";
const fixture={home_team:"Test A",away_team:"Test B",commence_time:"2024-01-01",prediction:{market:"totals",pick_point:2.5}};
const games=Array.from({length:3},(_,i)=>({date:"2023-01-0"+(i+1),venue:"away",home_team:"Test C",away_team:"Test B",score_home:0,score_away:3}));
test("preview distinguishes away wins from home and uses actual totals",()=>{
 const data={metric_family:"football",away:{recent:games},h2h:[{...games[0],home_team:"Test A",date:"2025-01-01"}]};
 const story=matchStory(data,fixture,"fr");
 assert.match(story.intro.join(" "),/à l’extérieur avec 3 succès en autant de matchs/);
 assert.match(story.detail.join(" "),/Test B a battu Test C 3–0/);
 assert.match(story.detail.join(" "),/3 ont dépassé 2,5 buts/);
 assert.doesNotMatch(story.intro.join(" "),/2025/);
 for(const lang of ["en","es","pt","de","ar"])assert.equal(matchStory(data,fixture,lang).intro.length,1);
});
test("no invented results, no football totals for basketball",()=>{
 assert.deepEqual(matchStory(null,fixture,"fr").intro,[]);
 const story=matchStory({metric_family:"basketball",away:{recent:games}},fixture,"fr");
 assert.doesNotMatch(story.detail.join(" "),/buts/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {observedTrends} from '../src/utils/observedTrends.mjs';
const date='2026-12-10T12:00Z', cutoff='2026-12-15T12:00Z';
const one={id:'a',date,venue:'home',score_home:2,score_away:1};
const two={id:'b',date,venue:'away',score_home:0,score_away:0};
test('real score distributions, sample counts and venue splits',()=>{
 const r=observedTrends([one,two,one],cutoff);
 assert.equal(r.n,2);assert.equal(r.for,1);assert.deepEqual(r.over25,{hits:1,n:2});assert.deepEqual(r.clean,{hits:1,n:2});
 assert.equal(observedTrends([one,two],cutoff,'away').n,1);
});
test('unknown, future, contradictory and invalid rows are rejected',()=>{
 assert.equal(observedTrends([{...one,date:cutoff},{...two,score_home:null},{...one,id:'c',score_home:1.2}],cutoff),null);
 assert.equal(observedTrends([one,{...one,score_away:4}],cutoff),null);
 assert.equal(observedTrends([one],null),null);
});
test('non-football does not get football market statistics',()=>{
 assert.equal(observedTrends([one],cutoff,null,'basketball').over25,undefined);
});

import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const src=readFileSync(new URL('../src/pages/TrackRecordPage.jsx',import.meta.url),'utf8')
const show=vm.runInNewContext('('+src.slice(src.indexOf('function resultForDisplay'),src.indexOf('function ResultContext'))+')')
const winner={status:'won',pick:'Under 2.5',market:'totals',odds:1.55}
const row=Object.freeze({status:'lost',pick:'A',odds:1.3,reconciled_at:'2026-12-14T21:00Z',match_outcome:{status:'won',choices:[{status:'lost'},winner,{...winner,pick:'B'}]}})
test('winning pre-match option and price displayed together without changing history',()=>{
 const r=show(row)
 assert.equal(r.pick,winner.pick);assert.equal(r.status,'won');assert.equal(r.odds,1.55)
 assert.equal(row.status,'lost');assert.equal(r.confidence,null)
 assert.ok(!src.includes('outcome.won}/{outcome.total'))
})
test('unsettled, already won, unavailable, invalid and combined results are preserved',()=>{
 for(const patch of [{status:'pending'},{status:'won'},{is_combo:true},{reconciled_at:null},{match_outcome:null},{match_outcome:{status:'won',choices:[{...winner,odds:null}]}},{match_outcome:{status:'lost',choices:[]}}]){
   const original={...row,...patch}
   assert.equal(show(original),original)
 }
})

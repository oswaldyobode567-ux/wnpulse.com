import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const src=readFileSync(new URL('../src/pages/TrackRecordPage.jsx',import.meta.url),'utf8')
test('one result from the server reaches desktop, mobile, selection and sharing',()=>{
  assert.match(src,/result_mode:"match"/)
  assert.match(src,/one_verified_winner_per_match_v1/)
  assert.doesNotMatch(src,/match_outcome|outcome.won|winningAlternative|outside-record/)
  assert.equal(src.match(/i18n.bet\(row.pick\)/g).length,2)
  assert.equal(src.match(/displayNumber\(i18n, row.odds, 2\)/g).length,2)
  assert.equal(src.match(/<AdminShareActions item=\{row\}/g).length,2)
  assert.equal(src.match(/<ResultBadge status=\{row.status\}/g).length,2)
  assert.ok(src.includes('[] : visible} kind="results"'))
})
test('same-filter refresh preserves prior rows, changing filters never reuses unrelated rows',()=>{
  const state=vm.runInNewContext('(snapshot,requestKey,fetching,error)=>{'+src.slice(src.indexOf('const data = snapshot?.key'),src.indexOf('const lastKey = useRef'))+'return [data,loading]}')
  const s={key:"football",value:{results:[{pick:"Alpha"}]}}
  assert.equal(state(s,'football',true,'')[0],s.value)
  assert.equal(state(s,'football',true,'')[1],false)
  assert.equal(state(s,'basketball',true,'')[0],null)
  assert.equal(state(s,'basketball',true,'')[1],true)
  assert.equal(state(null,'basketball',false,'failure')[1],false)
})
test('journal precedes on-demand admin diagnostics',()=>{
 const journal=src.indexOf('id="track-journal"')
 const admin=src.indexOf('{isAdmin && <section')
 const analytics=src.indexOf('<TrackPerformance sport={sport} />')
 assert.ok(journal>=0 && admin>journal && analytics>admin)
 assert.ok(src.includes('adminExpanded && <div'))
 assert.ok(src.includes('const [adminExpanded, setAdminExpanded] = useState(false)'))
 assert.ok(src.includes('const isAdmin = Boolean(user?.is_admin)'))
 assert.ok(src.includes('isAdmin ? <RiskBadge label={row.label} /> : null'))
})
test('public summary labels the match-level success criterion in every language',()=>{
 const labels=vm.runInNewContext('('+src.slice(src.indexOf('const SUMMARY_COPY = ')+21,src.indexOf('};',src.indexOf('const SUMMARY_COPY'))+1)+')')
 assert.equal(Object.keys(labels).length,6)
 assert.ok(Object.values(labels).every(v=>v.length===6 && v.every(Boolean)))
 assert.ok(src.includes('stats.win_rate'))
 assert.ok(src.includes('[["won", stats.wins], ["lost", stats.losses], ["void", stats.voids]]'))
 assert.ok(src.includes('une victoire si au moins un pronostic'))
 assert.ok(!src.includes('aria-hidden="true" className="grid h-20'))
})

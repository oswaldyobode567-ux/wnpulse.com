import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../src/lib/comboRequest.js',import.meta.url),'utf8')
  .replace(/^import .*$/m,'').replaceAll('export function','function');
const generate = (post, timer=queueMicrotask) => vm.runInNewContext(source+'\ngeneratePersonalCombo',
  {api:{post},setTimeout:timer,clearTimeout});
const failure = status => ({response:{status}});
test('five requests, including a 503, keep exactly the same preferences',async()=>{
  const payload={period:'weekend',leagues:['league'],excluded_match_ids:['id']};
  let calls=0;
  const request=generate(async(url,body)=>{
    assert.equal(url,'/combos/personalized');
    assert.equal(body,payload);
    if (++calls===2) throw failure(503);
    return 'ok';
  });
  for (let i=0;i<5;i++) assert.equal(await request(payload,new AbortController().signal),'ok');
  assert.equal(calls,6);
});
test('bounded retry, no replay for validation, access or quota errors',async()=>{
  for (const status of [401,403,422,429,502,503,504]) {
    let calls=0;
    const request=generate(async()=>{calls++; throw failure(status)});
    await assert.rejects(request({}));
    assert.equal(calls,status>=500?2:1);
  }
});
test('changing filters during the backoff cancels the obsolete request',async()=>{
  const abort=new AbortController();
  let calls=0;
  const request=generate(async()=>{calls++; throw failure(503)},()=>setTimeout(()=>abort.abort(),0));
  await assert.rejects(request({},abort.signal));
  assert.equal(calls,1);
});
test('honor short explicit pauses only, keeping the filters', async () => {
  for (const delay of [2, 60]) {
    let calls=0;
    const run=generate(async () => {
      if (++calls===1) throw {response:{status:429,headers:{'retry-after':String(delay)}}};
      return 'ok';
    });
    if (delay===2) assert.equal(await run({}),'ok');
    else await assert.rejects(run({}));
    assert.equal(calls,delay===2?2:1);
  }
});

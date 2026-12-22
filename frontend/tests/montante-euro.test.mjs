import test from 'node:test';
import assert from 'node:assert/strict';
import {initialEuro,toCycleUnits,cycleMoney} from '../src/utils/montanteEuro.mjs';
test('theoretical EUR amounts preserve archived units and signs',()=>{
  assert.equal(toCycleUnits(initialEuro),10000);
  assert.equal(cycleMoney(10000,'fr-FR').replace(/\s/g,''),'15,00€');
  assert.equal(cycleMoney(toCycleUnits(17.51),'en-US'),'€17.51');
  assert.equal(cycleMoney(-5000,'en-US'),'-€7.50');
  assert.equal(cycleMoney(null,'en-US'),'—');
});

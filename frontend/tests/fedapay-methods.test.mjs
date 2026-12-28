import test from 'node:test';
import assert from 'node:assert/strict';
import { fedapayAdvice } from '../src/lib/fedapayMethods.mjs';

test('CI offers MTN while SN and NG have no mobile network advice', () => {
  for (const language of ['fr','en','es','pt','de','ar']) {
    const advice = fedapayAdvice('CI', language);
    assert.equal(advice.networks, 'MTN Mobile Money');
    assert.match(advice.warning, /Wave/);
    assert.match(advice.card, /Visa/);
    for (const code of ['SN', 'NG']) {
      assert.equal(fedapayAdvice(code, language).networks, null);
      assert.equal(fedapayAdvice(code, language).warning, null);
    }
  }
});

test('existing documented alternatives remain visible, unknown countries do not get guessed operators', () => {
  assert.match(fedapayAdvice('BJ','fr-FR').networks, /MTN Mobile Money, Moov Money, Celtiis/);
  assert.match(fedapayAdvice('TG','fr').networks, /Mixx by Yas, Moov Money/);
  assert.equal(fedapayAdvice('NE','fr').networks, 'Airtel Money');
  assert.equal(fedapayAdvice('BJ','fr').warning, null);
  assert.equal(fedapayAdvice('ML','fr').networks, null);
  assert.equal(fedapayAdvice('', 'fr'), null);
});

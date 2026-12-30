import test from 'node:test';
import assert from 'node:assert/strict';
import { fedapayAdvice, METHOD_LABELS } from '../src/lib/fedapayMethods.mjs';

test('Free Money maps to Free Sénégal and MTN remains specific to CI', () => {
  for (const language of ['fr','en','es','pt','de','ar']) {
    const advice = fedapayAdvice('CI', language);
    assert.equal(advice.networks, 'MTN Mobile Money');
    assert.match(advice.warning, /Wave/);
    assert.match(advice.card, /Visa/);
    assert.equal(METHOD_LABELS.free_sn, 'Free Money');
    assert.equal(fedapayAdvice('SN', language).networks, 'Free Sénégal');
    assert.equal(fedapayAdvice('SN', language).warning, null);
    assert.equal(fedapayAdvice('NG', language).networks, null);
    assert.equal(fedapayAdvice('NG', language).warning, null);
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

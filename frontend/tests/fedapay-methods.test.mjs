import test from 'node:test';
import assert from 'node:assert/strict';
import { africanPaymentMethods, fedapayAdvice, METHOD_LABELS } from '../src/lib/fedapayMethods.mjs';

test('Free Money maps to Free Sénégal and MTN remains specific to CI', () => {
  for (const language of ['fr','en','es','pt','de','ar']) {
    for (const code of ['BJ', 'TG', 'CI', 'SN', 'NE']) {
      assert.doesNotMatch(JSON.stringify(fedapayAdvice(code, language)), /Visa|Mastercard|فيزا|ماستركارد/i);
    }
    const advice = fedapayAdvice('CI', language);
    assert.equal(advice.networks, 'MTN Mobile Money');
    assert.equal(METHOD_LABELS.free_sn, 'Free Money');
    assert.equal(fedapayAdvice('SN', language).networks, 'Free Sénégal');
    assert.equal(fedapayAdvice('NG', language).networks, null);
  }
});

test('existing documented alternatives remain visible, unknown countries do not get guessed operators', () => {
  assert.match(fedapayAdvice('BJ','fr-FR').networks, /MTN Mobile Money, Moov Money, Celtiis/);
  assert.match(fedapayAdvice('TG','fr').networks, /Mixx by Yas, Moov Money/);
  assert.equal(fedapayAdvice('NE','fr').networks, 'Airtel Money');
  assert.equal(fedapayAdvice('ML','fr').networks, null);
  assert.equal(fedapayAdvice('', 'fr'), null);
});

test('stale FedaPay card offers are hidden while Stripe cards remain available', () => {
  assert.deepEqual(africanPaymentMethods({card: 'fedapay'}), {});
  assert.deepEqual(africanPaymentMethods({card: 'fedapay', mtn_ci: 'fedapay'}), {mtn_ci: 'fedapay'});
  const both = {free_sn: 'fedapay', card: 'stripe'};
  assert.deepEqual(africanPaymentMethods(both), both);
  assert.equal(METHOD_LABELS.airtel_ne, 'Airtel Money');
});

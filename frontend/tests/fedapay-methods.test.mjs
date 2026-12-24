import test from 'node:test';
import assert from 'node:assert/strict';
import { fedapayAdvice } from '../src/lib/fedapayMethods.mjs';

test('CI and SN advise only the documented mobile network in all languages', () => {
  for (const language of ['fr','en','es','pt','de','ar']) {
    for (const [country, network] of [['CI','MTN Mobile Money'],['SN','Free Sénégal']]) {
      const advice = fedapayAdvice(country, language);
      assert.equal(advice.networks, network);
      assert.match(advice.warning, /Wave/);
      assert.match(advice.warning, /Orange Money/);
      assert.match(advice.card, /Visa/);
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

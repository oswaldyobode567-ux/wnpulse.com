import test from 'node:test';
import assert from 'node:assert/strict';
import {sportBrief} from '../src/utils/sportBrief.mjs';
test('no partial scores or missing probabilities are imputed',()=>{
  assert.equal(sportBrief('fr',{}, {multi_market:{expected_home_goals:1}}), '');
});
test('six locales distinguish points and goals',()=>{
  const match={home_team:'A',away_team:'B'};
  for (const lang of ['fr','en','es','de','pt','ar']) {
    const make=metric_family=>sportBrief(lang,match,{multi_market:{metric_family,expected_home_goals:2,expected_away_goals:0}});
    assert.notEqual(make('hockey'),make('basketball'));
    assert.equal(make('hockey'),make('football'));
    assert.match(make('hockey'),/A .* – B /);
  }
});

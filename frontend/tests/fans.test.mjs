import test from "node:test";
import assert from "node:assert/strict";
import {fanCopy, sportsText} from "../src/lib/fanCopy.mjs";

test("member copy covers all six languages and communicates uncertainty", () => {
  const versions = ["fr", "en", "es", "pt", "de", "ar"].map(fanCopy);
  assert.equal(new Set(versions.map(v => v.series)).size, 6);
  for (const v of versions) {
    assert.ok(Object.values(v).every(s => s?.trim()));
    assert.ok(v.risk.length > 20);
  }
  assert.equal(fanCopy("en-GB").series, fanCopy("en").series);
});
test("editorial snippets retain sport and omit technical sentences", () => {
  assert.equal(sportsText("Match à suivre. Le moteur vérifie les sources. Cotes variables."), "Match à suivre. Cotes variables.");
  for (const text of ["API unavailable", "El modelo", "O algoritmo", "Datenquellen API", "المصادر", null]) {
    assert.equal(sportsText(text), "");
  }
});

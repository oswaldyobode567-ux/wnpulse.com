import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AFRICAN_COUNTRIES } from "../src/lib/africanCountries.mjs";
import { PAYMENT_COUNTRIES, EUR_COUNTRIES, EUROPEAN_COUNTRIES, INTERNATIONAL_COUNTRIES } from "../src/lib/paymentCountries.mjs";

test("billing countries are unique, localized and separate from the African checkout", () => {
  assert.equal(new Set(PAYMENT_COUNTRIES).size, PAYMENT_COUNTRIES.length);
  for (const country of AFRICAN_COUNTRIES) assert.ok(!EUR_COUNTRIES.includes(country));
  for (const country of ["US", "CA", "MX", "BR", "IN", "SG", "KR", "AU", "NZ", "FR"]) {
    assert.ok(EUR_COUNTRIES.includes(country));
  }
  for (const locale of ["fr", "en", "es", "de", "pt", "ar"]) {
    const names = new Intl.DisplayNames(locale, {type: "region"});
    for (const code of PAYMENT_COUNTRIES) assert.ok(names.of(code));
  }
});

test("the public catalog matches the checkout service", () => {
  const server = readFileSync(new URL("../../backend/server.py", import.meta.url), "utf8");
  for (const [region, codes] of [["EUROPE", EUROPEAN_COUNTRIES], ["AFRICA", AFRICAN_COUNTRIES],
    ["INTERNATIONAL", INTERNATIONAL_COUNTRIES]]) {
    const declaration = server.split(region + "_PAYMENT_COUNTRIES = frozenset(")[1].split(")")[0];
    assert.deepEqual(new Set(declaration.match(/\b[A-Z]{2}\b/g)), new Set(codes));
  }
});

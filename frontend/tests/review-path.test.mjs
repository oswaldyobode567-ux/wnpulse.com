import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { AFRICAN_COUNTRIES } from "../src/lib/africanCountries.mjs";
import visitorRegion from "../api/visitor-region.js";

test("logging in to review preserves the intent without accepting arbitrary destinations", () => {
  const src = readFileSync(new URL("../src/lib/journey.js",import.meta.url),"utf8");
  const ctx = { URLSearchParams };
  vm.runInNewContext(src.slice(src.indexOf("export function proIntent")).replaceAll("export function","function"),ctx);
  assert.equal(ctx.destinationAfterAuth("?next=avis"),"/avis#donner");
  assert.equal(ctx.destinationAfterAuth("?next=https://example.com"),"/app");
  assert.equal(ctx.destinationAfterAuth("?next=pro&reference=PE-AABBCCDD"),"/app/abonnement?payment=return&reference=PE-AABBCCDD");
});

function detect(country, language = "fr") {
  let data;
  const req = {
    headers: {"x-vercel-ip-country": country, "accept-language": language},
    query: {country: "BJ"},
  };
  visitorRegion(req, {
    setHeader(name, value) { assert.equal(name, "Cache-Control"); assert.equal(value, "private, no-store"); },
    status(code) { assert.equal(code, 200); return this; },
    json(value) { data = value; },
  });
  return data;
}

test("African IP countries receive Telegram even with a European browser language", () => {
  for (const country of ["BJ", "CI", "SN", "MA", "EG", "NG", "KE", "ZA", "MG", "CD"]) {
    assert.equal(detect(country, "de-DE").telegramUrl, "https://t.me/wnplus", country);
  }
  assert.equal(detect("BJ").language, "fr");
});

test("no Telegram link outside Africa or when edge detection fails", () => {
  for (const country of ["DE", "FR", "GB", "CA", "US", "JP", "BR", "AU", "XX", "ZZ", "", undefined, ["BJ"]]) {
    assert.equal("telegramUrl" in detect(country, "fr-BJ"), false, String(country));
  }
  assert.equal(detect("DE").language, "de");
});

test("the two public invitations use only the region-provided URL", () => {
  for (const page of ["RegisterPage", "LandingPage"]) {
    const source = readFileSync(new URL("../src/pages/"+page+".jsx",import.meta.url),"utf8");
    assert.doesNotMatch(source, /t\.me\/wnplus/);
    assert.match(source, /const telegramUrl = useRegionalTelegram\(\)/);
    assert.match(source, /\{telegramUrl && <(?:aside|div)/);
    assert.match(source, /<a href=\{telegramUrl\} target="_blank" rel="noopener noreferrer"/);
  }
});

test("the public HTML does not disclose the regional channel", () => {
  for (const file of ["index.html", "public/index.html"]) {
    const source = readFileSync(new URL("../"+file,import.meta.url), "utf8");
    assert.doesNotMatch(source, /t\.me\/wnplus/);
  }
});

test("the standalone visitor function agrees with the African country list for all country codes", () => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (const a of alphabet) for (const b of alphabet) {
    const code = a+b;
    assert.equal(Boolean(detect(code).telegramUrl), AFRICAN_COUNTRIES.includes(code), code);
  }
});

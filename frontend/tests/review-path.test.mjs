import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

test("logging in to review preserves the intent without accepting arbitrary destinations", () => {
  const src = readFileSync(new URL("../src/lib/journey.js",import.meta.url),"utf8");
  const ctx = { URLSearchParams };
  vm.runInNewContext(src.slice(src.indexOf("export function proIntent")).replaceAll("export function","function"),ctx);
  assert.equal(ctx.destinationAfterAuth("?next=avis"),"/avis#donner");
  assert.equal(ctx.destinationAfterAuth("?next=https://example.com"),"/app");
  assert.equal(ctx.destinationAfterAuth("?next=pro&reference=PE-AABBCCDD"),"/app/abonnement?payment=return&reference=PE-AABBCCDD");
});

test("no regional Telegram invitation in the public acquisition funnel", () => {
  for (const path of ["index.html","public/index.html","src/pages/RegisterPage.jsx","src/pages/LandingPage.jsx"]) {
    assert.doesNotMatch(readFileSync(new URL("../"+path,import.meta.url),"utf8"), /t\.me\/wnplus|Rejoin(?:s|dre).*canal Telegram/i);
  }
});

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

test("the public invitations point to the WinPulse Telegram channel", () => {
  for (const page of ["RegisterPage", "LandingPage"]) {
    const source = readFileSync(new URL("../src/pages/"+page+".jsx",import.meta.url),"utf8");
    const links = source.match(/<a href="https:\/\/t\.me\/wnplus"[^>]*/g) || [];
    assert.equal(links.length, 1, page);
    assert.match(links[0], /target="_blank" rel="noopener noreferrer"/);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { telegramSupportLink, paymentSupportLink } from "../src/lib/support.mjs";

test("private support always opens the WinPulse conversation", () => {
  assert.equal(telegramSupportLink(), "https://t.me/wnpulse");
  for (const draft of ["Bonjour & merci !", "Zahlung abgelehnt", "مشكلة في الدفع"]) {
    const url = new URL(paymentSupportLink("PE-ABC12345", draft));
    assert.equal(url.origin + url.pathname, "https://t.me/wnpulse");
    assert.deepEqual([...url.searchParams], [["text", draft + "\nPE-ABC12345"]]);
  }
});

test("reject malformed references, personal details and injected parameters", () => {
  for (const bad of [null, "", "private@example.org", "+49123456789", "PE-12345678&url=fake", "cs_live_example"])
    assert.equal(paymentSupportLink(bad), "https://t.me/wnpulse");
  assert.equal(paymentSupportLink("PE-ABC12345"), "https://t.me/wnpulse?text=PE-ABC12345");
});

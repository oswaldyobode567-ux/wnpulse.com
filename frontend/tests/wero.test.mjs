import test from "node:test";
import assert from "node:assert/strict";
import { weroProofLink } from "../src/lib/wero.mjs";

const alias = "+33 7 67 97 17 52";
const reference = "PE-ABCDEF01";
const offer = { name: "WinPulse Pro · 6 mois", currency: "EUR", amount_minor: 8900 };

test("Wero proof opens support with only the order reference", () => {
  const url = new URL(weroProofLink(alias, reference, { ...offer, user_email: "private@example.org" }));
  assert.equal(url.origin + url.pathname, "https://wa.me/4915908036954");
  const message = url.searchParams.get("text");
  assert.equal(message, reference);
});

test("incomplete or inconsistent Wero instructions never generate a payment link", () => {
  assert.equal(weroProofLink("+49 159 08036954", reference, offer), null);
  assert.equal(weroProofLink("+33123456789", reference, offer), null);
  assert.equal(weroProofLink(alias, "", offer), null);
  assert.equal(weroProofLink(alias, reference, { ...offer, currency: "XOF" }), null);
  assert.equal(weroProofLink(alias, reference, { ...offer, amount_minor: 0 }), null);
});

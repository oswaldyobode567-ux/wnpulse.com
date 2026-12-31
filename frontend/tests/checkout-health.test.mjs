import { test } from "node:test";
import assert from "node:assert/strict";
import { retryRead, errorGroup, routeGroup } from "../src/lib/browserHealth.mjs";
import { checkoutFailure, isFedaPayUrl } from "../src/lib/checkoutFailure.mjs";

test("retry only safe reads once, never checkout, cancellation or user errors", () => {
  for (const url of ["/payments/config","/matches?day=1","/matches/id","/predictions/top","/discovery","/track-record","/track-record/scores?q=Ettifaq"]) {
    const get = {method:"get", url};
    assert.equal(retryRead(get,503),true);
    assert.equal(retryRead({...get,readRetried:true},503),false);
    assert.equal(retryRead({...get,signal:{aborted:true}},503),false);
    assert.equal(retryRead(get,401),false);
    assert.equal(retryRead({...get,method:"post"},503),false);
  }
  assert.equal(retryRead({method:"get",url:"/payments/config"},undefined),true);
  assert.equal(retryRead({method:"post",url:"/subscription/checkout"},502),false);
});
test("no personal data or raw exception leaves the browser", () => {
  assert.equal(errorGroup(new TypeError("secret")), "type_error");
  assert.equal(errorGroup(new Error("Failed to fetch dynamically imported module: private")), "chunk");
  assert.equal(routeGroup("/app/match/private"), "match");
  assert.equal(routeGroup("/app/explorer/outils"), "catalogue");
  assert.equal(routeGroup("/app/unknown"), "other");
});
test("checkout support gets only a valid reference, never a gateway error", () => {
  const failure=checkoutFailure({code:"checkout_rejected", reference:"PE-1234ABCD", error:"secret"}, "fr");
  assert.equal(failure.reference,"PE-1234ABCD");
  assert.match(failure.message,/FedaPay/);
  assert.doesNotMatch(failure.message,/secret/);
  assert.equal(checkoutFailure({reference:"secret"},"de").reference,"");
  assert.ok(isFedaPayUrl(new URL("https://process.fedapay.com/example")));
  for(const url of ["https://fedapay.com.invalid/", "https://x@fedapay.com/","http://fedapay.com/"])
    assert.equal(isFedaPayUrl(new URL(url)),false);
});

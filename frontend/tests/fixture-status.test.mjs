import test from "node:test";
import assert from "node:assert/strict";
import { fixtureStatus } from "../src/lib/fixtureStatus.mjs";

test("only future schedule-only fixtures without an existing or protected pick await odds", () => {
  const match = { schedule_only: true, commence_time: new Date(Date.now() + 3600000).toISOString() };
  assert.equal(fixtureStatus(match, "fr")[0], "Cotes en attente");
  for (const change of [{ prediction: { pick: "Home" } }, { prediction: { locked: true } },
    { is_live: true }, { schedule_only: false }, { commence_time: "2020-01-01T00:00:00Z" }]) {
    assert.equal(fixtureStatus({ ...match, ...change }, "fr"), null);
  }
});

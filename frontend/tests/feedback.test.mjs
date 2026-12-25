import test from "node:test";
import assert from "node:assert/strict";
import { createWinTracker, newComboWin, proActivated, createGoalTracker } from "../src/lib/feedbackEvents.mjs";

const now = Date.parse("2026-01-03T19:00:00Z");
const at = seconds => new Date(now + seconds * 1000).toISOString();

test("follow notifications ignore initial history, known IDs, losses, stale and read items", () => {
  const update = createWinTracker();
  const won = { id: "1", confirmed_at: at(-3), result: "won" };
  assert.equal(update([won], now), false);
  assert.equal(update([], now), false);
  assert.equal(update([won, { ...won, id: "2", result: "lost" }, { ...won, id: "3", read_at: at(-1) },
    { ...won, id: "4", confirmed_at: at(-3600) }], now), false);
  const batch = [{ ...won, id: "5" }, { ...won, id: "6" }];
  assert.equal(update(batch, now), true);
  assert.equal(update(batch, now), false);
});

test("only a newly settled winning Montante combination qualifies", () => {
  const before = { id: "cycle", history: [] };
  const entry = { status: "WIN", settled_at: at(-10), picks: [{}, {}] };
  const next = { ...before, history: [entry] };
  assert.equal(newComboWin(null, next, now), false);
  assert.equal(newComboWin(before, next, now), true);
  assert.equal(newComboWin(next, next, now), false);
  assert.equal(newComboWin(before, { ...next, id: "other" }, now), false);
  for (const change of [{ status: "LOSS" }, { status: "PENDING" }, { picks: [{}] }, { settled_at: at(-800) }]) {
    assert.equal(newComboWin(before, { ...next, history: [{ ...entry, ...change }] }, now), false);
  }
});

test("Pro requires a transition for the same account, never the first login", () => {
  const free = { id: "A", subscription: "free" };
  const pro = { id: "A", subscription_tier: "pro" };
  assert.equal(proActivated(null, pro), false);
  assert.equal(proActivated(pro, pro), false);
  assert.equal(proActivated(free, { ...pro, id: "B" }), false);
  assert.equal(proActivated(free, { ...pro, subscription_tier: "pending" }), false);
  for (const subscription_tier of ["pro", "elite", "pro-6m", "pro-12m"]) {
    assert.equal(proActivated(free, { ...pro, subscription_tier }), true);
  }
});

const fixture = (home = 0, away = "0") => ({
  id: "42", home_team: "A", away_team: "B", sport_key: "soccer_league", commence_time: at(-900),
  scores: [{ name: "B", score: away }, { name: "A", score: home }],
});

test("live alerts require a single new goal, with no repeat after a correction", () => {
  const update = createGoalTracker();
  assert.equal(update([fixture()], at(-80), now), false);
  assert.equal(update([fixture(0, "1")], at(-70), now), true);
  assert.equal(update([fixture(0, 1)], at(-65), now), false);
  assert.equal(update([fixture()], at(-53), now), false);
  assert.equal(update([fixture(0, 1)], at(-45), now), false);
  assert.equal(update([fixture(2, 1)], at(-31), now), false);
  assert.equal(update([fixture(3, 1)], at(-34), now), false);
  assert.equal(update([fixture(3, 1)], at(-25), now), true);
});

test("ignore filtered-out fixtures, other sports, stale or incomplete scores and finished games", () => {
  for (const patch of [{ completed: true }, { sport_key: "basketball_nba" }, { id: "43" },
    { phase: "P" }, { _score_fetched_at: at(-500) }, { scores: [] }, { home_team: "C" }]) {
    const update = createGoalTracker();
    update([fixture()], at(-60), now);
    assert.equal(update([{ ...fixture(1), ...patch }], at(-10), now), false);
  }
  const update = createGoalTracker();
  update([fixture(null)], at(-60), now);
  assert.equal(update([fixture(1)], at(-40), now), false);
  update([], at(-30), now);
  assert.equal(update([fixture(2)], at(-10), now), false);
});

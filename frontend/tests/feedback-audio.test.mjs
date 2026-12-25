import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCueSelector } from "../src/lib/feedbackSequence.mjs";

function samples(path) {
  const wav = readFileSync(new URL("../src/assets/" + path, import.meta.url));
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.readUInt16LE(20), 1); // PCM
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt16LE(34), 16);
  const start = wav.indexOf("data") + 8;
  return Array.from({ length: wav.readUInt32LE(start - 4) / 2 },
    (_, i) => wav.readInt16LE(start + 2 * i) / 32768);
}

test("all interaction clips have audible energy and headroom", () => {
  for (const cue of ["tap", "tap-air", "tap-light", "sport", "sport-soft", "pick", "pick-light", "favorite", "win", "combo", "pro", "goal"]) {
    const pcm = samples("feedback/" + cue + ".wav");
    const rms = Math.sqrt(pcm.reduce((sum, x) => sum + x * x, 0) / pcm.length);
    assert.ok(rms > 0.03, cue + " too quiet");
    assert.ok(pcm.every(x => Math.abs(x) < 0.95), cue + " no headroom");
  }
});

test("the preview contains three distinct audible effects across at least 600 ms", () => {
  const pcm = samples("feedback.wav");
  const starts = [];
  let previous = -Infinity;
  pcm.forEach((value, i) => {
    if (Math.abs(value) < 0.05) return;
    if (i - previous > 2400) starts.push(i);
    previous = i;
  });
  assert.equal(starts.length, 3);
  assert.ok(starts[2] - starts[0] >= 0.6 * 24000);
});


test("navigation rotates clips independently and ignores click bursts", () => {
  const cue = createCueSelector();
  const taps = ["a", "b", "c"];
  assert.equal(cue("tap", taps, 0, true), "a");
  assert.equal(cue("tap", taps, 110, true), null);
  assert.equal(cue("sport", ["left", "right"], 150, true), null);
  assert.equal(cue("tap", taps, 500, true), "b");
  assert.equal(cue("sport", ["left", "right"], 1000, true), "left");
  assert.equal(cue("tap", taps, 1500, true), "c");
  assert.equal(cue("sport", ["left", "right"], 2000, true), "right");
  assert.equal(cue("tap", taps, 2500, true), "a");
});

test("quiet navigation keeps picks, follow confirmations and preview available", () => {
  const cue = createCueSelector();
  assert.equal(cue("tap", ["a"], 0, false), null);
  assert.equal(cue("sport", ["a"], 500, false), null);
  assert.equal(cue("pick", ["one", "two"], 700, false), "one");
  assert.equal(cue("pick", ["one", "two"], 760, false), null);
  assert.equal(cue("pick", ["one", "two"], 1200, false), "two");
  assert.equal(cue("favorite", ["yes"], 1400, false), "yes");
  assert.equal(cue("sample", ["preview"], 2200, false), "preview");
  assert.equal(cue("sample", ["preview"], 2600, false), "preview");
});

test("tap cannot cut off a confirmation or a preview", () => {
  const cue = createCueSelector();
  assert.equal(cue("tap", ["tap"], 0, true), "tap");
  assert.equal(cue("favorite", ["follow"], 80, true), "follow");
  assert.equal(cue("tap", ["tap"], 550, true), null);
  assert.equal(cue("sample", ["demo"], 900, true), "demo");
  assert.equal(cue("tap", ["tap"], 1500, true), null);
  assert.equal(cue("tap", ["tap"], 3500, true), "tap");
});

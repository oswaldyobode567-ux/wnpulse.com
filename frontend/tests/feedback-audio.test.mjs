import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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
  for (const cue of ["tap", "sport", "pick", "favorite", "win", "combo", "pro", "goal"]) {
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

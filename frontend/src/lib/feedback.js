import { createCueSelector } from "./feedbackSequence.mjs";
import tapAir from "@/assets/feedback/tap-air.wav";
import tapLight from "@/assets/feedback/tap-light.wav";
import sportSoft from "@/assets/feedback/sport-soft.wav";
import pickLight from "@/assets/feedback/pick-light.wav";
import tap from "@/assets/feedback/tap.wav?inline";
import sport from "@/assets/feedback/sport.wav";
import pick from "@/assets/feedback/pick.wav";
import favorite from "@/assets/feedback/favorite.wav?inline";
import win from "@/assets/feedback/win.wav";
import combo from "@/assets/feedback/combo.wav";
import pro from "@/assets/feedback/pro.wav";
import goal from "@/assets/feedback/goal.wav";
import sample from "@/assets/feedback.wav";

// Individual, level-matched clips also work with the native media player.
// Keep tap and follow available even before the first network request.
const cues = {
  tap: [[tap, tapAir, tapLight], 6],
  sport: [[sport, sportSoft], 8],
  pick: [[pick, pickLight], 10],
  favorite: [[favorite], 12],
  win: [[win], 16],
  combo: [[combo], 18],
  pro: [[pro], 16],
  goal: [[goal], 12],
  sample: [[sample], 0],
};
const storageKey = "wnpulse.feedback.v1";
const defaults = { sound: true, navigation: true, vibration: false };
const listeners = new Set();
const decoded = new Map();
const playing = new Set();
let context, player;
let interacted = false;
let selectCue = createCueSelector();
let lastPulse = -Infinity;
let generation = 0;
let previewTicket;
let settings = readSettings();

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return { sound: saved?.sound !== false, navigation: saved?.navigation !== false, vibration: saved?.vibration === true };
  } catch {
    return defaults;
  }
}

export const getFeedback = () => settings;
export function subscribeFeedback(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function vibrate(duration) {
  try { navigator.vibrate?.(duration); } catch { /* Optional on mobile browsers. */ }
}

function stopPlayers() {
  player?.pause();
  for (const source of playing) source.stop();
  playing.clear();
}

function silence() {
  generation++;
  selectCue = createCueSelector();
  stopPlayers();
  if (context && context.state !== "closed") context.suspend().catch(() => {});
}

function update(next) {
  if (!next.sound && settings.sound) silence();
  if (!next.vibration && settings.vibration) vibrate(0);
  settings = next;
  listeners.forEach(listener => listener());
}

export function setFeedback(key, value) {
  update({ ...settings, [key]: value });
  try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* Session only. */ }
  if (value && key === "sound") feedback("pick", false);
  if (value && key === "vibration") vibrate(12);
}

// iOS can keep Web Audio silent even when AudioContext reports "running".
// Use the normal media path on iPhone/iPad and reuse its gesture authorization.
function preferMedia() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ||
    !(window.AudioContext || window.webkitAudioContext);
}

async function playMedia(url) {
  player ??= new Audio();
  if (player.getAttribute("src") !== url || player.error) player.src = url;
  else player.currentTime = 0;
  await player.play();
}

function audioContext() {
  if (!context || context.state === "closed") {
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    context = new AudioEngine({ latencyHint: "interactive" });
  }
  return context;
}

function decode(url, engine) {
  if (!decoded.has(url)) {
    const request = fetch(url).then(response => {
      if (!response.ok) throw new Error("Audio unavailable");
      return response.arrayBuffer();
    }).then(data => engine.decodeAudioData(data))
      .catch(error => { decoded.delete(url); throw error; });
    decoded.set(url, request);
  }
  return decoded.get(url);
}

async function playWeb(url, current) {
  const engine = audioContext();
  // Call resume synchronously in the gesture, before awaiting any downloads.
  const resume = engine.state === "running" ? undefined : engine.resume();
  const [buffer] = await Promise.all([decode(url, engine), resume]);
  if (!current()) return;
  if (engine.state !== "running" || !buffer) throw new Error("Audio suspended");
  const source = engine.createBufferSource();
  source.buffer = buffer;
  source.connect(engine.destination);
  source.onended = () => playing.delete(source);
  source.start();
  playing.add(source);
}

export async function feedback(name, haptic = true) {
  if (!interacted || document.hidden) return false;
  const [variants, pulse] = cues[name];
  const now = performance.now();
  if (haptic && settings.vibration && now - lastPulse >= 100) {
    lastPulse = now;
    vibrate(pulse);
  }
  if (!settings.sound) return false;
  const url = selectCue(name, variants, now, settings.navigation);
  if (!url) return false;
  // Replaying the sample or accepting a confirmation stops its previous tail.
  if (name === "sample" || previewTicket === generation) stopPlayers();
  const ticket = ++generation;
  if (name === "sample") previewTicket = ticket;

  const current = () => ticket === generation && !document.hidden && settings.sound;
  const paths = preferMedia() ? [playMedia, playWeb] : [playWeb, playMedia];
  for (const play of paths) {
    // A suspended player can leave its promise pending indefinitely. Cancel
    // late starts so a recovered player never echoes the fallback.
    let expired = false;
    let timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          expired = true;
          reject(new Error("Audio start timeout"));
        }, name === "sample" ? 4000 : 1500);
      });
      await Promise.race([play(url, () => !expired && current()), timeout]);
      return current();
    } catch {
      if (!current()) return false;
      if (play === playMedia) player?.pause();
    } finally {
      clearTimeout(timer);
    }
  }
  return false;
}

function onClick(event) {
  if (!event.isTrusted || document.hidden) return;
  interacted = true;
  const target = event.target.closest?.("button, a[href], summary, [role=button], [role=tab]");
  if (!target || target.closest('[aria-disabled="true"], :disabled, [data-feedback="off"]')) return;
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && target.offsetWidth <= 350) {
    target.animate?.([{ scale: "1" }, { scale: "0.965", offset: 0.35 }, { scale: "1" }],
      { duration: 155, easing: "ease-out" });
  }
  if (target.dataset.feedback === "confirm" || target.matches('[aria-current="page"], [role=tab][aria-selected="true"]')) return;
  feedback(target.dataset.feedback === "sport" ? "sport" : "tap");
}

export function installFeedback() {
  const prepare = event => {
    if (!event.isTrusted || event.target.closest?.("input, textarea, [contenteditable=true]")) return;
    if (event.type !== "pointerdown" && event.key !== "Enter" && event.key !== " ") return;
    interacted = true;
    if (!settings.sound || document.hidden || preferMedia()) return;
    try {
      const engine = audioContext();
      if (engine.state !== "running") engine.resume().catch(() => {});
    } catch { /* The click can still use native media. */ }
  };
  const sync = event => {
    if (event.key === storageKey || event.key === null) update(readSettings());
  };
  const hide = () => {
    if (!document.hidden) return;
    silence();
    interacted = false;
  };
  document.addEventListener("pointerdown", prepare, true);
  document.addEventListener("keydown", prepare, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("visibilitychange", hide);
  window.addEventListener("storage", sync);
  return () => {
    document.removeEventListener("pointerdown", prepare, true);
    document.removeEventListener("keydown", prepare, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("visibilitychange", hide);
    window.removeEventListener("storage", sync);
    silence();
  };
}

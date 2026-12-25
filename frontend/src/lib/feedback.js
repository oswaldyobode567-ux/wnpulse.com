import audioUrl from "@/assets/feedback.wav?url";

// Start and length in ms, playback gain and haptic duration in ms.
// One local file, decoded once after a user gesture.
const cues = {
  tap:      [0,    128, 0.13,  6],
  sport:    [143,  153, 0.15,  8],
  pick:     [311,  150, 0.18, 10],
  favorite: [476,  283, 0.29, 12],
  win:      [774,  329, 0.25, 16],
  combo:    [1118, 374, 0.38, 18],
  pro:      [1507,  80, 0.26, 16],
  goal:     [1602, 288, 0.17, 12],
};

const storageKey = "wnpulse.feedback.v1";
const defaults = { sound: true, vibration: false };
const listeners = new Set();
const playing = new Set();
let context, buffer, loading, bytes;
let interacted = false;
let lastClick = -Infinity;
let generation = 0;
let settings = readSettings();

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return { sound: saved?.sound !== false, vibration: saved?.vibration === true };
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

function silence() {
  generation++;
  for (const source of playing) source.stop();
  playing.clear();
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
  if (value && key === "sound") {
    unlock();
    feedback("pick", false);
  }
  if (value && key === "vibration") vibrate(12);
}

function fetchAudio() {
  if (!bytes) {
    bytes = fetch(audioUrl, { priority: "low" }).then(response => {
      if (!response.ok) throw new Error();
      return response.arrayBuffer();
    }).catch(() => { bytes = null; });
  }
  return bytes;
}

function unlock() {
  interacted = true;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!settings.sound || !Audio || document.hidden) return;
  try {
    context ??= new Audio({ latencyHint: "interactive" });
    if (context.state !== "running") context.resume().catch(() => {});
    if (!loading && !buffer) {
      loading = fetchAudio().then(data => data && context.decodeAudioData(data))
        .then(decoded => { buffer = decoded; })
        .catch(() => {})
        .finally(() => { loading = null; bytes = null; });
    }
  } catch { /* Audio may be blocked by browser policy. */ }
}

export function feedback(name, haptic = true) {
  if (!interacted || document.hidden) return;
  const [offset, duration, level, pulse] = cues[name];
  const now = performance.now();
  if (name === "tap" && now - lastClick < 75) return;
  lastClick = now;
  const ticket = ++generation;
  if (haptic && settings.vibration) vibrate(pulse);
  if (!settings.sound || !context) return;
  const play = () => {
    if (!buffer || ticket !== generation || document.hidden || !settings.sound ||
        performance.now() - now > 250 || context.state !== "running") return;
    try {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = level;
      source.connect(gain).connect(context.destination);
      source.onended = () => playing.delete(source);
      source.start(0, offset / 1000, duration / 1000);
      playing.add(source);
    } catch { /* Feedback must never block the action. */ }
  };
  if (buffer && context.state === "running") play();
  else Promise.all([loading, context.resume()]).then(play).catch(() => {});
}

function onClick(event) {
  if (!event.isTrusted || document.hidden) return;
  const target = event.target.closest?.("button, a[href], summary, [role=button], [role=tab]");
  if (!target || target.closest('[aria-disabled="true"], :disabled, [data-feedback="off"]')) return;
  unlock();
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && target.offsetWidth <= 350) {
    target.animate?.([{ scale: "1" }, { scale: "0.965", offset: 0.35 }, { scale: "1" }],
      { duration: 155, easing: "ease-out" });
  }
  // Confirmed actions emit their own sound only after validation.
  if (target.dataset.feedback === "confirm") return;
  feedback(target.dataset.feedback === "sport" ? "sport" : "tap");
}

export function installFeedback() {
  if (settings.sound && !navigator.connection?.saveData && (window.AudioContext || window.webkitAudioContext)) fetchAudio();
  const prepare = event => {
    if (!event.isTrusted || event.target.closest?.("input, textarea, [contenteditable=true]")) return;
    if (event.type === "pointerdown" || event.key === "Enter" || event.key === " ") unlock();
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

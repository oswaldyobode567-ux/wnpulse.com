import api from "./api";

import { firstJournalKey } from "./journalKey.mjs";
const storageKey = "wnpulse:public-winners:v2";
let initialRequest;

export function readFirstPage() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    const age = Date.now() - saved?.time;
    if (age >= 0 && age < 90000 && saved.key === firstJournalKey &&
        saved.value?.track_policy === "one_verified_winner_per_match_v1" &&
        Array.isArray(saved.value.results) && saved.value.stats) return saved;
  } catch { /* Private browsing can disable storage. */ }
  return null;
}

export function rememberFirstPage(snapshot) {
  if (snapshot.key !== firstJournalKey || snapshot.value.history_scope !== "full") return;
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ ...snapshot, time: Date.now() }));
  } catch { /* Rendering does not depend on storage. */ }
}

function request(key, signal) {
  return api.get(`/track-record?${key}`, { signal, timeout: 18000, publicJournal: true });
}

// Start the public request in parallel with the route chunk, including on SPA navigation.
export function warmJournal() {
  if (initialRequest) return;
  const early = window.__wnJournal;
  delete window.__wnJournal;
  const pending = early
    ? early.then(data => data ? { data } : request(firstJournalKey))
    : request(firstJournalKey);
  initialRequest = pending;
  pending.catch(() => {}).finally(() => {
    setTimeout(() => { if (initialRequest === pending) initialRequest = null; }, 5000);
  });
}

export function loadJournal(key, signal, isAdmin) {
  // Admin responses must never be reused by the public prefetch or browser cache.
  if (isAdmin) return api.get(`/admin/track-record?${key}`, { signal, timeout: 18000 });
  if (key === firstJournalKey && initialRequest) {
    const pending = initialRequest;
    initialRequest = null;
    return pending;
  }
  return request(key, signal);
}

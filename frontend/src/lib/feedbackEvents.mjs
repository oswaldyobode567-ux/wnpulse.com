function recent(stamp, now) {
  const age = now - Date.parse(stamp);
  return age >= -30_000 && age <= 5 * 60_000;
}

// The first snapshot is a baseline, never a reason to announce past results.
export function createWinTracker() {
  let seen;
  return (items, now = Date.now()) => {
    if (!Array.isArray(items)) return false;
    const won = seen && items.some(row => row?.id && !seen.has(row.id) &&
      !row.read_at && row.result === "won" && recent(row.confirmed_at, now));
    seen ??= new Set();
    for (const row of items) if (row?.id) seen.add(row.id);
    return Boolean(won);
  };
}

export function newComboWin(previous, next, now = Date.now()) {
  if (!previous?.id || previous.id !== next?.id ||
      !Array.isArray(previous.history) || !Array.isArray(next.history)) return false;
  return next.history.slice(previous.history.length).some(row =>
    row?.status === "WIN" && recent(row.settled_at, now) &&
    (row.pick_count ?? row.picks?.length) >= 2);
}

export function proActivated(previous, next) {
  const tier = user => user?.subscription_tier || user?.subscription;
  return Boolean(previous?.id && previous.id === next?.id && tier(previous) === "free" &&
    ["pro", "pro-6m", "pro-12m", "elite"].includes(tier(next)) && !next.is_admin);
}

function score(match, team) {
  const value = match.scores.find(row => row?.name === team)?.score;
  return /^\d{1,2}$/.test(String(value)) ? Number(value) : NaN;
}

export function createGoalTracker() {
  let previous = new Map();
  return (matches, updatedAt, now = Date.now()) => {
    const current = new Map();
    let goal = false;
    for (const match of matches) {
      const { id, home_team, away_team, commence_time, sport_key } = match;
      const stamp = match._score_fetched_at || updatedAt;
      if (!id || !home_team || !away_team || home_team === away_team || !String(sport_key).startsWith("soccer_") ||
          match.completed || match.phase === "P" || !Array.isArray(match.scores) ||
          !(Date.parse(commence_time) <= now) || !recent(stamp, now)) continue;
      const home = score(match, home_team);
      const away = score(match, away_team);
      if (!Number.isFinite(home + away)) continue;
      const key = JSON.stringify([id, home_team, away_team, commence_time]);
      const old = previous.get(key);
      const time = Date.parse(stamp);
      if (old && old.time > time) {
        current.set(key, old);
        continue;
      }
      // Ignore corrections, jumps and repeated snapshots.
      const total = home + away;
      if (old && time > old.time && now - old.time <= 300_000 &&
          home >= old.home && away >= old.away && total === old.home + old.away + 1 &&
          total > old.max) goal = true;
      current.set(key, { home, away, time, max: Math.max(old?.max ?? 0, total) });
    }
    previous = current;
    return goal;
  };
}

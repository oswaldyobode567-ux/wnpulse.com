// Keep rapid browsing quiet, and let an important sound finish before
// another navigation click. Never delay or replay a suppressed interaction.
export function createCueSelector() {
  const cursors = new Map();
  let nextNavigation = 0;
  let nextPick = 0;
  const quietMs = { tap: 440, sport: 440, pick: 520, favorite: 620, goal: 850,
    win: 900, combo: 1250, pro: 1400, sample: 2550 };

  return (name, variants, now, navigation) => {
    if ((name === "tap" || name === "sport") && (!navigation || now < nextNavigation)) return null;
    if (name === "pick" && now < nextPick) return null;

    if (name === "pick") nextPick = now + 380;
    nextNavigation = Math.max(nextNavigation, now + quietMs[name]);
    const index = cursors.get(name) || 0;
    cursors.set(name, (index + 1) % variants.length);
    return variants[index];
  };
}

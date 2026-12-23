const sides = ["home","away"];

function fromScores(recent, cutoff) {
  const seen = new Set();
  const rows = [...(recent || [])].sort((a,b) => Date.parse(b.date)-Date.parse(a.date)).filter(row => {
    const when = Date.parse(row.date);
    if (!(when < cutoff && when >= cutoff-120*86400000) || !sides.includes(row.venue) ||
        ![row.score_home,row.score_away].every(n => Number.isInteger(n) && n >= 0)) return false;
    const key = row.id || [row.date,row.home_team,row.away_team].join("/");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0,5);
  if (rows.length < 3) return null;
  const stats = {last:rows[0].date, matches:rows.length, won:0, drawn:0, lost:0, goals_for:0, goals_against:0};
  for (const row of rows) {
    const goals = row["score_"+row.venue];
    const against = row.score_home + row.score_away - goals;
    stats[goals > against ? "won" : goals === against ? "drawn" : "lost"]++;
    stats.goals_for += goals;
    stats.goals_against += against;
  }
  return stats;
}

export function footballForm(data, kickoff, now=Date.now()) {
  const cutoff = Math.min(now,Date.parse(kickoff));
  const feed = data?.football_context?.form;
  const native = data?.metric_family === "football" ? sides.map(s => fromScores(data[s]?.recent, cutoff)) : [];
  const ready = native.length && native.every(Boolean);
  // Never combine results from different sources or count the same fixture twice.
  if (feed && sides.every((s,i) => feed[s]?.matches >= 3 && Date.parse(feed[s].last) < cutoff &&
      (!ready || Date.parse(feed[s].last) >= Date.parse(native[i].last)))) {
    return {source:feed.source, teams:sides.map(s=>feed[s])};
  }
  if (!ready) return null;
  return {source:data.source === "Existing score archive" ? "WinPulse" : data.source, teams:native};
}

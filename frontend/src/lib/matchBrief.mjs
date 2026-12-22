export function formSample(data, side, kickoff, now = Date.now()) {
  if (data?.metric_family !== "football" || !Array.isArray(data[side]?.recent)) return null;
  const limit = Math.min(now, Date.parse(kickoff));
  const seen = new Set();
  const valid = data[side].recent.filter(r => {
    if (!(Date.parse(r?.date) < limit) || !["home","away"].includes(r.venue) ||
      ![r.score_home,r.score_away].every(n => Number.isInteger(n) && n >= 0)) return false;
    const key = r.id || JSON.stringify([r.date,r.home_team,r.away_team]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const venue = valid.filter(r => r.venue === side);
  const rows = venue.length >= 3 ? venue : valid;
  const n = rows.length;
  if (n < 3) return null;
  const own = rows.map(r => r["score_"+r.venue]);
  const totals = rows.map(r => r.score_home+r.score_away);
  const mean = values => values.reduce((a,b)=>a+b,0)/n;
  const percent = condition => Math.round(100*totals.filter(condition).length/n);
  return {n, venue:rows === venue, scored:mean(own), conceded:mean(totals)-mean(own),
    wins:percent((t,i)=>own[i]*2>t), total:mean(totals),
    both:percent((t,i)=>own[i]>0 && t>own[i]), over:[1.5,2.5,3.5].map(line=>percent(t=>t>line))};
}

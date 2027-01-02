// If a tab stays open during a refresh, never show a started match as a new pick.
export function currentDisplay(source, now, pending) {
  if (!source) return null;
  const upcoming = t => t.result === "pending" && Date.parse(t.start) > now;
  const tickets = (source.tickets || []).filter(upcoming);
  const opportunities = (source.opportunities || []).filter(upcoming);
  const all = [...tickets, ...opportunities];
  const visible = new Set(all.map(t=>t.proposal));
  const active = new Set(all.filter(t=>t.active && Date.parse(t.valid_until)>now).map(t=>t.proposal));
  const reviews = pending ? [] : (source.reviews || []).filter(r=>
    active.has(r.proposal) && Date.parse(r.commence_time)>now && r.decision==="accepted");
  const archive = (source.archive || []).filter(t=>visible.has(t.proposal) && t.changes?.length);
  return {...source, tickets, opportunities, reviews, archive};
}

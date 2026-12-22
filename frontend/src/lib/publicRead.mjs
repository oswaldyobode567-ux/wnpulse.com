// Public sports data only. No account tokens, session cookies or payment routes.
export async function publicRead(path, {base, relay, signal, wait = ms => new Promise(resolve => setTimeout(resolve, ms))}) {
  const sources = [base, relay ? "/gateway" : base, base];
  let failure;
  for (const [index, origin] of sources.entries()) {
    if (signal.aborted) throw signal.reason;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, {once:true});
    const timer = setTimeout(cancel, 12000);
    try {
      const response = await fetch(origin + path, {signal:controller.signal, credentials:"omit", cache:"no-store"});
      if (response.ok) return await response.json();
      failure = new Error("Public feed unavailable");
      failure.status = response.status;
      if (response.status < 500 && ![408,429].includes(response.status)) break;
      if (response.status === 429) break;
    } catch (error) {
      failure = error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
    if (!signal.aborted && index < sources.length-1) await wait(index ? 1800 : 450);
  }
  throw failure;
}

export function previewRows(data, now = Date.now()) {
  if (!Array.isArray(data)) throw new Error("Invalid preview");
  return data.filter(r => r?.home_team && r.away_team && r.match_id &&
    !/mma|ufc/i.test(r.sport_key || "") && !r.is_live && !r.is_finished && !r.completed &&
    Date.parse(r.commence_time)>now && (r.locked === true ||
    (r.free_daily_pick === true && r.locked === false && typeof r.pick==="string" && r.pick.trim())))
    .sort((a,b) => Number(a.locked)-Number(b.locked) || Date.parse(a.commence_time)-Date.parse(b.commence_time)).slice(0,3);
}

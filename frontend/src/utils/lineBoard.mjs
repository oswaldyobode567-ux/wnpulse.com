// Each book must supply both sides of the same contract before margin removal.
export function lineBoard(match, now = Date.now()) {
  const groups = new Map()
  const list = a => Array.isArray(a) ? a : []
  const start = Date.parse(match?.commence_time)
  if (!(start > now) || match.is_live || match.is_finished) return []
  for (const book of list(match.bookmakers)) {
    const source = book?.title || book?.key
    if (!source) continue
    for (const market of list(book.markets)) {
      const key = market?.key
      if (!key) continue
      const pairs = new Map()
      for (const o of list(market.outcomes)) {
        const price = Number(o?.price)
        if (!o?.name || !Number.isFinite(price) || price <= 1) continue
        const at = Date.parse(Object.hasOwn(o,'_quote_updated_at') ? o._quote_updated_at : market.last_update || book.last_update)
        const fresh = at <= now && now-at <= 21600000
        const team = o.description || o.participant || ''
        const line = o.point ?? null
        const id = JSON.stringify([key,team,line,o.name,o.description,o.participant,o.period,market.period])
        if (!groups.has(id)) groups.set(id,{key,team,line,name:o.name,period:o.period || market.period,offers:new Map()})
        const row = groups.get(id)
        const bid = String(book.key || source).toLowerCase()
        const previous = row.offers.get(bid)
        const offer = {price,source,at,fresh}
        if (!previous || (fresh && !previous.fresh) || (fresh === previous.fresh && (at||0) > (previous.at||0))) row.offers.set(bid,offer)
        // Only standard half-lines have no integer refund or split-stake contract.
        if (fresh && /^(alternate_)?(team_)?totals(_(h[12]|q[1-4]|p[1-3]))?$/.test(key)
          && (!key.includes('team_') || !!team) && typeof line==='number' && line%1===0.5) {
          const pair = JSON.stringify([team,line,o.period,o.description,o.participant])
          if (!pairs.has(pair)) pairs.set(pair,[])
          pairs.get(pair).push([o.name,offer])
        }
      }
      for (const pair of pairs.values()) {
        const sides = new Map(pair)
        if (pair.length!==2 || !sides.has('Over') || !sides.has('Under')) continue
        const sum = pair.reduce((a,[,o])=>a+1/o.price,0)
        for (const [,o] of pair) o.p=1/o.price/sum
      }
    }
  }
  return [...groups.values()].map(({offers,...row})=>{
    const all=[...offers.values()].sort((a,b)=>Number(b.fresh)-Number(a.fresh) || (a.fresh ? b.price-a.price : (b.at||0)-(a.at||0)))
    const probs=all.map(o=>o.p).filter(Number.isFinite).sort((a,b)=>a-b)
    const n=probs.length
    return {...row,best:all[0],count:all.filter(o=>o.fresh).length,books:n,
      consensus:n>=2 ? (probs[Math.floor((n-1)/2)]+probs[Math.floor(n/2)])/2 : null}
  }).sort((a,b)=>a.key.localeCompare(b.key)||String(a.team).localeCompare(String(b.team))||a.line-b.line)
}

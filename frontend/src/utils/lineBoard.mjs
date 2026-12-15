// Each book must supply both sides of the same contract before margin removal.
export function lineBoard(match, now = Date.now()) {
  const groups = new Map()
  const list = a => Array.isArray(a) ? a : []
  const start = Date.parse(match?.commence_time)
  if (/^mma(?:_|$)/i.test(match?.sport_key || '') || /^mma$/i.test(match?.sport || '') || !(start > now) || match.is_live || match.is_finished) return []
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
        if (!fresh) continue
        const half=typeof line==='number' && Math.abs(line%1)===0.5
        const winner=/^h2h(_(h[12]|q[1-4]|p[1-3]|3_way))?$/.test(key) && line===null
        const spread=/^(alternate_)?spreads(_(h[12]|q[1-4]|p[1-3]))?$/.test(key) && half
        const total=half && line>0 && ['Over','Under'].includes(o.name) &&
          (!key.includes('team_') || !!team) && (!/^(player|batter|pitcher)_/.test(key) || !!team)
        if (!winner && !spread && !total) continue
        const signed=spread && o.name===match.away_team ? -line : line
        const pair = JSON.stringify([team,signed,o.period,o.description,o.participant])
        if (!pairs.has(pair)) pairs.set(pair,[])
        pairs.get(pair).push([o.name,offer,line])
      }
      for (const pair of pairs.values()) {
        const sides = new Map(pair.map(([name,offer])=>[name,offer]))
        if (pair.length!==sides.size) continue
        const teams=match.home_team && match.away_team && match.home_team!==match.away_team &&
          sides.has(match.home_team) && sides.has(match.away_team)
        const three=pair.length===3 && sides.has('Draw')
        if (key.startsWith('h2h')) {
          const needsDraw=key.includes('3_way') || /^soccer/.test(match.sport_key||'')
          if (!teams || !(three || (!needsDraw && pair.length===2 && /^(basketball|tennis|baseball|volleyball|icehockey)(_|$)/.test(match.sport_key||'') && key==='h2h'))) continue
        } else if (pair.length!==2 || !(teams || (sides.has('Over') && sides.has('Under')))) continue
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

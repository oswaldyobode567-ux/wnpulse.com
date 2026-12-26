// Display the shared ticket, including its printed total, independently of
// the site's official pick for any of the same fixtures.
export function selection(home, away, pick, t, locale) {
  if (typeof pick === "boolean") return [t.market, pick ? t.yes : t.no];
  if (pick === "home" || pick === "away") return [t.winner, pick === "home" ? home : away];
  if (pick === "under_3.5" || pick === "under_2.5") {
    const threshold = Number(pick.split("_")[1]).toLocaleString(locale);
    return ["", t.under.replace("%",threshold)];
  }
  throw new Error("Unsupported ticket selection");
}

const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");

// Render an independent vector image, so it remains sharp in the viewer
// and the same graphic can be saved on a phone without an extra API call.
export function ticketArt(ticket, t, locale) {
  const { legs, count, date, stake, payout, odds } = ticket;
  const price = new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:2});
  const euros = new Intl.NumberFormat(locale,{style:"currency",currency:"EUR"});
  const white="#f6f8ff", green="#62e7b6", muted="#b6c1d7", gold="#ffb562";
  const height = 1090;
  const line = 690 / count;
  const stamp = date || t.date;
  const pieces = [t.transcript, stamp, count+" "+t.matches];
  const text = (x,y,value,size,color=white,weight=600,anchor="start",maxWidth=700)=>{
    const fit = Math.min(size, maxWidth/(Math.max(1,String(value).length)*0.565));
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${fit}" font-weight="${weight}" fill="${color}">${escape(value)}</text>`;
  };
  const rect = (x,y,w,h,fill,r=10)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
  const rows = legs.map(([home,away,score,pick,odds],i)=>{
    const [market, choice] = selection(home,away,pick,t,locale);
    const y = 124+i*line;
    const top = y+line*.33;
    const bottom = y+line*.77;
    const step = 728 / count;
    const size = Math.min(30, 291/(Math.max(home.length,away.length)*.56));
    pieces.push(home,score,away,market,choice,price.format(odds));
    return [
      rect(40+i*step,99,step-8,10,green,5),
      rect(338,top-34,124,58,"#070e1f",14),
      text(320,top+6,home,size,white,700,"end",296),
      text(400,top+6,score,33,white,800,"middle",116),
      text(480,top+6,away,size,white,700,"start",296),
      market && text(40,bottom,market,27,muted,400,"start",market===t.winner?202:435),
      text(market ? 640 : 40,bottom,choice,29,green,700,market?"end":"start",market===t.winner?379:535),
      text(760,bottom,price.format(odds),30,white,750,"end"),
      i<count-1 && rect(40,y+line-2,720,2,"#293650",0),
    ].filter(Boolean).join("");
  }).join("");
  const money = n=>euros.format(n/100);
  pieces.push(t.printed,price.format(odds),t.stake,money(stake),t.payout,money(payout));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" viewBox="0 0 800 ${height}" font-family="Arial, sans-serif">
    <defs><linearGradient id="navy" x2="0.5" y2="1"><stop stop-color="#1b2944"/><stop offset="1" stop-color="#0b1325"/></linearGradient></defs>
    ${rect(0,0,800,height,"url(#navy)",34)}
    ${rect(40,28,49,49,"#fa7f34",15)}
    <path d="M66 33 49 56h13l-2 15 19-24H66z" fill="white"/>
    ${text(103,64,"WinPulse",34,white,800)}
    ${text(303,62,t.transcript,24,gold,600,"start",250)}
    ${text(760,64,stamp,30,white,700,"end",195)}
    ${rows}
    <path d="M40 824H760" stroke="#64718a" stroke-dasharray="9 8" stroke-width="2"/>
    ${text(40,891,count+" "+t.matches,30)}
    ${text(586,891,t.printed,28,muted,500,"end",304)}
    ${rect(606,842,154,70,gold,16)}
    ${text(683,890,price.format(odds),40,"#20140a",800,"middle")}
    ${rect(26,934,748,130,"#080f20",22)}
    ${text(52,979,t.stake,26,muted,500)}
    ${text(52,1033,money(stake),40,white,750)}
    ${text(748,979,t.payout,26,muted,500,"end")}
    ${text(748,1033,money(payout),44,green,800,"end")}
  </svg>`;
  return {src:"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg), alt:pieces.filter(Boolean).join(" · ")};
}

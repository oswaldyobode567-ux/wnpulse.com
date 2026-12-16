// Descriptive statistics only. Never used to generate or grade predictions.
export function observedTrends(rows, cutoff, venue=null, family="football") {
 const end=Date.parse(cutoff);
 if(!Number.isFinite(end)||!Array.isArray(rows))return null;
 const map=new Map(), conflict=new Set();
 for(const r of rows){
   if(!r||!["home","away"].includes(r.venue)||(venue&&r.venue!==venue)||!r.id)continue;
   const t=Date.parse(r.date),h=r.score_home,a=r.score_away;
   if(!Number.isFinite(t)||t>=end||!Number.isInteger(h)||!Number.isInteger(a)||h<0||a<0)continue;
   const key=String(r.id),signature=[t,r.venue,h,a].join(":");
   if(map.has(key)&&map.get(key).signature!==signature)conflict.add(key);
   map.set(key,{signature,t,own:r.venue==="home"?h:a,opp:r.venue==="home"?a:h});
 }
 const data=[...map].filter(([key])=>!conflict.has(key)).map(([,r])=>r).sort((a,b)=>b.t-a.t).slice(0,10);
 if(!data.length)return null;
 const n=data.length, avg=f=>data.reduce((s,r)=>s+f(r),0)/n, share=f=>({hits:data.filter(f).length,n});
 return {n,for:avg(r=>r.own),against:avg(r=>r.opp),total:avg(r=>r.own+r.opp),win:share(r=>r.own>r.opp),
   ...(family==="football"?{over05:share(r=>r.own+r.opp>0.5),over15:share(r=>r.own+r.opp>1.5),over25:share(r=>r.own+r.opp>2.5),over35:share(r=>r.own+r.opp>3.5),btts:share(r=>r.own>0&&r.opp>0),clean:share(r=>r.opp===0)}:{})};
}

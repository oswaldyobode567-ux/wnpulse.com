const copy = {
 fr:["Leur dernier face-à-face connu, le {0}, s’est terminé sur ce score : {1}.","{0} reste sur {1} victoires en {2} matchs {3}.","à domicile","à l’extérieur","tous terrains confondus","Le {0}, {1} a battu {2} {3}.","Le {0}, {1} et {2} se sont quittés sur un nul {3}.","Comment {2} va-t-il contenir {0} ? À domicile, {0} marque {1} buts par match. En déplacement, {2} en concède {3}.","Les deux équipes ont marqué dans {0} des {1} derniers matchs de {2}.","Sur les {0} dernières rencontres de {1}, {2} ont dépassé {3} buts.","Le match reste ouvert","Retour sur leurs derniers matchs","Probabilités par marché"],
 en:["Their latest recorded meeting on {0} ended {1}.","{0} won {1} of their last {2} games {3}.","at home","away","across all venues","On {0}, {1} beat {2} {3}.","On {0}, {1} drew {3} with {2}.","Watch how {0}’s attack, averaging {1} goals at home, fares against {2}, who concede {3} on the road.","Both sides scored in {0} of the last {1} games for {2}.","Of the last {0} games for {1}, {2} went over {3} goals.","An open contest","What to watch","Market probabilities"],
 es:["Su último duelo registrado, el {0}, terminó {1}.","{0} ganó {1} de sus últimos {2} partidos {3}.","en casa","fuera","en total","El {0}, {1} derrotó a {2} por {3}.","El {0}, {1} empató {3} con {2}.","{0} marca {1} goles por partido en casa. ¿Podrá frenarlo {2}, que recibe {3} fuera?","Ambos marcaron en {0} de los últimos {1} partidos de {2}.","De los últimos {0} partidos de {1}, {2} superaron los {3} goles.","Partido abierto","La clave","Probabilidades por mercado"],
 pt:["O último duelo registrado, em {0}, terminou {1}.","{0} venceu {1} dos últimos {2} jogos {3}.","em casa","fora","no total","Em {0}, {1} venceu {2} por {3}.","Em {0}, {1} empatou em {3} com {2}.","{0} marca {1} gols por jogo em casa. Como responde {2}, que sofre {3} fora?","Ambas marcaram em {0} dos últimos {1} jogos de {2}.","Dos últimos {0} jogos de {1}, {2} tiveram mais de {3} gols.","Jogo aberto","O ponto-chave","Probabilidades por mercado"],
 de:["Das letzte erfasste Duell am {0} endete {1}.","{0} gewann {1} der letzten {2} Spiele {3}.","zu Hause","auswärts","insgesamt","Am {0} schlug {1} das Team {2} mit {3}.","Am {0} trennten sich {1} und {2} mit {3}.","{0} erzielt zu Hause {1} Tore pro Spiel. {2} kassiert auswärts {3}.","Beide Teams trafen in {0} der letzten {1} Spiele von {2}.","Von den letzten {0} Spielen von {1} hatten {2} mehr als {3} Tore.","Offenes Spiel","Im Fokus","Wahrscheinlichkeiten nach Markt"],
 ar:["انتهت آخر مواجهة مسجلة بتاريخ {0} بنتيجة {1}.","فاز {0} في {1} من آخر {2} مباريات {3}.","على أرضه","خارج أرضه","إجمالاً","في {0} فاز {1} على {2} بنتيجة {3}.","في {0} تعادل {1} مع {2} بنتيجة {3}.","يسجل {0} على أرضه {1} هدفاً في المباراة، بينما يستقبل {2} خارج أرضه {3}.","سجل الفريقان في {0} من آخر {1} مباريات لفريق {2}.","من آخر {0} مباريات لفريق {1} تجاوزت {2} منها {3} أهداف.","مباراة مفتوحة","نقطة الحسم","الاحتمالات حسب السوق"]
};

export function matchStory(data,match,lang,now=Date.now()){
 const w=copy[lang]||copy.en;
 const phrase=(i,...args)=>w[i].replace(/\{(\d)\}/g,(_,n)=>args[n]);
 const cutoff=Math.min(now,Date.parse(match.commence_time));
 const num=new Intl.NumberFormat(lang,{maximumFractionDigits:2});
 const date=r=>new Intl.DateTimeFormat(lang,{dateStyle:"medium"}).format(new Date(r.date));
 const rows=list=>{
   const seen=new Set();
   return (Array.isArray(list)?list:[]).filter(r=>r?.home_team && r.away_team && Date.parse(r.date)<cutoff &&
     [r.score_home,r.score_away].every(x=>Number.isInteger(x)&&x>=0))
     .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).filter(r=>{
       const key=JSON.stringify([r.date,r.home_team,r.away_team]);
       if(seen.has(key))return false;
       seen.add(key);return true;
     });
 };
 const last=rows(data?.h2h)[0];
 const intro=[],detail=[];
 if(last)intro.push(phrase(0,date(last),last.home_team+" "+last.score_home+"–"+last.score_away+" "+last.away_team));
 const samples=["home","away"].map((side,i)=>{
   const recent=rows(data?.[side]?.recent).filter(r=>["home","away"].includes(r.venue));
   const venue=data?.venue_supported===false?[]:recent.filter(r=>r.venue===side);
   const games=venue.length>=3?venue:recent;
   const name=match[side+"_team"];
   const own=r=>r["score_"+r.venue], total=r=>r.score_home+r.score_away;
   const r=recent[0];
   if(r && !(last && last.date===r.date && last.home_team===r.home_team && last.away_team===r.away_team)){
     const a=r.score_home,b=r.score_away;
     const line=phrase(a===b?6:5,date(r),a>=b?r.home_team:r.away_team,a>=b?r.away_team:r.home_team,Math.max(a,b)+"–"+Math.min(a,b));
     if(!detail.includes(line))detail.push(line);
   }
   if(games.length<3)return null;
   const wins=games.filter(g=>own(g)*2>total(g)).length;
   const where=w[games===venue?i+2:4];
   const blanks=games.filter(g=>own(g)===total(g)).length;
   if(lang==="fr" && wins===games.length)
     intro.push(name+" a fait le plein "+where+" avec "+wins+" succès en autant de matchs.");
   else if(lang==="fr" && wins===0)
     intro.push(name+" cherche encore une victoire après "+games.length+" matchs sans succès "+where+".");
   else if(lang==="fr" && data.metric_family==="football" && i===1 && games===venue && blanks>=games.length/2)
     intro.push(name+" a remporté "+wins+" de ses "+games.length+" derniers déplacements et a gardé sa cage inviolée à "+blanks+" reprises.");
   else intro.push(phrase(1,name,wins,games.length,where));
   if(data.metric_family==="football"){
     const p=match.prediction||{};
     if(/btts/.test(p.market))detail.push(phrase(8,games.filter(g=>g.score_home&&g.score_away).length,games.length,name));
     else if(/^(totals|total_goals)$/.test(p.market)&&Number.isFinite(p.pick_point))
       detail.push(phrase(9,games.length,name,games.filter(g=>total(g)>p.pick_point).length,num.format(p.pick_point)));
   }
   const mean=fn=>num.format(games.reduce((sum,g)=>sum+fn(g),0)/games.length);
   return {wins,n:games.length,blanks, venue:games===venue,scored:mean(own),allowed:mean(g=>total(g)-own(g))};
 });
 if(data?.metric_family==="football" && samples.every(s=>s?.venue)){
   const [a,b]=samples;
   if(lang==="fr" && b.blanks*2>=b.n && Number(b.allowed.replace(",","."))<1){
     intro.unshift("À domicile, "+match.home_team+" tourne à "+a.scored+" buts par match. Cette attaque se heurte à une défense qui voyage bien. Sur ses "+b.n+" dernières sorties, "+match.away_team+" n’a concédé que "+b.allowed+" but en moyenne.");
   }else if(lang==="fr" && a.blanks*2>=a.n){
     intro.unshift("Comment trouver la faille chez "+match.home_team+" ? Sur leurs "+a.n+" dernières réceptions, les locaux ont fini "+a.blanks+" fois sans encaisser. En face, "+match.away_team+" marque "+b.scored+" buts par déplacement.");
   }else intro.unshift(phrase(7,match.home_team,a.scored,match.away_team,b.allowed));
 }
 if(!intro.length && detail.length)intro.push(detail.shift());
 let verdict="";
 if(lang==="fr" && samples.every(Boolean) && samples[0].venue===samples[1].venue){
   const [a,b]=samples, pick=match.prediction||{};
   const home=match.home_team, away=match.away_team;
   const targetsHome=[pick.pick,pick.pick_raw,pick.team].includes(home) || pick.team==="home";
   const targetsAway=[pick.pick,pick.pick_raw,pick.team].includes(away) || pick.team==="away";
   if(["h2h","1x2","match_winner"].includes(pick.market) && targetsHome!==targetsAway){
     const [first,other,team,rival]=targetsHome?[a,b,home,away]:[b,a,away,home];
     if(first.wins/first.n>other.wins/other.n)
       verdict="Sur cette série, "+team+" gagne plus souvent que "+rival+". "+(other.wins*2>=other.n?
         "Mais "+rival+" a aussi gagné au moins la moitié des rencontres observées.":
         "Reste à voir si "+rival+" peut inverser la tendance.");
     else verdict="La forme récente ne donne pas un avantage clair à "+team+". Le choix reste fragile face à "+rival+".";
   }else if(pick.market==="btts" && data.metric_family==="football"){
     const side=a.blanks>=b.blanks?home:away;
     if(Math.max(a.blanks,b.blanks)>0)verdict="La question est de savoir si "+side+" peut encore terminer sans encaisser.";
   }
 }
 return {intro,detail,verdict,heading:w[11],markets:w[12]};
}

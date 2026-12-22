import {formSample} from "../lib/matchBrief.mjs";
import "./brief.css";

const labels = {
 fr:["Lecture du match","À domicile","En déplacement","Tous terrains","matchs","de victoires","buts marqués et","encaissés par match","Buts par match","Les deux marquent","Plus de","Moins de","Même compétition · moyennes sur les matchs renseignés","Corners obtenus","xG concédés","Fréquences observées"],
 en:["Match preview","At home","Away","All venues","games","wins","scored and","conceded per game","Goals per game","Both score","Over","Under","Same competition · averages for games with data","Corners won","xG against","Observed frequencies"],
 es:["Claves del partido","En casa","Como visitante","Todos los campos","partidos","de victorias","goles a favor y","en contra por partido","Goles por partido","Ambos marcan","Más de","Menos de","Misma competición · medias de partidos con datos","Córners a favor","xG en contra","Frecuencias observadas"],
 pt:["Leitura do jogo","Em casa","Fora","Todos os locais","jogos","de vitórias","gols marcados e","sofridos por jogo","Gols por jogo","Ambos marcam","Mais de","Menos de","Mesma competição · médias de jogos com dados","Escanteios a favor","xG contra","Frequências observadas"],
 de:["Spielvorschau","Heim","Auswärts","Alle Spielorte","Spiele","Siege","Tore und","Gegentore pro Spiel","Tore pro Spiel","Beide treffen","Über","Unter","Gleicher Wettbewerb · Mittelwerte erfasster Spiele","Eigene Ecken","Gegnerische xG","Beobachtete Häufigkeiten"],
 ar:["قراءة المباراة","على أرضه","خارج أرضه","كل الملاعب","مباريات","انتصارات","هدف مسجّل و","هدف مستقبَل في المباراة","الأهداف لكل مباراة","يسجل الفريقان","أكثر من","أقل من","نفس المنافسة · متوسط المباريات المتاحة","الركنيات لصالح الفريق","الأهداف المتوقعة ضده","النسب المرصودة"]
};
export default function MatchBrief({data,match,language}) {
 const w=labels[language] || labels.en;
 const fmt=new Intl.NumberFormat(language,{maximumFractionDigits:2});
 const f=n=>fmt.format(n);
 const sides=["home","away"];
 const teams=sides.map(side=>match[side+"_team"]);
 const samples=sides.map(side=>formSample(data,side,match.commence_time));
 const detail=data?.detailed_statistics;
 const extras=[["xg","xG",false],["xg",w[14],true],["corners",w[13],false]].map(([key,title,against])=>
   [title,sides.map(side=>{
     const row=detail?.[side]?.[key], count=against?row?.against_n:row?.n, mean=against?row?.against_mean:row?.mean;
     return count>=3 && Number.isFinite(mean) ? f(mean)+" ("+f(count)+")" : null;
   })]).filter(([,values])=>values.some(Boolean));
 const prediction=match.prediction, model=prediction?.multi_market;
 const projected=[model?.expected_home_goals,model?.expected_away_goals];
 const estimate=prediction?.locked===false && model?.version==="independent-football-1" &&
   !prediction.is_finished && !prediction.is_live && Date.parse(match.commence_time)>Date.now() &&
   projected.every(n=>Number.isFinite(n) && n>=0);
 const [projection,trend,of]=({
   fr:["Estimation des buts · incertaine","Au moins trois buts dans","des derniers matchs de"],
   en:["Estimated goals · uncertain","At least three goals in","of recent games for"],
   de:["Geschätzte Tore · unsicher","Mindestens drei Tore in","der letzten Spiele von"],
   es:["Goles estimados · sin garantía","Al menos tres goles en el","de los últimos partidos de"],
   pt:["Estimativa de gols · incerta","Pelo menos três gols em","dos últimos jogos de"],
   ar:["تقدير الأهداف · غير مؤكد","ثلاثة أهداف على الأقل في","من آخر مباريات"]
 })[language] || ["Estimated goals · uncertain","At least three goals in","of recent games for"];
 if(!samples.some(Boolean) && !extras.length && !estimate) return null;
 const rows=[[w[8],s=>s.total],[w[9],s=>s.both],...[1.5,2.5,3.5].flatMap((line,j)=>
   [[w[10]+" "+f(line),s=>s.over[j]],[w[11]+" "+f(line),s=>100-s.over[j]]])];
 return <article className="wn-brief">
   <h3>{w[0]}</h3>
   <div className="wn-sides">{samples.map((s,i)=>s && <div key={i} style={{borderColor:i?"#f59e0b":"#14b8a6"}}>
     <strong><bdi>{teams[i]}</bdi></strong>
     <small>{s.venue?w[i+1]:w[3]} · {f(s.n)} {w[4]}</small>
     <p><b>{f(s.wins)}%</b> {w[5]} · {f(s.scored)} {w[6]} {f(s.conceded)} {w[7]}.</p>
   </div>)}</div>
   {samples.every(Boolean) && <p className="my-4 text-sm leading-6">{trend} {samples.map((s,i)=>
     <span key={i}>{i===1?" · ":""}<b>{f(s.over[1])}%</b> {of} <bdi>{teams[i]}</bdi></span>)}.</p>}
   <table><thead><tr><th>{w[15]}</th>{teams.map((name,i)=><th key={i}><bdi>{name}</bdi></th>)}</tr></thead>
   <tbody>{estimate && <tr><th scope="row">{projection}</th>{projected.map((v,i)=><td key={i}>{f(v)}</td>)}</tr>}
   {samples.some(Boolean) && rows.map(([title,get],j)=><tr key={title}><th scope="row">{title}</th>
     {samples.map((s,i)=><td key={i}>{s?<>{f(get(s))}{j>0 && <span>%<i style={{width:get(s)+"%",background:i?"#f59e0b":"#14b8a6"}}/></span>}</>:"—"}</td>)}</tr>)}
   {!!extras.length && <tr><th colSpan={3}>{w[12]} (n)</th></tr>}
   {extras.map(([title,values])=><tr key={title}><th scope="row">{title}</th>{values.map((v,i)=><td key={i}>{v||"—"}</td>)}</tr>)}</tbody></table>
 </article>;
}

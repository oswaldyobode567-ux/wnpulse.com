import {observedTrends} from "@/utils/observedTrends.mjs";
const copy={
 fr:["Tendances observées","Échantillon de matchs antérieurs au coup d’envoi, pas une probabilité de pari.","Matchs","Moyenne marquée","Moyenne encaissée","Total moyen","Victoires","Plus de 0,5","Plus de 1,5","Plus de 2,5","Plus de 3,5","Les deux marquent","Sans encaisser"],
 en:["Observed trends","Sample of matches before kickoff, not a betting probability.","Matches","Average scored","Average conceded","Average total","Wins","Over 0.5","Over 1.5","Over 2.5","Over 3.5","Both score","Clean sheets"],
 es:["Tendencias observadas","Muestra de partidos anteriores, no es una probabilidad de apuesta.","Partidos","Media a favor","Media en contra","Total medio","Victorias","Más de 0,5","Más de 1,5","Más de 2,5","Más de 3,5","Ambos marcan","Portería a cero"],
 pt:["Tendências observadas","Amostra de jogos anteriores, não uma probabilidade de aposta.","Jogos","Média marcada","Média sofrida","Total médio","Vitórias","Mais de 0,5","Mais de 1,5","Mais de 2,5","Mais de 3,5","Ambas marcam","Sem sofrer"],
 de:["Beobachtete Trends","Frühere Spiele, keine Wettwahrscheinlichkeit.","Spiele","Durchschnitt erzielt","Durchschnitt kassiert","Gesamtdurchschnitt","Siege","Über 0,5","Über 1,5","Über 2,5","Über 3,5","Beide treffen","Zu null"],
 ar:["اتجاهات مرصودة","عينة مباريات سابقة وليست احتمال رهان.","المباريات","متوسط التسجيل","متوسط الاستقبال","المجموع المتوسط","الفوز","أكثر من 0.5","أكثر من 1.5","أكثر من 2.5","أكثر من 3.5","كلاهما يسجل","شباك نظيفة"]
};
export default function ObservedTrends({data,match,venue,i18n}){
 if(data?.status!=="ready"||!["football","basketball","hockey","tennis","baseball","american_football","americanfootball","icehockey"].includes(data.metric_family))return null;
 const w=copy[i18n.language]||copy.en, cutoff=match.commence_time||data.cutoff;
 const a=observedTrends(data.home?.recent,cutoff,venue?"home":null,data.metric_family),b=observedTrends(data.away?.recent,cutoff,venue?"away":null,data.metric_family);
 if(!a&&!b)return null;
 const fmt=v=>v==null?"—":typeof v==="object"?i18n.formatNumber(100*v.hits/v.n,{maximumFractionDigits:0})+" % ("+v.hits+"/"+v.n+")":i18n.formatNumber(v,{maximumFractionDigits:1});
 const fields=[["n",2],["for",3],["against",4],["total",5],["win",6],["over05",7],["over15",8],["over25",9],["over35",10],["btts",11],["clean",12]];
 return <details className="mt-4 rounded-xl border border-slate-200 p-3" data-testid="observed-trends"><summary className="cursor-pointer font-bold text-slate-900">{w[0]}</summary><p className="mt-3 text-xs leading-5 text-slate-500">{w[1]}</p><table className="mt-3 w-full table-fixed text-xs sm:text-sm"><thead><tr className="border-b"><th className="w-[40%] text-start"></th><th className="break-words px-1 text-center">{match.home_team}</th><th className="break-words px-1 text-center">{match.away_team}</th></tr></thead><tbody>{fields.filter(([k])=>a?.[k]!=null||b?.[k]!=null).map(([k,i])=><tr key={k} className="border-b border-slate-100"><th scope="row" className="py-2 text-start font-medium text-slate-600">{w[i]}</th>{[a,b].map((row,j)=><td key={j} className="px-1 text-center font-semibold tabular-nums">{fmt(row?.[k])}</td>)}</tr>)}</tbody></table></details>
}

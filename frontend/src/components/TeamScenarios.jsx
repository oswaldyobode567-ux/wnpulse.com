const copy = {
 fr:["Scénarios de score","matchs","Total du match","Écart domicile − extérieur","Modèle expérimental. Les matchs récents et ceux joués dans les mêmes conditions de terrain pèsent davantage. Les bornes indiquent les quartiles du modèle.","Aucun pari officiel retenu. Ces estimations servent uniquement à l’analyse.","Médiane","à domicile","à l’extérieur"],
 en:["Score scenarios","games","Game total","Home margin","Experimental model. Recent results and matching venues carry more weight. Ranges show model quartiles.","No official pick. These estimates are for analysis only.","Median","at home","away"],
 es:["Escenarios de marcador","partidos","Total del partido","Margen local","Modelo experimental. Pesan más los resultados recientes y la misma condición de local o visitante. Rangos entre cuartiles.","Sin selección oficial. Solo para análisis.","Mediana","en casa","fuera"],
 pt:["Cenários de placar","jogos","Total da partida","Margem do mandante","Modelo experimental. Maior peso para jogos recentes e mesmo mando de campo. Intervalos entre quartis.","Sem seleção oficial. Apenas para análise.","Mediana","em casa","fora"],
 de:["Ergebnisszenarien","Spiele","Gesamt","Heimdifferenz","Experimentelles Modell mit höherem Gewicht für aktuelle Spiele und gleiche Heim- oder Auswärtsrolle. Bereiche zwischen den Quartilen.","Kein offizieller Tipp. Nur zur Analyse.","Median","zu Hause","auswärts"],
 ar:["سيناريوهات النتيجة","مباريات","مجموع المباراة","فارق صاحب الأرض","نموذج تجريبي يعطي وزناً أكبر للمباريات الحديثة وفي الظروف نفسها. النطاق بين الربيعين.","لا يوجد ترشيح رسمي. للتحليل فقط.","الوسيط","على أرضه","خارج أرضه"]
};
export default function TeamScenarios({context,match,language,study}) {
  const w = copy[language] || copy.en;
  const number = n=>n.toLocaleString(language,{maximumFractionDigits:1});
  return <section className="my-4 rounded-2xl border border-indigo-100 bg-white p-3 sm:p-4" data-testid="team-scenarios">
    <h3 className="font-bold text-slate-950">{w[0]}</h3>
    {study && <p className="my-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-950">{w[5]}</p>}
    <div className="my-3 grid grid-cols-2 gap-2 text-xs">
      {["home","away"].map((s,i)=><div key={s} className="flex min-w-0 flex-col rounded-xl bg-indigo-50 p-3 text-indigo-950">
        <bdi className="grow break-words font-bold">{match[s+"_team"]}</bdi>
        <strong className="my-1 text-2xl tabular-nums">{number(context[s+"_mean"])}</strong>
        <span>{context[s+"_games"]} {w[1]} · {context[s+"_venue"]} {w[7+i]}</span>
      </div>)}
    </div>
    {["total","margin"].map((k,i)=>{
      const [low,mid,high]=context.ranges[k];
      return <div key={k} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 py-2 text-sm">
        <div><p className="font-semibold">{w[2+i]}</p><p className="text-xs text-slate-500">{w[6]} · {number(mid)}</p></div>
        <bdi dir="ltr" className="rounded-lg bg-slate-100 px-2 py-1 font-bold tabular-nums">{number(low)} … {number(high)}</bdi>
      </div>;
    })}
    <p className="mt-2 text-xs leading-5 text-slate-600">{w[4]}</p>
  </section>;
}

import { useEffect, useState } from "react";

const labels = {
  fr:["Avant le coup d’envoi","Forme et marché","Nul","Forme","Marché","Les deux méthodes divergent. Le filtre ne retient pas ce match.","Les deux compositions ne sont pas encore confirmées. Avis en attente.","Des absences ou incertitudes sont signalées. Avis suspendu.","Les deux méthodes désignent le même favori et les compositions sont confirmées.","Comparaison expérimentale sur le résultat du match. Les absences ne modifient pas les pourcentages.","Écart maximal"],
  en:["Before kickoff","Form and market","Draw","Form","Market","The two methods disagree. This match is excluded.","Both lineups are not confirmed yet. Review pending.","Availability concerns reported. Review paused.","Both methods agree on the favourite and lineups are confirmed.","Experimental match result comparison. Absences do not adjust these percentages.","Largest gap"],
  es:["Antes del inicio","Forma y mercado","Empate","Forma","Mercado","Los métodos discrepan. Partido excluido.","Falta confirmar las alineaciones. En espera.","Hay bajas o dudas. Análisis en pausa.","Los métodos coinciden en el favorito y las alineaciones están confirmadas.","Comparación experimental del resultado. Las bajas no modifican estos porcentajes.","Diferencia máxima"],
  de:["Vor Anpfiff","Form und Markt","Remis","Form","Markt","Die Methoden weichen ab. Spiel ausgeschlossen.","Aufstellungen noch nicht bestätigt. Bitte abwarten.","Ausfälle oder Zweifel gemeldet. Bewertung ausgesetzt.","Beide Methoden sehen denselben Favoriten und die Aufstellungen sind bestätigt.","Experimenteller Ergebnisvergleich. Ausfälle ändern die Prozentwerte nicht.","Größte Differenz"],
  pt:["Antes do início","Forma e mercado","Empate","Forma","Mercado","Os métodos divergem. Jogo excluído.","Aguardando confirmação das escalações.","Há baixas ou dúvidas. Avaliação suspensa.","Os métodos indicam o mesmo favorito e as escalações estão confirmadas.","Comparação experimental do resultado. As ausências não alteram as percentagens.","Diferença máxima"],
  ar:["قبل البداية","الأداء والسوق","تعادل","الأداء","السوق","الطريقتان مختلفتان. تم استبعاد المباراة.","بانتظار تأكيد التشكيلتين.","تم الإبلاغ عن غيابات أو شكوك. التقييم معلق.","الطريقتان تتفقان على المرشح والتشكيلتان مؤكدتان.","مقارنة تجريبية للنتيجة. الغيابات لا تغير النسب.","أكبر فارق"]
};

export default function FormReview({review, match, language}) {
  const [now,setNow] = useState(Date.now);
  useEffect(()=>{
    if (!review) return;
    const timer=setInterval(()=>setNow(Date.now()),15000);
    return ()=>clearInterval(timer);
  },[review]);
  const expires = Math.min(Date.parse(match.commence_time), Date.parse(review?.checked_at)+15*60000);
  if (!review || !(now < expires) || match.is_live || match.is_finished) return null;
  const w = labels[language] || labels.en;
  const fmt = new Intl.NumberFormat(language,{maximumFractionDigits:1});
  return <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm sm:p-5" data-testid="form-review">
    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
      <span>{w[0]} · 1X2</span><time dateTime={review.checked_at}>{new Date(review.checked_at).toLocaleTimeString(language,{hour:"2-digit",minute:"2-digit"})}</time>
    </div>
    <h2 className="mt-1 font-heading text-lg font-extrabold">{w[1]}</h2>
    <table className="my-3 w-full table-fixed text-end tabular-nums">
      <thead><tr><th className="w-2/5 text-start">1X2</th><th className="text-end text-indigo-700">{w[3]}</th><th className="text-end text-slate-600">{w[4]}</th></tr></thead>
      <tbody>{[match.home_team,w[2],match.away_team].map((name,i)=><tr key={i} className="border-t border-slate-100">
        <th className="break-words py-2 text-start font-semibold">{name}</th>
        {["form","market"].map(key=><td key={key} className="py-2 ps-2 text-end font-semibold">
          {fmt.format(review[key][i])} %
          <div className="mt-1 h-1 rounded-full bg-slate-100" aria-hidden="true"><div className={key==="form"?"h-full rounded-full bg-indigo-500":"h-full rounded-full bg-slate-500"} style={{width:review[key][i]+"%"}} /></div>
        </td>)}
      </tr>)}</tbody>
    </table>
    <div className={review.retained?"rounded-xl bg-indigo-50 p-3 text-sm text-indigo-950":"rounded-xl bg-amber-50 p-3 text-sm text-amber-950"}>
      <strong>{w[10]} · {fmt.format(review.gap)} pts</strong>
      <p className="mt-1">{w[{disagreement:5,lineups:6,availability:7,aligned:8}[review.reason]]}</p>
    </div>
    <p className="mt-2 text-xs leading-5 text-slate-500">{w[9]}</p>
  </section>;
}

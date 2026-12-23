import {useEffect, useState} from "react";
import api from "@/lib/api";

const pct = n => n == null ? "—" : n.toLocaleString("fr-FR",{maximumFractionDigits:2})+" %";
const score = n => n == null ? "—" : n.toLocaleString("fr-FR",{minimumFractionDigits:4});
const markets = {h2h:"Résultat",totals:"Total",btts:"Deux équipes marquent",spreads:"Handicap",double_chance:"Double chance",team_totals:"Total par équipe",draw_no_bet:"Nul remboursé"};

export function ClosingTrial({data}) {
  if (!data) return null;
  return <div data-testid="closing-report" className="mt-4 border-t pt-4">
    <h4 className="font-bold">Dernière heure avant le match · {data.tracked} relevés</h4>
    <p className="mt-1 text-xs leading-5 text-slate-600">Deux compositions confirmées ou dernier contrôle dans les 20 minutes précédant le match. Le filtre exige les deux onze, aucun signalement récent, le même favori et au maximum 10 points d’écart sur chaque issue.</p>
    <div className="overflow-auto"><table className="mt-2 w-full text-start text-xs tabular-nums">
      <thead><tr>{["Échantillon","Matchs","Marché","Forme","Mixte"].map(x=><th className="p-2 text-start" key={x}>{x}</th>)}</tr></thead>
      <tbody>{[["all","Tous"],["confirmed","Onze confirmés"],["reported","Absences ou doutes"],["retained","Filtre strict"]].map(([key,title])=>
        <tr key={key} className="border-t"><th className="p-2 text-start">{title}</th><td className="p-2">{data[key].n}</td>
          {["market","form","blend"].map(k=><td className="p-2" key={k}>{score(data[key][k])}</td>)}
        </tr>)}</tbody>
    </table></div>
    <p className="mt-2 text-xs text-slate-600">Scores de Brier sur les matchs terminés. Compare les méthodes sur une même ligne. Ces groupes peuvent se recouper.</p>
  </div>;
}

export default function ForecastAudit({revision}) {
  const [sport,setSport] = useState("football");
  const [days,setDays] = useState(30);
  const [market,setMarket] = useState("");
  const [min,setMin] = useState(30);
  const [query,setQuery] = useState("");
  const [data,setData] = useState();
  useEffect(()=>{
    const controller = new AbortController();
    setData(undefined);
    let timer;
    const load = async (attempt=0)=>{
      try {
        const {data} = await api.get("/track-record/analytics",{params:{days,sport},timeout:21000,signal:controller.signal,publicJournal:true});
        if (!controller.signal.aborted) setData(data.audit ? data : null);
      } catch(error) {
        if (controller.signal.aborted) return;
        if (attempt<9 && error.response?.status===503) timer=setTimeout(()=>load(attempt+1),5000);
        else setData(null);
      }
    };
    load();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[days,sport,revision]);
  const {overall,bands,validation,competitions=[]}=data?.audit||{};
  const selected=competitions.filter(r=>(!market || r.market===market) && r.n>=min && r.name.toLowerCase().includes(query.trim().toLowerCase()));
  const control="max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900";
  return <section className="mt-4 rounded-2xl border border-slate-200 p-4 text-sm" data-testid="forecast-audit">
    <h3 className="text-base font-bold">Fiabilité des probabilités publiées</h3>
    <div className="my-3 flex flex-wrap gap-2">
      <select aria-label="Sport" className={control} value={sport} onChange={e=>{setSport(e.target.value);setMarket("");setQuery("");}}>
        {Object.entries({all:"Tous les sports",football:"Football",basketball:"Basketball",tennis:"Tennis",hockey:"Hockey",baseball:"Baseball",volleyball:"Volleyball",american_football:"Football américain"}).map(([v,t])=><option key={v} value={v}>{t}</option>)}
      </select>
      <select className={control} value={days} aria-label="Période" onChange={e=>setDays(Number(e.target.value))}>
        {[7,30,90].map(n=><option key={n} value={n}>{n} jours</option>)}
      </select>
    </div>
    {!data ? <p role="status">{data===null?"Historique complet indisponible. Réessaie avec Actualiser.":"Lecture du bilan officiel…"}</p> : <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Prévisions évaluées",overall.n+" / "+data.coverage.settled],["Moyenne annoncée",pct(overall.expected)],["Victoires observées",pct(overall.observed)],["Score de Brier",score(overall.brier)]].map(([label,value])=>
          <div className="rounded-xl bg-slate-50 p-3" key={label}><span className="text-xs text-slate-600">{label}</span><strong className="block text-lg tabular-nums">{value}</strong></div>)}
      </div>
      <p className="my-3 text-xs leading-5 text-slate-600">Premier choix publié avant le coup d’envoi. Seules les probabilités de victoire archivées sont évaluées. Les remboursements comptent comme non-victoires pour ce calcul. Un score de Brier binaire proche de zéro indique de faibles erreurs.</p>
      {bands.length>0 && <div className="overflow-auto"><table className="w-full text-xs tabular-nums">
        <thead><tr>{["Tranche","Matchs","Prévu","Observé","Intervalle à 95 %"].map(x=><th className="p-2 text-start" key={x}>{x}</th>)}</tr></thead>
        <tbody>{bands.map(b=><tr key={b.lower} className="border-t">
          <th className="whitespace-nowrap p-2 text-start">{b.lower}–{b.lower+10} %</th><td className="p-2">{b.n}</td><td className="p-2">{pct(b.expected)}</td>
          <td className="p-2 font-semibold">{pct(b.observed)}</td><td className="whitespace-nowrap p-2">{b.interval.map(pct).join(" – ")}</td>
        </tr>)}</tbody>
      </table></div>}
      <p className="my-2 text-xs text-slate-500">Intervalle de Wilson sur la fréquence observée. Les petits échantillons restent incertains.</p>
      {validation && <div className="mt-4 rounded-xl bg-indigo-50 p-3 text-indigo-950">
        <h4 className="font-bold">Test chronologique · {validation.n} sur {validation.candidates} prévisions comparables</h4>
        <p className="my-1 text-xs leading-5">La simulation apprend sur les résultats connus avant le {new Date(validation.split).toLocaleString("fr-FR")}, puis compare les mêmes matchs sur le dernier tiers de la période. Au moins 30 observations par sport, marché, version et tranche. Correction limitée à 5 points.</p>
        {validation.n>0 ? <p className="font-semibold">Brier publié {score(validation.baseline)} · simulé {score(validation.adjusted)}</p> : <p>Recul insuffisant.</p>}
        <p className="mt-1 text-xs">Les probabilités publiées restent inchangées.</p>
      </div>}
      <h4 className="mt-5 font-bold">Bilan par compétition et marché</h4>
      <div className="my-3 flex flex-wrap gap-2">
        <input aria-label="Compétition" className={control} placeholder="Chercher une compétition" value={query} onChange={e=>setQuery(e.target.value)} />
        <select className={control} aria-label="Marché" value={market} onChange={e=>setMarket(e.target.value)}><option value="">Tous les marchés</option>
          {[...new Set(competitions.map(r=>r.market))].map(k=><option key={k} value={k}>{markets[k]||k}</option>)}
        </select>
        <select className={control} aria-label="Minimum de matchs" value={min} onChange={e=>setMin(Number(e.target.value))}>
          {[1,30,100].map(n=><option value={n} key={n}>{n} match{n>1?"s":""} ou plus</option>)}
        </select>
      </div>
      <div className="max-h-80 overflow-auto"><table className="w-full text-xs tabular-nums">
        <thead className="sticky top-0 bg-slate-50"><tr>{["Compétition","Marché","Gagnés","Réussite","Rendement","En attente"].map(x=><th className="p-2 text-start" key={x}>{x}</th>)}</tr></thead>
        <tbody>{selected.map(r=><tr className="border-t" key={r.league+"|"+r.market}><th className="p-2 text-start">{r.name}</th>
          <td className="p-2">{markets[r.market]||r.market}</td><td className="whitespace-nowrap p-2">{r.won} / {r.n}</td>
          <td className="p-2">{pct(r.rate)}</td><td className="whitespace-nowrap p-2">{pct(r.roi_percent)} ({r.roi_sample})</td><td className="p-2">{r.pending}</td></tr>)}</tbody>
      </table></div>
      {!selected.length && <p className="mt-2">Aucun groupe pour ces filtres.</p>}
      <p className="mt-2 text-xs leading-5 text-slate-500">Classement par volume. Rendement à mise constante aux cotes publiées, nombre de paris entre parenthèses. Remboursements exclus. Les résultats passés ne garantissent aucun gain.</p>
    </>}
  </section>;
}

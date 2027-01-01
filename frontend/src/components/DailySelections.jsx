import { useState } from "react";
import { RefreshCw } from "lucide-react";

const fmt = (n, digits = 2) => n == null ? "—" : n.toLocaleString("fr-FR", {maximumFractionDigits:digits});
const pct = n => n == null ? "—" : fmt(n) + " %";
const hour = iso => new Date(iso).toLocaleTimeString("fr-FR",{timeZone:"Africa/Porto-Novo",hour:"2-digit",minute:"2-digit"});
const names = {
  band:"Probabilité", market:"Marché", sport:"Sport", source:"Source", quality:"Qualité des données",
  rich:"Étoffées", partial:"Partielles", limited:"Limitées", single:"Une source", model:"Modèle WinPulse",
  league:"Championnat", form:"Forme", marketOdds:"Consensus", soccer:"Football", basketball:"Basket",
  icehockey:"Hockey", americanfootball:"Foot américain", baseball:"Baseball", tennis:"Tennis", volleyball:"Volley",
  spreads:"Handicap", team_totals:"Total par équipe", totals:"Total", double_chance:"Double chance", h2h:"Résultat",
  btts:"Les deux marquent", won:"Gagné", lost:"Perdu", pending:"En attente", ungraded:"Non évaluable", void:"Annulé"
};
const bands = {0:"< 60 %",60:"60 – < 70 %",70:"70 – < 75 %",75:"75 – < 80 %",80:"80 – < 85 %",85:"≥ 85 %"};
const panel = "min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6";
const hint = "text-xs leading-5 text-slate-600";

function Ticket({ticket, range, stats}) {
  const active = ticket?.active && Date.parse(ticket.valid_until)>Date.now();
  return <article className={panel} data-testid={"daily-"+range}>
    <h3 className="font-bold text-slate-900">{range==="2-3" ? "Cote de 2 à 3" : "Cote au-dessus de 3, jusqu’à 4"}</h3>
    {!ticket ? <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
      {!stats ? "Calcul en cours…" : stats.eligible < 2 ? "Il manque des rencontres avec un modèle étayé et des cotes récentes chez au moins deux opérateurs."
        : "Aucune combinaison ne respecte à la fois la cote visée, le seuil de probabilité et la disponibilité chez un même opérateur."}
    </div> : <>
      <div className="my-3 flex flex-wrap items-end justify-between gap-3">
        <div><p className={hint}>Cote relevée</p><strong className="text-2xl text-orange-700">{fmt(ticket.odds,4)}</strong></div>
        <div><p className={hint}>Probabilité du ticket</p><strong className="text-2xl tabular-nums">{pct(ticket.probability)}</strong></div>
      </div>
      <p className={hint}>{ticket.operator} · Enregistré à {hour(ticket.captured_at)}</p>
      <p className="mt-1 text-sm font-bold">{ticket.result!=="pending" ? names[ticket.result] :
        active ? "Cotes à revérifier avant " + hour(ticket.valid_until) : "Archivé · Match commencé ou conditions modifiées"}</p>
      <ol className="mt-4 divide-y divide-slate-200">{ticket.legs.map(leg=>
        <li key={leg.match_id} className="py-3 text-sm">
          <div className={hint}>{leg.sport_title} · {hour(leg.commence_time)}</div>
          <a className="font-bold hover:underline" href={"/app/match/"+encodeURIComponent(leg.match_id)}>{leg.home_team} – {leg.away_team}</a>
          <div className="my-1 flex flex-wrap justify-between gap-2 font-semibold text-orange-700">
            <span>{leg.pick}</span><span>{pct(leg.forecast.probability)} · × {fmt(leg.odds,3)}</span>
          </div>
          <div className={hint}>{leg.team_games} matchs minimum par équipe · {leg.books} opérateurs · Cote à {hour(leg.quoted_at)}</div>
          {leg.sport_key.startsWith("soccer_") && <div className={hint}>
            {({reported:"Indisponibilité signalée",confirmed:"Compositions confirmées",unknown:"Compositions non confirmées"})[leg.current_squad || leg.squad]}
          </div>}
        </li>)}</ol>
    </>}
  </article>;
}

function Evaluation({data}) {
  const [axis,setAxis] = useState("band");
  const rows = data?.[axis] || [];
  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-lg font-bold">Fiabilité des pronostics complémentaires</h3>
      <select aria-label="Regrouper les estimations" className="max-w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900" value={axis} onChange={e=>setAxis(e.target.value)}>
        {["band","sport","market","source","quality"].map(k=><option key={k} value={k}>{names[k]}</option>)}
      </select>
    </div>
    <p className={hint+" mt-2"}>Première projection enregistrée avant chaque match · 90 derniers jours, jusqu’à 15 000 fiches. Les taux comparent les mêmes résultats confirmés. Un petit échantillon reste peu concluant.</p>
    {!rows.length ? <p className="mt-4 text-sm">En attente des premières projections.</p> :
      <div className="mt-4 overflow-x-auto"><table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
        <thead><tr>{[names[axis],"Prévus","Observés","Gagnés","Perdus","En attente","Exclus"].map((h,i)=><th className={"px-2 py-3 "+(!i?"text-left":"")} key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(r=><tr key={r.key} className="border-t border-slate-200">
          <th className="p-2 text-left">{axis==="band" ? bands[r.key] : r.key==="market" ? names.marketOdds : names[r.key] || r.key}</th>
          {[pct(r.predicted),pct(r.actual),r.won,r.lost,r.pending,r.excluded].map((v,i)=><td key={i} className="p-2">{v}</td>)}
        </tr>)}</tbody>
      </table></div>}
    <p className={hint+" mt-3"}>Les matchs annulés et les marchés sans score adapté sont exclus des taux. Les résultats manquants restent en attente.</p>
  </section>;
}

export default function DailySelections({request}) {
  const {data,loading,error,reload}=request;
  return <div className="min-w-0 space-y-4" data-testid="daily-selections">
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold">Combinés du jour</h2>
        <button type="button" className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" onClick={reload}>
          <RefreshCw size={15}/>Actualiser
        </button>
      </div>
      {loading ? <p role="status">Chargement…</p> : error ? <p role="alert">Lecture impossible. Réessaie dans un instant.</p> : data && <>
        <p className={hint+" mt-2"}>{data.day} · UTC+1 {data.checked_at && "· Dernier contrôle à "+hour(data.checked_at)}</p>
        {data.stats && <div className="my-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["À venir",data.stats.matches],["Avec modèle",data.stats.models],["Écartés pour absences",data.stats.reports],["Matchs admissibles",data.stats.eligible]].map(([key,v])=>
            <div key={key} className="rounded-xl bg-slate-50 p-3"><strong className="text-xl">{v}</strong><p className={hint}>{key}</p></div>)}
        </div>}
        <p className="mt-3 text-sm leading-6">De 2 à 4 matchs distincts chez le même opérateur. Minimum de {pct(data.minimum_leg)} par sélection et {pct(data.minimum_joint)} pour le ticket. Les cotes ont moins de trois heures au moment du calcul.</p>
        <p className={hint+" mt-2"}>La probabilité du ticket est le produit des estimations individuelles sous hypothèse d’indépendance. Elle reste théorique. Les deux tickets peuvent partager des rencontres. Aucun gain n’est garanti.</p>
      </>}
    </section>
    {data && <>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">{["2-3","3-4"].map(range=>
        <Ticket key={range} range={range} ticket={data.tickets.find(t=>t.band===range)} stats={data.stats}/>)}</div>
      <Evaluation data={data.evaluation}/>
      <section className={panel}>
        <h3 className="font-bold">Historique des combinés · 30 jours</h3>
        {!data.history.length && <p className={hint}>Aucun ticket antérieur enregistré.</p>}
        {data.history.map(t=><div key={t.day+t.band} className="flex flex-wrap justify-between gap-2 border-b py-3 text-sm">
          <span>{t.day} · × {fmt(t.odds,4)}</span><span>{pct(t.probability)} estimés</span><strong>{names[t.result]}</strong>
        </div>)}
      </section>
    </>}
  </div>;
}

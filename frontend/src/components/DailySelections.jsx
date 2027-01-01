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

const decisions = {
  accepted:"Avis concordants", history:"Historique insuffisant", movement:"Baisse du marché",
  context:"Contexte défavorable", disagreement:"Désaccord des modèles", calibration:"Surestimation passée"
};
const signals = {rest:"Récupération courte",away:"Trois déplacements récents",table:"Écart de classement",lineup:"Composition modifiée"};

function ReviewDetail({info, teams}) {
  if (!info?.context) return <p className={hint}>Il faut au moins six résultats récents exploitables par équipe.</p>;
  return <div className="mt-2 space-y-2 text-xs leading-5 text-slate-600">
    <p>{info.hits} réussites sur {info.sample} scores rejoués. Les matchs récents et les conditions domicile ou extérieur comparables pèsent davantage.</p>
    {["home","away"].map((side,i)=>{
      const s=info.context[side];
      return <p key={side}><strong>{teams[i]}</strong> · {s.wins} victoires en {s.games} matchs · {s.rest_hours} h entre les coups d’envoi · {s.last_away} sur 3 à l’extérieur
        {s.position ? " · Rang "+s.position : " · Classement indisponible"}</p>;
    })}
    <p>{info.shift == null ? "Évolution des cotes indisponible" :
      "Variation médiane de la probabilité implicite depuis le premier relevé "+(info.shift>0?"+":"")+fmt(info.shift)+" pts"}
      {info.historical_n>=30 ? " · Correction de −"+fmt(info.penalty)+" pts sur "+info.historical_n+" résultats comparables"
        : " · "+info.historical_n+"/30 résultats comparables avant correction"}</p>
    {info.flags?.length>0 && <p className="font-bold text-orange-700">{info.flags.map(k=>signals[k]).join(" · ")}</p>}
  </div>;
}

function SecondOpinion({data}) {
  const reviews=data.reviews || [];
  const completed=(data.comparison || []).some(r=>r.resolved);
  return <section className={panel} data-testid="daily-second-opinion">
    <h3 className="text-lg font-bold">Contre-analyse des sélections</h3>
    <p className={hint+" mt-1"}>Chaque ligne compare WinPulse à un modèle de forme calculé séparément sur les scores récents. Les deux modèles peuvent utiliser les mêmes matchs. La révision peut abaisser la probabilité initiale.</p>
    {!reviews.length && <p className="mt-3 text-sm">Aucune sélection à comparer pour le moment.</p>}
    <div className="mt-3 divide-y divide-slate-200">{reviews.map((r,i)=>
      <details className="py-3" key={r.match_id+"-"+r.pick+"-"+i}>
        <summary className="cursor-pointer text-sm">
          <span className="font-bold">{r.home_team} – {r.away_team}</span>
          <span className={"ms-2 text-xs font-bold "+(r.decision==="accepted" ? "text-emerald-700" : "text-orange-700")}>{decisions[r.decision]}</span>
          <span className="mt-1 block">{r.pick}</span>
          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
            <span>WinPulse <b>{pct(r.primary)}</b></span><span>Forme <b>{pct(r.second)}</b></span>
            {r.decision==="accepted" && <span>Retenu <b>{pct(r.estimate)}</b></span>}
          </span>
        </summary>
        <ReviewDetail info={r} teams={[r.home_team,r.away_team]}/>
      </details>)}</div>
    <div className="mt-4 rounded-xl bg-slate-50 p-4">
      <h4 className="text-sm font-bold">Bilan de la contre-analyse</h4>
      {!completed && <p className={hint}>En attente des premiers résultats confirmés.</p>}
      {(data.comparison || []).map(r=><p className={hint+" mt-2"} key={r.group}>
        <b>{r.group==="accepted" ? "Sélections acceptées" : "Sélections écartées"}</b> · {r.resolved} évaluées · {r.pending} en attente
        {r.resolved>0 && <> · {pct(r.actual)} gagnées<br/>Score de Brier · WinPulse {fmt(r.primary,4)} · Forme {fmt(r.secondary,4)} · Révision {fmt(r.combined,4)}</>}
      </p>)}
      <p className={hint+" mt-2"}>Sur 90 jours, première comparaison par pari. Plus le score de Brier est proche de zéro, plus les prévisions sont précises. Plusieurs paris peuvent concerner le même match.</p>
    </div>
  </section>;
}

function Ticket({ticket, range, stats}) {
  const active = ticket?.active && Date.parse(ticket.valid_until)>Date.now();
  return <article className={panel} data-testid={"daily-"+range}>
    <h3 className="font-bold text-slate-900">{range==="2-3" ? "Cote de 2 à 3" : "Cote au-dessus de 3, jusqu’à 4"}</h3>
    {!ticket ? <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
      {!stats ? "Calcul en cours…" : stats.eligible < 2 ? "Moins de deux rencontres répondent à tous les critères du jour."
        : "Aucune combinaison ne respecte à la fois la cote visée, le seuil de probabilité et la disponibilité chez un même opérateur."}
    </div> : <>
      <div className="my-3 flex flex-wrap items-end justify-between gap-3">
        <div><p className={hint}>Cote relevée</p><strong className="text-2xl text-orange-700">{fmt(ticket.odds,4)}</strong></div>
        <div><p className={hint}>Probabilité du ticket</p><strong className="text-2xl tabular-nums">{pct(ticket.probability)}</strong></div>
      </div>
      {ticket.simulation ? <div className="mb-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-700">
        <b>Avant révision · {pct(ticket.simulation.primary)}</b>
        <p>Les 80 % centraux des {fmt(ticket.simulation.draws)} simulations vont de {pct(ticket.simulation.p10)} à {pct(ticket.simulation.p90)}.</p>
        <p>Cette plage illustre l’incertitude liée à la forme récente. Elle ne prédit pas le résultat.</p>
        {ticket.simulation.shared>0 && <p className="font-semibold">Risque partagé entre sélections du même championnat et du même marché.</p>}
        <p>Si les matchs sont dépendants, la borne basse théorique pour ces estimations est de {pct(ticket.simulation.lower_bound)}.</p>
      </div> : <p className={hint}>Ticket antérieur à la contre-analyse</p>}
      <p className={hint}>{ticket.operator} · Enregistré à {hour(ticket.captured_at)}</p>
      <p className="mt-1 text-sm font-bold">{ticket.result!=="pending" ? names[ticket.result] :
        active ? "Cotes à revérifier avant " + hour(ticket.valid_until) : "Archivé · Match commencé ou conditions modifiées"}</p>
      <ol className="mt-4 divide-y divide-slate-200">{ticket.legs.map(leg=>
        <li key={leg.match_id} className="py-3 text-sm">
          <div className={hint}>{leg.sport_title} · {hour(leg.commence_time)}</div>
          <a className="font-bold hover:underline" href={"/app/match/"+encodeURIComponent(leg.match_id)}>{leg.home_team} – {leg.away_team}</a>
          <div className="my-1 flex flex-wrap justify-between gap-2 font-semibold text-orange-700">
            <span>{leg.pick}</span><span>{pct(leg.review?.estimate ?? leg.forecast.probability)} · × {fmt(leg.odds,3)}</span>
          </div>
          {leg.review && <details className="mb-2"><summary className="cursor-pointer text-xs font-semibold">WinPulse {pct(leg.forecast.probability)} · Forme {pct(leg.review.second)}</summary>
            <ReviewDetail info={leg.review} teams={[leg.home_team,leg.away_team]}/></details>}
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
        <p className="mt-3 text-sm leading-6">De 2 à 4 matchs distincts chez le même opérateur. WinPulse doit estimer chaque sélection à au moins {pct(data.minimum_leg)}. Après révision, le ticket doit atteindre {pct(data.minimum_joint)}. Les cotes ont moins de trois heures au moment du calcul.</p>
        <p className={hint+" mt-2"}>La probabilité du ticket est le produit des estimations individuelles sous hypothèse d’indépendance. Elle reste théorique. Les deux tickets peuvent partager des rencontres. Aucun gain n’est garanti.</p>
      </>}
    </section>
    {data && <>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">{["2-3","3-4"].map(range=>
        <Ticket key={range} range={range} ticket={data.tickets.find(t=>t.band===range)} stats={data.stats}/>)}</div>
      <SecondOpinion data={data}/>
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

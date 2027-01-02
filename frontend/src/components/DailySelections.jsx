import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {currentDisplay} from "@/lib/dailyDisplay.mjs";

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
  consensus:"Écart important avec les cotes", context:"Contexte défavorable", disagreement:"Désaccord des modèles", calibration:"Surestimation passée"
};
const ranges = {"1.5-2":"Cote de 1,50 à moins de 2","2-3":"Cote de 2 à 3","3-4":"Cote au-dessus de 3, jusqu’à 4",short:"Combiné court",single:"Sélection simple"};
const signals = {market:"Écart avec le consensus",open:"Matchs à 4 buts ou plus fréquents",xg:"Buts attendus défavorables",venue:"Totaux défavorables à domicile et à l’extérieur",opposition:"Adversaires récents moins bien classés",rest:"Récupération courte",away:"Trois déplacements récents",table:"Écart de classement",lineup:"Composition modifiée"};

function ReviewDetail({info, teams}) {
  if (!info?.context) return <p className={hint}>Il faut au moins six résultats récents exploitables par équipe.</p>;
  return <div className="mt-2 space-y-2 text-xs leading-5 text-slate-600">
    <p>{info.market_pct != null ? <>Consensus hors marge · <b>{pct(info.market_pct)}</b> sur {info.market_books} opérateurs</> : "Consensus hors marge indisponible"}</p>
    <p>{info.hits} réussites sur {info.sample} scores rejoués. Les matchs récents et les conditions domicile ou extérieur comparables pèsent davantage.</p>
    {info.narrow_hits!=null && <p>Sur ces {info.sample} matchs, {info.narrow_hits} auraient basculé de gagnant à perdant avec un but {info.goal_side==="Over"?"de moins":"de plus"}. Ce risque intervient dans le classement.</p>}
    {["home","away"].map((side,i)=>{
      const s=info.context[side];
      return <p key={side}><strong>{teams[i]}</strong> · {s.wins} victoires en {s.games} matchs · {s.rest_hours} h entre les coups d’envoi · {s.last_away} sur 3 à l’extérieur
        {s.position ? " · Rang "+s.position : " · Classement indisponible"}
        {s.opponent_rank && " · Rang moyen des adversaires "+fmt(s.opponent_rank,1)}
        {s.four_plus!=null && <><br/>{s.four_plus}/{s.games} matchs à 4 buts ou plus
          {s.venue_n>0 && <> · {fmt(s.venue_total)} buts par match {i===0?"à domicile":"à l’extérieur"} ({s.venue_n} matchs)</>}
          <br/>{s.xg_games ? <>Buts attendus sur {s.xg_games} matchs · {fmt(s.xg)} pour et {fmt(s.xga)} contre</> : "Buts attendus indisponibles"}</>}</p>;
    })}
    <p>{info.shift == null ? "Évolution des cotes indisponible" :
      "Variation médiane de la probabilité implicite depuis le premier relevé "+(info.shift>0?"+":"")+fmt(info.shift)+" pts"}
      {info.historical_n>=30 ? " · Correction de −"+fmt(info.penalty)+" pts sur "+info.historical_n+" résultats comparables"
        : " · "+info.historical_n+"/30 résultats comparables avant correction"}</p>
    {info.flags?.length>0 && <p className="font-bold text-orange-700">{info.flags.map(k=>signals[k]).join(" · ")}</p>}
  </div>;
}

function SecondOpinion({reviews}) {
  if (!reviews.length) return null;
  return <section className={panel} data-testid="daily-second-opinion">
    <h3 className="font-bold">Contre-analyse des tickets retenus</h3>
    <p className={hint+" mt-1"}>Deux marchés maximum par rencontre. Ouvre une ligne pour voir la forme et le consensus.</p>
    <div className="mt-2 divide-y divide-slate-200">{reviews.map(r=>
      <details className="py-2" key={r.identity}>
        <summary className="cursor-pointer text-sm">
          <span className="font-semibold">{r.home_team} – {r.away_team}</span>
          <span className="mt-1 flex flex-wrap items-baseline justify-between gap-1">
            <span>{r.pick}</span><b className="tabular-nums text-emerald-800">{pct(r.estimate)}</b>
          </span>
        </summary>
        <p className={hint+" mt-2"}>WinPulse {pct(r.primary)} · Forme {pct(r.second)}</p>
        <ReviewDetail info={r} teams={[r.home_team,r.away_team]}/>
      </details>)}</div>
  </section>;
}

const statuses = {
  ...decisions, confirmed:"Conditions vérifiées", checking:"Vérification en cours", missing:"Rencontre absente du dernier relevé",
  rescheduled:"Horaire ou rencontre modifié", unavailable:"Rencontre indisponible", started:"Coup d’envoi passé",
  squad:"Absence signalée", quotes:"Cotes récentes insuffisantes", review:"Sélection à réexaminer",
  operator:"Conditions modifiées chez cet opérateur", expired:"Cotes à actualiser", settled:"Résultat reçu",
  legacy:"Ancien format du jour"
};
const interval = t => t.start ? hour(t.start) + (t.end !== t.start ? " – " + hour(t.end) : "") : ranges[t.band];

function Ticket({ticket, range, pending=false}) {
  const expired = Date.parse(ticket.valid_until) <= Date.now();
  const started = Date.parse(ticket.start) <= Date.now();
  const active = ticket.active && !pending && !expired && !started;
  const state = started ? "started" : pending ? "checking" : expired && ticket.active ? "expired" : ticket.status;
  const changed = ticket.current_odds != null && ticket.current_odds !== ticket.odds;
  const preferred = active && ticket.preferred;
  return <article className={panel+(preferred?" ring-2 ring-orange-400":"")} data-testid={"daily-"+range}>
    {preferred && <div className="mb-3 rounded-xl bg-orange-50 px-3 py-2 text-orange-950" data-testid="daily-preferred">
      <strong className="text-sm">Combiné préféré de WinPulse</strong>
      <p className="text-xs leading-5">Meilleur classement actuel selon la probabilité révisée, les alertes et les risques communs.</p>
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-xl font-extrabold tabular-nums text-slate-900">{interval(ticket)}</h3>
      <span className={"rounded-full px-3 py-1 text-xs font-bold "+(active ?"bg-emerald-100 text-emerald-900":"bg-orange-50 text-orange-900")}>
        {ticket.result !== "pending" ? names[ticket.result] : statuses[state] || "À vérifier"}
      </span>
    </div>
    <p className={hint+" mt-2"}>{ticket.legs.length === 1 ? "Sélection simple" : ticket.legs.length+" rencontres · "+ranges[range]}
      {ticket.strict ? " · Critères renforcés au premier relevé" : ""}</p>
    {!active && <p className="mt-2 text-sm font-medium text-amber-800">Ticket conservé · validité à reconfirmer</p>}
      <div className="my-3 flex flex-wrap items-end justify-between gap-3">
        <div><p className={hint}>Cote initiale</p><strong className="text-2xl text-orange-700">{fmt(ticket.odds,4)}</strong></div>
        <div><p className={hint}>Estimation initiale</p><strong className="text-2xl tabular-nums">{pct(ticket.probability)}</strong></div>
      </div>
      {(changed || ticket.current_operator && ticket.current_operator !== ticket.operator) &&
        <p className="mb-2 text-sm font-bold text-slate-700">Dernier relevé · {ticket.current_operator || ticket.operator} · × {fmt(ticket.current_odds,4)}</p>}
      {active && ticket.current_probability != null && ticket.current_probability !== ticket.probability &&
        <p className="mb-3 text-sm text-slate-700">Estimation actualisée · {pct(ticket.current_probability)}</p>}
      {ticket.simulation ? <details className="mb-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-700">
        <summary className="cursor-pointer font-semibold">Détail des simulations</summary>
        <b>Avant révision · {pct(ticket.simulation.primary)}</b>
        <p>Les 80 % centraux des {fmt(ticket.simulation.draws)} simulations vont de {pct(ticket.simulation.p10)} à {pct(ticket.simulation.p90)}.</p>
        <p>Cette plage illustre l’incertitude liée à la forme récente. Elle ne prédit pas le résultat.</p>
        {ticket.simulation.shared>0 && <p className="font-semibold">Risque partagé entre sélections du même championnat et du même marché.</p>}
        <p>Si les matchs sont dépendants, la borne basse théorique pour ces estimations est de {pct(ticket.simulation.lower_bound)}.</p>
      </details> : <p className={hint}>Ticket antérieur à la contre-analyse</p>}
      <p className={hint}>{ticket.operator} · Enregistré à {hour(ticket.captured_at)}</p>
      {active && <p className={hint}>Cotes à revérifier avant {hour(ticket.valid_until)}</p>}
      <ol className="mt-4 divide-y divide-slate-200">{ticket.legs.map((leg,i)=>
        <li key={leg.match_id} className="py-3 text-sm">
          <div className={hint}>{names[leg.sport_key.split("_")[0]] || leg.sport_key} · {leg.sport_title} · {hour(leg.commence_time)}{ticket.leg_results?.[i] && " · "+names[ticket.leg_results[i]]}</div>
          <a className="font-bold hover:underline" href={"/app/match/"+encodeURIComponent(leg.match_id)}>{leg.home_team} – {leg.away_team}</a>
          <div className="my-1 flex flex-wrap justify-between gap-2 font-semibold text-orange-700">
            <span>{leg.pick}</span><span>{pct(leg.review?.estimate ?? leg.forecast.probability)} · × {fmt(leg.odds,3)}</span>
          </div>
          {leg.current_odds != null && leg.current_odds !== leg.odds && <p className={hint}>Dernier relevé · × {fmt(leg.current_odds,3)}</p>}
          {leg.review?.market_pct != null && <p className={hint}>Consensus initial · {pct(leg.review.market_pct)} sur {leg.review.market_books} opérateurs</p>}
          <div className={hint}>{leg.team_games} matchs minimum par équipe · {leg.books} opérateurs · Cote à {hour(leg.quoted_at)}</div>
          {leg.sport_key.startsWith("soccer_") && <div className={hint}>
            {({reported:"Indisponibilité signalée",confirmed:"Compositions confirmées",unknown:"Compositions non confirmées"})[leg.current_squad || leg.squad]}
          </div>}
        </li>)}</ol>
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

function Current({data, pending}) {
  const tickets = data.tickets || [];
  const trend = data.trend;
  if (tickets.length) return <section className="space-y-3">
    <h3 className="font-bold">Tickets principaux par créneau</h3>
    <div className={"grid min-w-0 items-start gap-4 "+(tickets.length>1?"lg:grid-cols-2":"")}>
      {tickets.map(t=><Ticket key={t.proposal || t.band} range={t.band} ticket={t} pending={pending}/>)}
    </div>
  </section>;
  if (pending) return <p className={panel}>Vérification des rencontres en cours…</p>;
  if (trend && Date.parse(trend.commence_time)>Date.now()) {
    const f=trend.forecast;
    const teams={home:trend.home_team,away:trend.away_team};
    const side=teams[f.side] || ({Over:"Plus de",Under:"Moins de",Yes:"Oui",No:"Non",draw:"Nul"})[f.side] || f.side;
    return <article className={panel} data-testid="daily-watch">
      <h3 className="font-bold">À suivre · estimation seule</h3>
      <a className="mt-2 block font-semibold" href={"/app/match/"+encodeURIComponent(trend.match_id)}>{trend.home_team} – {trend.away_team} · {hour(trend.commence_time)}</a>
      <p className="my-2 text-sm">{names[f.market]} {teams[f.team]} · {side} {f.point} · {pct(f.probability)}</p>
      <p className={hint}>Source · {f.source==="market"?names.marketOdds:names[f.source]} · Données {names[f.quality]?.toLowerCase()}. Cette tendance ne remplit pas tous les critères d’un ticket. Elle est exclue du bilan des combinés.</p>
    </article>;
  }
  return <p className={panel}>{!data.stats?"Vérification en cours…":data.stats.matches?
    "Aucune sélection exploitable pour le moment. Les rencontres sont réévaluées automatiquement.":
    "Plus de rencontre à analyser aujourd’hui."}</p>;
}

function Today({data}) {
  const stats = data.day_stats;
  return <>
    {!!data.tracking?.length && <section className={panel} data-testid="daily-tracking">
      <h3 className="font-bold">Combinés en cours</h3>
      <p className={hint}>Suivi uniquement · au moins un match a commencé.</p>
      {data.tracking.map(t=><div key={t.proposal} className="mt-3 border-t border-slate-200 pt-2">
        {t.legs.map((l,i)=><div className="flex flex-wrap justify-between gap-2 py-1 text-sm" key={l.match_id}>
          <div><strong>{l.home_team} – {l.away_team}</strong><p className={hint}>{l.pick}</p></div>
          <span className={hint}>{names[t.leg_results?.[i]] || (Date.parse(l.commence_time)>Date.now() ? hour(l.commence_time) : "Score attendu")}</span>
        </div>)}
      </div>)}
    </section>}
    {stats && <section className={panel} data-testid="daily-statistics">
      <h3 className="font-bold">Bilan du jour</h3>
      <p className={hint}>Tous les tickets du jour, propositions complémentaires comprises. Chaque ticket compte une fois.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{[["won","Gagnés"],["lost","Perdus"],["pending","Score attendu"],["ungraded","Non évaluables"]].map(([key,title])=>
        <div className="rounded-xl bg-slate-50 p-3" key={key}><b className="text-xl tabular-nums">{stats[key] ?? 0}</b><p className={hint}>{title}</p></div>)}</div>
    </section>}
  </>;
}

function LatestChanges({items}) {
  if (!items.length) return null;
  return <details className={panel}>
    <summary className="cursor-pointer font-bold">Modifications des tickets à venir</summary>
    {items.map(t=><div key={t.proposal} className="mt-3 text-xs">
      <strong>{interval(t)} · relevé de {hour(t.captured_at)}</strong>
      <ul className="mt-1 border-s-2 border-orange-200 ps-3 leading-6">
        {t.changes.map(c=><li key={c.at}>{hour(c.at)} · {statuses[c.status] || "À vérifier"}{c.odds != null ? " · "+c.operator+" × "+fmt(c.odds,4) : ""}</li>)}
      </ul>
    </div>)}
  </details>;
}

function Record({data}) {
  return <section className={panel}>
    <h3 className="font-bold">Bilan des premiers tickets</h3>
    <p className={hint+" mt-1"}>Premier ticket de chaque créneau par jour terminé. Les anciens relevés restent classés par catégorie. Rendement simulé avec une unité par ticket gagné ou perdu, aux cotes enregistrées. Les mises réelles et les actualisations ne sont pas comptées.</p>
    <div className="mt-3 grid gap-3 md:grid-cols-3">{data.performance?.map(r=>
      <div className="rounded-xl bg-slate-50 p-3" key={r.days}>
        <b>{r.days} jours</b>
        <p className={hint}>{r.covered} jours avec proposition · {r.pending} en attente</p>
        <p className="my-2 text-sm">{r.won} gagnés · {r.lost} perdus</p>
        <p className={hint}>Estimé {pct(r.estimated)} · Observé {pct(r.actual)}<br/>Rendement {pct(r.roi)} · Série de pertes maximale {r.streak}</p>
      </div>)}</div>
    <details className="mt-3"><summary className="cursor-pointer text-sm font-bold">Historique des premiers tickets · 90 jours</summary>
      {!data.history.length && <p className={hint}>Aucun ticket antérieur enregistré.</p>}
      {data.history.map(t=><div key={t.day+(t.slot || t.band)} className="flex flex-wrap justify-between gap-2 border-b py-3 text-sm">
        <span>{t.day} · {t.slot && t.slot.slice(0,2)+" h "+t.slot.slice(2)+" · "}{ranges[t.band]} · × {fmt(t.odds,4)}</span><span>{pct(t.probability)} estimés</span><strong>{names[t.result]}</strong>
      </div>)}
    </details>
  </section>;
}

export default function DailySelections({request}) {
  const {data:source,loading,error,reload}=request;
  const [,tick] = useState(0);
  useEffect(()=>{
    const timer = setInterval(()=>tick(x=>x+1), 15000);
    return ()=>clearInterval(timer);
  },[]);
  const pending = Boolean(error || loading || source?.checking);
  const data = currentDisplay(source, Date.now(), pending);
  return <div className="min-w-0 space-y-4" data-testid="daily-selections">
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold">Combinés du jour</h2>
        <button type="button" className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" onClick={reload}>
          <RefreshCw size={15}/>Actualiser
        </button>
      </div>
      {loading ? <p role="status">Chargement…</p> : error ? <p role="alert">Actualisation impossible. Les relevés précédents restent à vérifier.</p> : data && <>
        <p className={hint+" mt-2"}>{data.day} · UTC+1 {data.checked_at && "· Dernier contrôle à "+hour(data.checked_at)}</p>
        {data.stats && <div className="my-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["À venir",data.stats.matches],["Avec modèle",data.stats.models],["Écartés pour absences",data.stats.reports],["Matchs admissibles",data.stats.eligible]].map(([key,v])=>
            <div key={key} className="rounded-xl bg-slate-50 p-3"><strong className="text-xl">{v}</strong><p className={hint}>{key}</p></div>)}
        </div>}
        <p className="mt-3 text-sm leading-6">Les 2 à 4 matchs d’un combiné commencent à 60 minutes d’écart maximum, tous sports confondus, chez le même opérateur. Le premier ticket reste enregistré avec son consensus initial. Une sélection simple peut être retenue si un créneau ne permet pas de combiné.</p>
        <details className={hint+" mt-2"}><summary className="cursor-pointer font-bold">Comment les choix sont classés</summary>
          <p>Critères renforcés · 82 % par sélection avant révision, 80 % après, écart maximal de 7 points avec la forme et le consensus de 4 opérateurs ou plus, cotes de moins de 45 minutes. Objectifs du ticket · 70 % pour la cote de 1,50 à moins de 2, 65 % de 2 à 3, 55 % au-delà de 3.</p>
          <p>Choix du jour · au moins 2 opérateurs et des cotes de moins de 3 heures. Pour un combiné, {pct(data.minimum_leg)} par sélection avant contrôle et {pct(data.minimum_joint)} pour le ticket après contrôle. Une sélection simple doit atteindre 70 % après révision.</p>
        </details>
        <p className={hint+" mt-2"}>Le calcul suppose les matchs indépendants. Plusieurs tickets peuvent partager un match. Aucun gain n’est garanti.</p>
      </>}
    </section>
    {data && <>
      <Current data={data} pending={pending}/>
      {!!data.opportunities?.length && <section className="space-y-3">
        <h3 className="font-bold">Nouvelles opportunités</h3>
        <p className={hint}>Ces propositions complètent les premiers tickets. Elles peuvent partager des matchs avec eux.</p>
        <div className="grid items-start gap-4 lg:grid-cols-2">{data.opportunities.map(t=>
          <Ticket key={t.proposal} range={t.band} ticket={t} pending={pending}/>)}</div>
      </section>}
      <Today data={data}/>
      <SecondOpinion reviews={data.reviews}/>
      <LatestChanges items={data.archive}/>
      <Record data={data}/>
      <Evaluation data={data.evaluation}/>
    </>}
  </div>;
}

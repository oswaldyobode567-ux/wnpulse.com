import { useEffect, useState } from "react";
import api from "@/lib/api";

const number = v => v == null ? "—" : v.toLocaleString("fr-FR", {maximumFractionDigits: 2});
const percent = v => v == null ? "—" : number(v) + " %";
const markets = { h2h:"Résultat", spreads:"Handicap", totals:"Buts", team_totals:"Buts d’équipe",
  draw_no_bet:"Nul remboursé", double_chance:"Double chance", btts:"Les deux marquent" };
const sides = {home:"domicile",away:"extérieur",Draw:"nul",Over:"plus de",Under:"moins de",Yes:"oui",No:"non"};
const date = value => new Date(value).toLocaleString("fr-FR",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});

export default function FootballTrial({revision}) {
  const [report,setReport] = useState(null);
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    api.get("/admin/prediction-comparison/football-lines", {signal:controller.signal, timeout:18000})
      .then(({data}) => {if (!controller.signal.aborted) setReport(data?.arms ? data : null);})
      .catch(error => {
        if (controller.signal.aborted) return;
        setReport(null);
        setFailed(![401,403].includes(error.response?.status));
      });
    return () => controller.abort();
  }, [revision]);
  if (failed) return <p className="mt-4 text-sm">Comparaison par marché temporairement indisponible.</p>;
  if (!report) return null;
  return <section data-testid="football-trial" className="mt-5 min-w-0 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 text-sm text-slate-800">
    <h3 className="text-base font-bold">Football · priorité aux probabilités du modèle</h3>
    <p className="mt-1 text-slate-600">Essai privé sur 90 jours · Matchs suivis ({report.tracked}) · Scores confirmés ({report.resolved})
      {report.truncated && " · limité aux 5 000 matchs les plus récents"}</p>
    <p className="my-3">Matchs comparables ({report.paired}) · Choix différents ({report.changed}). Le bilan compare uniquement le premier choix de chaque méthode, à mise constante.</p>
    <div className="grid gap-2 sm:grid-cols-2">
      {[["baseline","Publié"],["challenger","À l’essai"]].map(([arm,title])=>{
        const values = report.arms[arm];
        return <div key={arm} className="rounded-xl bg-white p-3">
          <h4 className="font-bold">{title}</h4>
          <p>{values.won} gagnés · {values.lost} perdus · {values.void} remboursés</p>
          <p>Réussite {percent(values.win_rate)} · Rendement {percent(values.roi)}</p>
        </div>;
      })}
    </div>
    <p className="my-3 text-xs">Choix publié seul ({report.baseline_only}) · Essai seul ({report.challenger_only}). Aucun changement automatique des pronostics.</p>
    <details>
      <summary className="cursor-pointer py-3 font-semibold">Matchs à venir ({report.upcoming.length})</summary>
      <p className="mb-2 text-xs">Cotes figées au moment de la comparaison. Les alternatives sont indépendantes du bilan.</p>
      <div className="max-h-96 space-y-2 overflow-auto">{report.upcoming.map((game,i)=>
        <article className="rounded-xl bg-white p-3" key={i}>
          <h4 className="font-bold">{game.home_team} – {game.away_team} · {date(game.commence_time)}</h4>
          <p className="text-xs text-slate-500">Scénarios comparés ({game.compared}) · {date(game.captured_at)}</p>
          <p>Publié · {game.baseline || "Aucun choix à cette date"}</p>
          {!game.choices.length && <p>Essai · Aucun choix retenu</p>}
          {game.choices.map((line,j)=><p key={j} className="mt-1 text-indigo-900">
            {j ? "Alternative" : "Essai"} · {line.pick} · Cote {number(line.pick_odds)} · {percent(line.estimated_win_probability)}
            {line.adjusted !== line.estimated_win_probability && " · Après correction " + percent(line.adjusted)}
          </p>)}
        </article>)}</div>
    </details>
    <details className="border-t border-indigo-100">
      <summary className="cursor-pointer py-3 font-semibold">Fiabilité par championnat et par marché</summary>
      <p className="mb-3 text-xs">Tous les scénarios cotés sont suivis, même sans sélection. À partir de {report.min_history} matchs comparables, l’essai peut réduire une probabilité surestimée de quatre points au maximum.</p>
      {!report.segments.length && <p>En attente des premiers scores confirmés.</p>}
      <div className="max-h-80 overflow-auto">{report.segments.map((row,i)=>
        <div className="border-t border-indigo-100 py-2" key={i}>
          <strong>{row.league.replace(/^soccer_/,"").replaceAll("_"," ")} · {markets[row.market]} {sides[row.team]} {sides[row.side] || row.side} {row.point == null ? "" : number(row.point)}</strong>
          <p>{row.source === "recent_form_pilot" ? "Forme récente" : "Dixon-Coles"} · Matchs ({row.n}) · Estimé {percent(row.mean_p)} · Observé {percent(row.observed)} · Rendement {percent(row.roi)}</p>
        </div>)}</div>
    </details>
  </section>;
}

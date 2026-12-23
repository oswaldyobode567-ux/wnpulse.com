import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { usePageLanguage } from "@/components/AppLayout";
import { TeamBadge, badgeUrls, MediaCredits } from "@/components/MatchCard";
import { API, relayAvailable } from "@/lib/api";
import { publicRead } from "@/lib/publicRead.mjs";
import { verifiedWins, winsCopy } from "@/lib/verifiedWins.mjs";

export function useVerifiedWins(enabled=true) {
  const [rows, setRows] = useState();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    publicRead("/subscription/analysis-example", {base:API, relay:relayAvailable, signal:controller.signal})
      .then(data => { if (!controller.signal.aborted) setRows(verifiedWins(data)); })
      .catch(() => { if (!controller.signal.aborted) setRows([]); });
    return () => controller.abort();
  }, [enabled]);
  return enabled ? rows : undefined;
}

export default function WinningExamples() {
  const ui = usePageLanguage();
  const copy = winsCopy[ui.language] || winsCopy.en;
  const rows = useVerifiedWins();
  return <section id="pro-example" className="wp-editorial-example scroll-mt-20 rounded-3xl border border-slate-200 bg-white p-4 sm:p-6" data-testid="pro-real-example">
    <p className="wp-editorial-eyebrow">{copy[1]}</p>
    <h2 className="mt-1 text-xl font-extrabold text-slate-900">{copy[0]}</h2>
    {!rows?.length ? <p className="mt-3 text-sm text-slate-600" role="status">{ui.t(rows ? "L’exemple n’est pas disponible pour le moment." : "Chargement…")}</p> :
    <div className="mt-4 grid min-w-0 gap-3 lg:grid-cols-3">
      {rows.map(row => <article key={row.id} className="wp-editorial-example-card flex min-w-0 flex-col rounded-2xl p-4" data-testid="pro-winning-pick">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 font-bold text-emerald-800">
            <CheckCircle2 size={14}/>{ui.t("Gagné")}
          </span>
          <time className="text-slate-500" dateTime={row.start_time}>{ui.formatDate(row.start_time,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</time>
        </div>
        <p className="my-2 break-words text-xs font-medium text-slate-500">{row.sport_title}</p>
        <div className="mb-3 space-y-2">
          {["home","away"].map((side,i)=>{
            const name=row[side+"_team"], urls=badgeUrls(row,side);
            return <div key={side} className="flex min-w-0 items-center gap-2">
              <TeamBadge name={name} sport={row.sport_key} src={urls[0]} fallbackSrcs={urls} size="compact" />
              <bdi className="min-w-0 flex-1 break-words text-sm font-bold text-slate-900">{name}</bdi>
              <strong className="text-lg tabular-nums">{row.final_score.split(/[-:]/)[i].trim()}</strong>
            </div>;
          })}
        </div>
        <div className="mt-auto flex items-end justify-between gap-3 border-t border-slate-300/50 pt-3">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">{row.market_label ? ui.bet(row.market_label) : ui.t("Sélection publiée")}</p>
            <bdi className="break-words text-sm font-bold">{[row.home_team,row.away_team].includes(row.pick) ? row.pick : ui.bet(row.pick)}</bdi>
          </div>
          <div className="shrink-0 text-end">
            <p className="text-xs text-slate-500">{ui.t("Cote publiée")}</p>
            <strong className="tabular-nums">{ui.formatNumber(row.pick_odds,{minimumFractionDigits:2,maximumFractionDigits:3})}</strong>
          </div>
        </div>
        <MediaCredits match={row}/>
      </article>)}
    </div>}
    {rows?.length>0 && <p className="mt-3 text-xs leading-5 text-slate-600">{copy[2]}</p>}
    <div className="mt-1 flex flex-wrap gap-x-5 text-sm font-bold">
      <Link to="/resultats" className="inline-flex min-h-11 items-center gap-1 text-slate-700 underline underline-offset-4">{ui.t("Voir le bilan des résultats")}<ArrowRight size={14}/></Link>
      <Link to="/app/top" className="wp-editorial-link inline-flex min-h-11 items-center gap-1">{ui.t("Voir les sélections à la une")}<ArrowRight size={14}/></Link>
    </div>
  </section>;
}

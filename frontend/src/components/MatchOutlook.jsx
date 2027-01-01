import { sportingOutlook } from "@/lib/fixtureStatus.mjs";

export default function MatchOutlook({match, language, detail = false, hideNote = false}) {
  const outlook = sportingOutlook(match, language);
  if (!outlook) return null;
  const {values, sides, title, note, compared} = outlook;
  const count = match.prediction.selection_check?.compared;
  const format = new Intl.NumberFormat(language, {style:"percent", maximumFractionDigits:1});
  const names = [match.home_team, ...(values.length === 3 ? [sides[1]] : []), match.away_team];
  return <section className="mb-3" data-testid="match-outlook" aria-label={title}>
    <h3 className="text-sm font-bold text-slate-900">{title}</h3>
    <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
      {values.map((n,i) => <span key={i} style={{flex:n, backgroundColor:i===0 ? "#ea580c" : i===values.length-1 ? "#0284c7" : "#94a3b8"}}/>)}
    </div>
    <div className="mt-2 flex items-start gap-1">
      {values.map((n,i) => <div key={i} className={'min-w-0 flex-1 ' + (i===0 ? 'text-start' : i===values.length-1 ? 'text-end' : 'text-center')}>
        <strong className="block text-base font-extrabold tabular-nums text-slate-900">{format.format(n/100)}</strong>
        <bdi className="block break-words text-xs font-medium text-slate-600">{detail ? names[i] : sides[i]}</bdi>
      </div>)}
    </div>
    {!hideNote && <p className="mt-3 text-xs leading-5 text-slate-600">{note}</p>}
    {detail && Number.isInteger(count) && count>0 && <p className="text-xs font-semibold text-slate-700">{compared} · {count}</p>}
  </section>;
}

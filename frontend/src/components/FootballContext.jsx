import { footballForm } from "@/lib/footballForm.mjs";

const missing = {
  fr:"Absences non renseignées", en:"Absence data unavailable", es:"Sin datos de bajas",
  de:"Keine Angaben zu Ausfällen", pt:"Sem dados de ausências", ar:"بيانات الغياب غير متاحة"
};
const copy = {
  fr:["Forme récente","matchs","Victoires","Nuls","Défaites","Points par match","Buts marqués","Buts encaissés","Tirs cadrés","Possession","Dernier match observé","Effectifs","Blessé","Suspendu","Incertain","Indisponible","Titulaires confirmés","Absences signalées, liste potentiellement incomplète.","Aucune information disponible","Moyennes par match","Tirs","Corners"],
  en:["Recent form","games","Wins","Draws","Losses","Points per game","Goals scored","Goals conceded","Shots on target","Possession","Last observed game","Squads","Injured","Suspended","Doubtful","Unavailable","Confirmed starters","Reported absences may be incomplete.","No information available","Per game averages","Shots","Corners"],
  es:["Forma reciente","partidos","Victorias","Empates","Derrotas","Puntos por partido","Goles a favor","Goles en contra","Tiros a puerta","Posesión","Último partido observado","Plantillas","Lesionado","Sancionado","Duda","Baja","Titulares confirmados","La lista de bajas puede ser incompleta.","Sin información","Medias por partido","Tiros","Córners"],
  pt:["Forma recente","jogos","Vitórias","Empates","Derrotas","Pontos por jogo","Golos marcados","Golos sofridos","Remates à baliza","Posse","Último jogo observado","Plantéis","Lesionado","Suspenso","Em dúvida","Indisponível","Titulares confirmados","A lista de ausências pode estar incompleta.","Sem informação","Médias por jogo","Remates","Cantos"],
  de:["Aktuelle Form","Spiele","Siege","Remis","Niederlagen","Punkte pro Spiel","Tore","Gegentore","Schüsse aufs Tor","Ballbesitz","Zuletzt erfasstes Spiel","Kader","Verletzt","Gesperrt","Fraglich","Nicht verfügbar","Bestätigte Startelf","Gemeldete Ausfälle können unvollständig sein.","Keine Angaben","Ø pro Spiel","Schüsse","Ecken"],
  ar:["المستوى الأخير","مباريات","فوز","تعادل","خسارة","النقاط لكل مباراة","أهداف مسجلة","أهداف مستقبلة","تسديدات على المرمى","الاستحواذ","آخر مباراة مسجلة","الفريقان","مصاب","موقوف","مشاركته غير مؤكدة","غير متاح","التشكيلة المؤكدة","قد تكون قائمة الغيابات المعلنة غير مكتملة.","لا تتوفر معلومات","المتوسط لكل مباراة","تسديدات","ركنيات"]
};

export default function FootballContext({data,match,language}) {
  if (!data || !match?.sport_key?.startsWith("soccer_")) return null;
  const form = footballForm(data,match.commence_time);
  const squad = data.football_context?.squad;
  if (!form && !squad) return null;
  const w = copy[language] || copy.en;
  const sides = ["home","away"];
  const date = (value,time=false) => new Date(value).toLocaleString(language,
    {day:"numeric",month:"short",...(time && {hour:"2-digit",minute:"2-digit"})});
  const fmt = new Intl.NumberFormat(language,{maximumFractionDigits:2});
  const rows = [[5,t=>(t.won*3+t.drawn)/t.matches],[6,t=>t.goals_for/t.matches],[7,t=>t.goals_against/t.matches]];
  for (const [label,key] of [[20,"total_shots"],[8,"shots_on_target"],[9,"ball_possession"],[21,"corner_kicks"]]) {
    if (form?.teams.every(t=>t[key]?.matches >= 3))
      rows.push([label,t=>fmt.format(t[key].average)+(key==="ball_possession"?"%":"")+" ("+t[key].matches+")"]);
  }
  return <section className="mb-5 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm" data-testid="football-context">
    {form && <div className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-lg font-extrabold">{w[0]}</h2>
        <span className="text-xs text-slate-500">{form.source}</span>
      </div>
      <div className="my-3 grid grid-cols-2 gap-3">
        {form.teams.map((team,i)=><div key={i} className="flex min-w-0 flex-col rounded-xl bg-slate-50 p-2.5 sm:p-3">
          <h3 className="mb-1 grow break-words text-sm font-bold">{match[sides[i]+"_team"]}</h3>
          <div className="text-xs text-slate-600">{team.matches} {w[1]} · <time title={w[10]} dateTime={team.last}>{date(team.last)}</time></div>
          <div aria-hidden="true" className="my-2 flex h-2 gap-0.5 overflow-hidden rounded-full">
            {[team.won,team.drawn,team.lost].map((n,j)=> n>0 && <span key={j} className={["bg-emerald-500","bg-slate-400","bg-rose-500"][j]} style={{flex:n}} />)}
          </div>
          <div className="flex flex-wrap gap-x-2 text-xs font-bold tabular-nums">
            {[team.won,team.drawn,team.lost].map((n,j)=><span key={j} title={w[j+2]} aria-label={w[j+2]+" "+n}
              className={["text-emerald-700","text-slate-600","text-rose-700"][j]}>{n} {w[j+2][0]}</span>)}
          </div>
        </div>)}
      </div>
      <table className="w-full table-fixed tabular-nums">
        <caption className="sr-only">{w[19]}</caption>
        <thead className="sr-only"><tr><th>{match.home_team}</th><th>{w[19]}</th><th>{match.away_team}</th></tr></thead>
        <tbody>{rows.map(([label,read])=>{
          const values=form.teams.map(t=>{const value=read(t);return typeof value==="number"?fmt.format(value):value;});
          return <tr key={label} className="border-t border-slate-100">
            <td className="w-1/4 py-2 font-bold">{values[0]}</td>
            <th scope="row" className="w-1/2 text-center font-medium text-slate-600">{w[label]}</th>
            <td className="w-1/4 py-2 text-end font-bold">{values[1]}</td>
          </tr>;
        })}</tbody>
      </table>
      <p className="mt-2 text-xs text-slate-500">{w[19]}{rows.length>3 && " · (n) = "+w[1]}</p>
      {!squad && <p className="mt-2 text-xs text-slate-500">{missing[language] || missing.en}</p>}
    </div>}
    {squad && <div className="border-t border-slate-100 p-4 sm:p-5">
      <h2 className="font-heading text-lg font-extrabold">{w[11]}</h2>
      <p className="mb-3 text-xs text-slate-500">{squad.source} · {date(squad.checked_at,true)}</p>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-6">{sides.map(side=>{
        const team = squad[side];
        return <div key={side} className="min-w-0 break-words text-sm">
          <h3 className="mb-1 font-bold">{match[side+"_team"]}</h3>
          {team.reports.map(({name,status},i)=><div key={i} className="flex flex-wrap justify-between gap-1 py-1">
            <span>{name}</span><span className="text-xs font-semibold text-orange-700">{w[{injured:12,suspended:13,doubtful:14,unavailable:15}[status]]}</span>
          </div>)}
          {team.starters.length===11 && !data.detailed_statistics?.lineups && <details>
            <summary className="cursor-pointer py-2 font-semibold">{w[16]}</summary>
            <ul>{team.starters.map((name,i)=><li key={i}>{name}</li>)}</ul>
          </details>}
          {!team.starters.length && !team.reports.length && <span className="text-xs text-slate-500">{w[18]}</span>}
        </div>;
      })}</div>
      <p className="mt-3 text-xs text-slate-500">{w[17]}</p>
    </div>}
  </section>;
}

const marks = { soccer_epl:"premierleague", basketball_nba:"nba", soccer_india_super_league:"indiansuperleague" };
export function CompetitionMark({sport}) {
  const icon = marks[sport];
  return icon && <img className="wp-mark" width="24" height="24" loading="lazy" src={`/marks/${icon}.svg`} alt=""/>;
}

const copy = {
  fr:["Classement","pts","Écart","Dernier duel de l’échantillon","victoires sur","matchs"],
  en:["Standings","pts","Gap","Latest meeting in the sample","wins in","games"],
  es:["Clasificación","pts","Diferencia","Último duelo de la muestra","victorias en","partidos"],
  pt:["Classificação","pts","Diferença","Último duelo da amostra","vitórias em","jogos"],
  de:["Tabelle","Pkt.","Abstand","Letztes Duell in der Stichprobe","Siege in","Spielen"],
  ar:["الترتيب","نقطة","الفارق","آخر مواجهة في العينة","انتصارات في","مباريات"]
};
export function MatchPulse({match,data,i18n,summary,date}) {
  const w = copy[i18n.language] || copy.en;
  const table = data.standings;
  const duel = data.h2h?.[0];
  const n = value => i18n.formatNumber(value);
  return <section className="wp-pulse">
    {table && <header><strong>{w[0]} · {date(table.at)}</strong><span>{w[2]} {n(Math.abs(table.home.points-table.away.points))} {w[1]}</span></header>}
    <div className="wp-pulse-grid">{summary.map(({side,wins,played})=>
      <article key={side}>
        <strong><bdi>{match[side+"_team"]}</bdi></strong>
        {table && <p>#{n(table[side].position)} · {n(table[side].points)} {w[1]}</p>}
        <p>{n(wins)} {w[4]} {n(played)} {w[5]}</p>
        <meter min="0" max={played} value={wins} aria-label={match[side+"_team"]}/>
      </article>)}</div>
    {duel && <footer>{w[3]} · {date(duel.date)}<strong><bdi>{duel.home_team} {n(duel.score_home)} – {n(duel.score_away)} {duel.away_team}</bdi></strong></footer>}
  </section>;
}

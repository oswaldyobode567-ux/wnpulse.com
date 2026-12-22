const phrases = {
  fr:["Les probabilités de victoire des deux équipes sont proches.","Le modèle donne plus de chances de victoire à","Buts attendus","Points attendus","Probabilité interne","Marché hors marge"],
  en:["The two teams have similar chances of winning.","The model gives a higher chance of winning to","Expected goals","Expected points","Model estimate","Margin-free market"],
  es:["Ambos equipos tienen opciones de victoria similares.","El modelo da más opciones de victoria a","Goles esperados","Puntos esperados","Estimación interna","Mercado sin margen"],
  pt:["As duas equipas têm hipóteses de vitória semelhantes.","O modelo dá mais hipóteses de vitória a","Golos esperados","Pontos esperados","Estimativa interna","Mercado sem margem"],
  de:["Die Siegchancen beider Teams liegen nahe beieinander.","Die höhere Siegchance hat laut Modell","Erwartete Tore","Erwartete Punkte","Modellschätzung","Markt ohne Marge"],
  ar:["فرص فوز الفريقين متقاربة.","يمنح النموذج فرصة فوز أكبر لفريق","الأهداف المتوقعة","النقاط المتوقعة","تقدير النموذج","السوق دون هامش"]
};
export function sportBrief(language, match, pick, outcomes) {
  const words = phrases[language] || phrases.en;
  const n = new Intl.NumberFormat(language,{maximumFractionDigits:2});
  const model = pick.multi_market || {};
  const parts = [];
  if (outcomes) {
    parts.push(Math.abs(outcomes[0]-outcomes[2])<5 ? words[0] :
      `${words[1]} ${outcomes[0]>outcomes[2] ? match.home_team : match.away_team}.`);
  }
  const scores = [model.expected_home_goals,model.expected_away_goals];
  if (scores.every(v=>Number.isFinite(v) && v>=0)) {
    const points = ["basketball","american_football","baseball"].includes(model.metric_family);
    parts.push(`${words[points?3:2]} · ${match.home_team} ${n.format(scores[0])} – ${match.away_team} ${n.format(scores[1])}.`);
  }
  const win = pick.estimated_win_probability, price = pick.market_probability;
  if (pick.pick && pick.probability_source !== "bookmaker_consensus" &&
      [win,price].every(v=>Number.isFinite(v) && v>=0 && v<=100)) {
    parts.push(`${words[4]} ${n.format(win)} % · ${words[5]} ${n.format(price)} %.`);
  }
  return parts.join(" ");
}

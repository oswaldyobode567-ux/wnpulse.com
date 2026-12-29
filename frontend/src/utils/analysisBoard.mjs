// Presentation only. This never selects a bet or changes the official journal.
const key = row => JSON.stringify([row.market, row.team ?? null, row.pick_point == null ? null : Number(row.pick_point),
  row.pick?.trim().toLowerCase().replace(/(\d),(\d)/g,"$1.$2")]);
const valid = n => Number.isFinite(n) && n >= 0 && n <= 100;

function byFamily(rows) {
  const counts = new Map();
  return rows.map(row => {
    const rank = counts.get(row.market) || 0;
    counts.set(row.market, rank + 1);
    return {row, rank};
  }).sort((a,b) => a.rank-b.rank).map(item => item.row);
}

export function analysisBoard(match, prediction, estimates, choices, now = Date.now()) {
  const seen = new Set(choices.map(key));
  const priced = [], other = [];
  if (prediction.locked) return {priced, other};
  const upcoming = !match.completed && !match.is_finished && !match.is_live &&
    !prediction.is_live && !prediction.is_finished && !prediction.analysis_snapshot?.archived &&
    Date.parse(match.commence_time) > now;
  if (upcoming && Array.isArray(prediction.priced_analysis)) {
    for (const row of prediction.priced_analysis) {
      const age = now - Date.parse(row?.quote_updated_at);
      if (!row?.verified_price || row.analysis_only !== true || row.synthetic || !row.pick ||
          !Number.isFinite(row.pick_odds) || row.pick_odds < 1.20 || !valid(row.estimated_win_probability) ||
          !(age >= 0 && age <= 5400000) || seen.has(key(row))) continue;
      seen.add(key(row));
      priced.push(row);
    }
  }
  for (const row of estimates) {
    if (!row?.pick || seen.has(key(row))) continue;
    seen.add(key(row));
    other.push(row);
  }
  priced.sort((a,b) => b.estimated_win_probability-a.estimated_win_probability || b.pick_odds-a.pick_odds);
  // When there is no verified quote, lead with the more open questions rather
  // than the most one-sided handicaps and team totals. Keep every estimate.
  const distance = r => valid(r.estimated_win_probability) ? Math.abs(50-r.estimated_win_probability) : Infinity;
  other.sort((a,b) => distance(a)-distance(b));
  return {priced:byFamily(priced), other:byFamily(other)};
}

// Stake is returned on a push, so p(win) * decimalOdds + p(push) = 1.
export function breakEven(row) {
  return valid(row.push_probability) && Number.isFinite(row.pick_odds) && row.pick_odds > 1
    ? (100-row.push_probability)/row.pick_odds : null;
}

export const boardCopy = {
  fr:["Marchés avec cotes vérifiées","Cotes à partir de 1,20, comparées chez au moins trois opérateurs dans les 90 dernières minutes. Ces estimations restent hors du bilan officiel.","Autres marchés cotés","Autres probabilités du modèle","Estimation sans cote retenue","Seuil d’équilibre estimé"],
  en:["Markets with verified odds","Odds of 1.20 or more, compared across at least three operators in the last 90 minutes. These estimates are excluded from official results.","More priced markets","Other model probabilities","Estimate without a qualifying price","Estimated break-even probability"],
  de:["Märkte mit geprüften Quoten","Quoten ab 1,20 von mindestens drei Anbietern aus den letzten 90 Minuten. Diese Schätzungen zählen nicht zur offiziellen Bilanz.","Weitere Märkte mit Quoten","Weitere Modellwahrscheinlichkeiten","Schätzung ohne passende Quote","Geschätzte Gewinnschwelle"],
  es:["Mercados con cuotas verificadas","Cuotas desde 1,20 de al menos tres operadores en los últimos 90 minutos. Estas estimaciones quedan fuera del balance oficial.","Más mercados con cuotas","Otras probabilidades del modelo","Estimación sin cuota válida","Umbral de equilibrio estimado"],
  pt:["Mercados com odds verificadas","Odds a partir de 1,20 de pelo menos três operadores nos últimos 90 minutos. Estas estimativas ficam fora do balanço oficial.","Mais mercados com odds","Outras probabilidades do modelo","Estimativa sem odd válida","Ponto de equilíbrio estimado"],
  ar:["أسواق بأسعار مؤكدة","أسعار تبدأ من 1.20 لدى ثلاثة مزودين على الأقل خلال آخر 90 دقيقة. هذه التقديرات خارج النتائج الرسمية.","أسواق إضافية بأسعار","احتمالات أخرى للنموذج","تقدير دون سعر مستوفٍ للشروط","نقطة التعادل المقدّرة"]
};

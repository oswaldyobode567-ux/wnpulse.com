const words = {
  fr: ["Probabilité estimée", "Sans cote", "Estimations sans cote · hors bilan officiel", "Enregistrement réservé aux tickets entièrement cotés."],
  en: ["Estimated probability", "No odds", "Unpriced estimates · outside the official record", "Saving requires odds for every selection."],
  de: ["Geschätzte Wahrscheinlichkeit", "Ohne Quote", "Schätzungen ohne Quote · außerhalb der offiziellen Bilanz", "Speichern nur mit Quoten für alle Tipps."],
  es: ["Probabilidad estimada", "Sin cuota", "Estimaciones sin cuota · fuera del balance oficial", "Solo se guardan boletos con todas las cuotas."],
  pt: ["Probabilidade estimada", "Sem cotação", "Estimativas sem cotação · fora do histórico oficial", "Só é possível guardar boletins com todas as cotações."],
  ar: ["الاحتمال المقدّر", "دون سعر", "تقديرات دون أسعار خارج السجل الرسمي", "يتطلب الحفظ أسعارًا لكل الاختيارات."]
};

export function probabilityWords(i18n) {
  return words[String(i18n.language || i18n.locale || "fr").slice(0, 2)] || words.fr;
}

export function winPercent(leg, i18n) {
  const value = leg.estimated_win_probability;
  return Number.isFinite(value) && value >= 0 && value <= 100
    ? new Intl.NumberFormat(i18n.locale, {maximumFractionDigits:2}).format(value) + " %" : "";
}

export function canShareEstimates(legs, expires, now = Date.now()) {
  return Array.isArray(legs) && legs.length > 0 && Date.parse(expires) > now &&
    legs.every(leg => leg && leg.home_team && leg.away_team && leg.pick && leg.market &&
      !leg.locked && !leg.is_live && !leg.is_finished && Date.parse(leg.commence_time) > now &&
      Number.isFinite(leg.estimated_win_probability) && leg.estimated_win_probability >= 0 &&
      leg.estimated_win_probability <= 100);
}

export function estimateMessage(legs, title, i18n) {
  const [label, unpriced, note] = probabilityWords(i18n);
  const date = new Intl.DateTimeFormat(i18n.locale, {dateStyle:"medium", timeStyle:"short"});
  const zone = date.resolvedOptions().timeZone;
  const rows = legs.map((leg, index) => {
    const price = leg.pick_odds > 1 ? "@ " + new Intl.NumberFormat(i18n.locale).format(leg.pick_odds) : unpriced;
    const percent = winPercent(leg, i18n);
    return [
      (index+1) + ". " + leg.home_team + " – " + leg.away_team,
      [leg.competition || leg.sport_title, date.format(new Date(leg.commence_time))].filter(Boolean).join(" · "),
      [i18n.bet(leg.market_label || leg.market), i18n.bet(leg.pick), price].join(" · "),
      percent && label + " · " + percent
    ].filter(Boolean).join("\n");
  });
  return ["WNPulse · " + title, note + " · " + zone, ...rows, "18+ · " + i18n.t("Aucun gain garanti."), "https://wnpulse.com"].join("\n\n");
}

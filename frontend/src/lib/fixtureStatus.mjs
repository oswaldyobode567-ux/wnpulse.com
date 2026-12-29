const text = {
  fr: ["Cotes en attente", "Le match est confirmé. Les cotes reçues ne permettent pas encore de publier un pronostic.", "Actualiser la fiche"],
  en: ["Awaiting odds", "The fixture is confirmed. There are no usable odds for a prediction yet.", "Refresh match"],
  de: ["Quoten ausstehend", "Die Begegnung ist bestätigt. Für einen Tipp fehlen noch verwertbare Quoten.", "Spiel aktualisieren"],
  es: ["Cuotas pendientes", "El partido está confirmado. Aún no hay cuotas utilizables para publicar un pronóstico.", "Actualizar ficha"],
  pt: ["A aguardar odds", "O jogo está confirmado. Ainda não há odds suficientes para publicar um prognóstico.", "Atualizar jogo"],
  ar: ["بانتظار الأسعار", "المباراة مؤكدة. لا تتوفر بعد أسعار صالحة لنشر توقع.", "تحديث المباراة"],
};
const review = {
  fr: ["Analyse en cours", "L’historique vérifié des équipes est encore insuffisant.", "Aucune sélection retenue", "Les marchés analysés ne remplissent pas les critères de publication. Les prochaines cotes seront réévaluées."],
  en: ["Analysis in progress", "There is not enough verified team history yet.", "No pick selected", "The markets reviewed did not meet the publication criteria. New odds will be reviewed."],
  de: ["Analyse läuft", "Es liegen noch zu wenige bestätigte Teamdaten vor.", "Kein Tipp ausgewählt", "Die geprüften Märkte erfüllen die Kriterien noch nicht. Neue Quoten werden erneut geprüft."],
  es: ["Análisis en curso", "Todavía faltan datos verificados de los equipos.", "Sin selección", "Los mercados analizados no cumplen los criterios de publicación. Se revisarán las nuevas cuotas."],
  pt: ["Análise em curso", "Ainda não há histórico verificado suficiente das equipas.", "Sem seleção", "Os mercados analisados não cumprem os critérios de publicação. As novas odds serão avaliadas."],
  ar: ["التحليل جارٍ", "لا تتوفر بعد بيانات سابقة موثوقة كافية عن الفريقين.", "لم يتم اختيار توقع", "الأسواق التي تم تحليلها لا تستوفي معايير النشر حالياً. سنراجع الأسعار الجديدة."],
};

export function fixtureStatus(match, language) {
  const pred = match?.prediction;
  if (!match || pred?.pick || pred?.locked || pred?.is_live || pred?.is_finished ||
      match.completed || match.is_finished || match.is_live || !(Date.parse(match.commence_time) > Date.now())) return null;
  const waiting = text[language] || text.en;
  if (match.schedule_only || pred?.unavailable_reason === "awaiting_quotes") return waiting;
  const words = review[language] || review.en;
  if (pred?.unavailable_reason === "insufficient_history") return [words[0], words[1], waiting[2]];
  if (pred?.unavailable_reason === "no_eligible_selection") return [words[2], words[3], waiting[2]];
  return null;
}

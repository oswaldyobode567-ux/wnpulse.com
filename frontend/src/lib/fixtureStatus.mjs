const text = {
  fr: ["Cotes en attente", "Le match est confirmé. Les cotes reçues ne permettent pas encore de publier un pronostic.", "Actualiser la fiche"],
  en: ["Awaiting odds", "The fixture is confirmed. There are no usable odds for a prediction yet.", "Refresh match"],
  de: ["Quoten ausstehend", "Die Begegnung ist bestätigt. Für einen Tipp fehlen noch verwertbare Quoten.", "Spiel aktualisieren"],
  es: ["Cuotas pendientes", "El partido está confirmado. Aún no hay cuotas utilizables para publicar un pronóstico.", "Actualizar ficha"],
  pt: ["A aguardar odds", "O jogo está confirmado. Ainda não há odds suficientes para publicar um prognóstico.", "Atualizar jogo"],
  ar: ["بانتظار الأسعار", "المباراة مؤكدة. لا تتوفر بعد أسعار صالحة لنشر توقع.", "تحديث المباراة"],
};
export function fixtureStatus(match, language) {
  if (!match?.schedule_only || match.prediction?.pick || match.prediction?.locked ||
      match.is_finished || match.is_live || !(Date.parse(match.commence_time) > Date.now())) return null;
  return text[language] || text.en;
}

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
  if (forecastFor(match) || !match || pred?.pick || pred?.locked || pred?.is_live || pred?.is_finished ||
      match.completed || match.is_finished || match.is_live || !(Date.parse(match.commence_time) > Date.now())) return null;
  const waiting = text[language] || text.en;
  if (match.schedule_only || pred?.unavailable_reason === "awaiting_quotes") return waiting;
  const words = review[language] || review.en;
  if (pred?.unavailable_reason === "insufficient_history") return [words[0], words[1], waiting[2]];
  if (pred?.unavailable_reason === "no_eligible_selection") return [words[2], selectionReason(pred, language) || words[3], waiting[2]];
  if (pred?.unavailable_reason === "insufficient_verified_evidence") return [words[0], (blockers[language] || blockers.en)[7], waiting[2]];
  return null;
}

// Only independent match outcomes are shown while the official pick is empty.
const outlookLabels = {
  fr: ["Tendance du match", "Domicile", "Nul", "Extérieur", "Estimation du modèle · Hors bilan officiel", "Options comparées"],
  en: ["Match outlook", "Home", "Draw", "Away", "Model estimate · Outside official results", "Options compared"],
  de: ["Spieltendenz", "Heim", "Remis", "Auswärts", "Modellschätzung · Außerhalb der offiziellen Bilanz", "Verglichene Optionen"],
  es: ["Tendencia del partido", "Local", "Empate", "Visitante", "Estimación del modelo · Fuera del balance oficial", "Opciones comparadas"],
  pt: ["Tendência do jogo", "Casa", "Empate", "Fora", "Estimativa do modelo · Fora do balanço oficial", "Opções comparadas"],
  ar: ["توقعات المباراة", "المضيف", "تعادل", "الضيف", "تقدير النموذج · خارج النتائج الرسمية", "الخيارات التي تمت مقارنتها"],
};
const blockers = {
  fr: ["Les estimations s’écartent trop des cotes observées.", "Aucune option comparable n’atteint 65 % de chances de réussite selon le modèle.", "Les options à 65 % ou plus ont une cote inférieure à 1,20.", "Moins de trois opérateurs confirment les cotes des options restantes.", "Les cotes proposées sont trop faibles pour le risque estimé après la marge de prudence.", "Le règlement du pari ne peut pas être vérifié.", "Les dernières cotes vérifiables ont plus de 90 minutes.", "Les données disponibles ne permettent pas de vérifier ce pari."],
  en: ["Estimates diverge too far from the odds.", "No comparable option reaches the model’s 65% threshold.", "Options at 65% or above have odds below 1.20.", "Fewer than three operators confirm the remaining prices.", "The odds are too low for the estimated risk after the safety margin.", "Settlement rules could not be verified.", "The latest verifiable odds are over 90 minutes old.", "The data is insufficient to verify this bet."],
  de: ["Die Schätzungen weichen zu stark von den Quoten ab.", "Keine vergleichbare Option erreicht 65 % im Modell.", "Die Quoten der Optionen ab 65 % liegen unter 1,20.", "Weniger als drei Anbieter bestätigen die verbleibenden Quoten.", "Die Quoten sind nach dem Sicherheitsabschlag für das Risiko zu niedrig.", "Die Abrechnungsregeln sind unklar.", "Die letzten bestätigten Quoten sind über 90 Minuten alt.", "Die Daten reichen zur Prüfung dieser Wette nicht aus."],
  es: ["Las estimaciones se alejan demasiado de las cuotas.", "Ninguna opción comparable llega al 65 % según el modelo.", "Las opciones del 65 % o más tienen cuotas inferiores a 1,20.", "Menos de tres operadores confirman las cuotas restantes.", "Tras el margen de seguridad, las cuotas son bajas para el riesgo estimado.", "No se pudo verificar la liquidación.", "Las últimas cuotas verificables tienen más de 90 minutos.", "Faltan datos para verificar la apuesta."],
  pt: ["As estimativas divergem demasiado das odds.", "Nenhuma opção comparável atinge os 65 % do modelo.", "As opções de 65 % ou mais têm odds inferiores a 1,20.", "Menos de três operadores confirmam as odds restantes.", "Após a margem de segurança, as odds são baixas para o risco estimado.", "Não foi possível verificar as regras da aposta.", "As últimas odds verificáveis têm mais de 90 minutos.", "Faltam dados para verificar a aposta."],
  ar: ["تختلف التقديرات كثيرًا عن الأسعار.", "لم يصل أي خيار قابل للمقارنة إلى 65٪ وفق النموذج.", "أسعار الخيارات التي بلغت 65٪ أقل من 1.20.", "أقل من ثلاثة مزودين يؤكدون الأسعار المتبقية.", "الأسعار منخفضة مقارنة بالمخاطر بعد احتساب هامش الأمان.", "تعذر التحقق من قواعد التسوية.", "مر أكثر من 90 دقيقة على آخر أسعار مؤكدة.", "لا تتوفر بيانات كافية للتحقق من الرهان."],
};

export function sportingOutlook(match, language) {
  const pred = match?.prediction;
  if (!pred || pred.pick || pred.locked || pred.is_live || pred.is_finished ||
      match.is_live || match.completed || match.is_finished || !(Date.parse(match.commence_time) > Date.now())) return null;
  const values = pred.outlook;
  if (!Array.isArray(values) || ![2, 3].includes(values.length) ||
      values.some(n => !Number.isFinite(n) || n < 0 || n > 100) ||
      Math.abs(values.reduce((sum,n) => sum + n, 0) - 100) > 0.02) return null;
  const labels = outlookLabels[language] || outlookLabels.en;
  const sides = values.length === 2 ? [labels[1],labels[3]] : labels.slice(1,4);
  return {values, sides, title: labels[0], note: labels[4], compared: labels[5]};
}

function selectionReason(pred, language) {
  const index = ["consistency","probability","odds","sources","return","settlement","freshness","evidence"]
    .indexOf(pred.selection_check?.blocker);
  return (blockers[language] || blockers.en)[index];
}

// Only the current pre-match view may show a forecast. A cached forecast must
// never replace a newly published, locked, live or settled selection.
export function forecastFor(match) {
  const p = match?.prediction;
  if (!p || p.pick || p.has_prediction || p.locked || p.is_live || p.is_finished ||
      match.is_live || match.completed || match.is_finished || match.archived ||
      !(Date.parse(match.commence_time) > Date.now())) return null;
  const f = p.forecast;
  const halfLine = Number.isFinite(f?.point) && Math.abs(f.point % 1) === .5;
  const otherSport = /^(basketball|icehockey|americanfootball|baseball)_/.test(match.sport_key);
  if (f && Number.isFinite(f.probability) && f.probability > 0 && f.probability < 100 &&
      ["model","market","form","league","single"].includes(f.source) &&
      ({h2h:["home","away","draw"], double_chance:["1X","X2","12"], btts:["Yes","No"],
        spreads:(otherSport ? halfLine : [-1.5,1.5].includes(f.point)) ? ["home","away"] : [],
        team_totals:["home","away"].includes(f.team) && (otherSport ? halfLine && f.point>0 : [.5,1.5,2.5].includes(f.point)) ? ["Over","Under"] : [],
        totals:(otherSport ? halfLine && f.point>0 : [1.5,2.5,3.5].includes(f.point)) ? ["Over","Under"] : []})[f.market]?.includes(f.side)) return f;
  // Older cached sheets may contain only a complete model distribution.
  const values = sportingOutlook(match, "en")?.values;
  if (!values) return null;
  const football = match.sport_key?.startsWith("soccer_") && values.length === 3;
  const options = football ? [values[0]+values[1],values[1]+values[2]] : values;
  const probability = Math.max(...options);
  const sides = football ? ["1X","X2"] : values.length === 3 ? ["home","draw","away"] : ["home","away"];
  return probability > 0 && probability < 100 ? {
    probability, side:sides[options.indexOf(probability)], market:football ? "double_chance" : "h2h", source:"model"
  } : null;
}

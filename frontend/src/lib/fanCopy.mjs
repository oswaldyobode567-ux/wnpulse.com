const text = {
  fr: ["La série du moment", "Deux rencontres, une étape à suivre.", "En attendant la suite", "Les prochaines affiches seront à retrouver ici.", "Retrouve les rencontres, les pronostics et les cotes.", "Les pronostics du match", "Probabilité estimée", "Estimation provisoire", "Les sélections du jour", "Tes combinés sur mesure", "Choisis tes sports, tes compétitions et ta période.", "Essaie une autre période ou élargis tes choix.", "18+ · Les cotes évoluent. Aucun gain garanti.", "Confiance moyenne", "Scores à venir", "Suivre les matchs"],
  en: ["The current run", "Two matches, one stage to follow.", "Coming up", "The next fixtures will appear here.", "See the fixtures, picks and odds.", "Match picks", "Estimated probability", "Preliminary estimate", "Today’s picks", "Your custom combos", "Choose your sports, competitions and dates.", "Try other dates or broaden your choices.", "18+ · Odds change. No guaranteed returns.", "Average confidence", "Scores coming soon", "Follow the matches"],
  es: ["La racha actual", "Dos partidos, una etapa.", "Próximamente", "Aquí verás los próximos encuentros.", "Consulta los partidos, pronósticos y cuotas.", "Pronósticos del partido", "Probabilidad estimada", "Estimación provisional", "Pronósticos de hoy", "Tus combinadas a medida", "Elige deportes, competiciones y fechas.", "Prueba otras fechas o amplía tus opciones.", "18+ · Las cuotas cambian. Sin ganancias garantizadas.", "Confianza media", "Resultados próximamente", "Seguir los partidos"],
  pt: ["A série atual", "Dois jogos, uma etapa.", "A seguir", "Os próximos jogos vão aparecer aqui.", "Vê os jogos, prognósticos e odds.", "Prognósticos do jogo", "Probabilidade estimada", "Estimativa provisória", "Prognósticos de hoje", "As tuas múltiplas", "Escolhe os desportos, as competições e as datas.", "Experimenta outras datas ou alarga as opções.", "18+ · As odds mudam. Sem ganhos garantidos.", "Confiança média", "Resultados em breve", "Seguir os jogos"],
  de: ["Die aktuelle Serie", "Zwei Spiele, eine Etappe.", "Demnächst", "Hier erscheinen die nächsten Spiele.", "Sieh dir Spiele, Tipps und Quoten an.", "Tipps zum Spiel", "Geschätzte Wahrscheinlichkeit", "Vorläufige Schätzung", "Tipps des Tages", "Deine eigenen Kombis", "Wähle Sportarten, Wettbewerbe und Zeitraum.", "Ändere den Zeitraum oder erweitere die Auswahl.", "18+ · Quoten ändern sich. Keine Gewinngarantie.", "Durchschnittliche Zuversicht", "Ergebnisse folgen", "Spiele verfolgen"],
  ar: ["السلسلة الحالية", "مباراتان في مرحلة واحدة.", "قريبًا", "ستظهر المباريات القادمة هنا.", "اطّلع على المباريات والتوقعات والمعاملات.", "توقعات المباراة", "الاحتمال التقديري", "تقدير أولي", "اختيارات اليوم", "تجميعاتك الخاصة", "اختر الرياضات والبطولات والفترة.", "جرّب فترة أخرى أو وسّع اختياراتك.", "للبالغين فقط · المعاملات تتغير والأرباح غير مضمونة.", "متوسط الثقة", "النتائج قريبًا", "متابعة المباريات"]
};

export function fanCopy(language) {
  const [series, stage, soon, next, offer, picks, estimate, provisional, today, personal,
    intro, retry, risk, average, scores, follow] = text[language?.split("-")[0]] || text.fr;
  return {series, stage, soon, next, offer, picks, estimate, provisional, today, personal,
    intro, retry, risk, average, scores, follow};
}

// Generated editorial copy can include operational details in any supported language.
export function sportsText(value) {
  const internal = /\b(?:apis?|api[- ]?sports|bookmakers?|backend|dixon[- ]?coles|brier|poisson|oddsapi|provider|engine|moteur|motor|modèle|model|modelo|modell|algorith?m\w*|sources?|fuentes?|fontes?|quellen?|consensus|calibr\w*|snapshot|fournisseur\w*|num_books|pilote|pilot)\b|(?:المصادر|المحرك|خوارزم|النموذج|مزود)/iu;
  return typeof value === "string" ? value.replace(/([.!?])\s+/gu, "$1\n").split(/\n+/u)
    .filter(sentence => !internal.test(sentence) && !/ne permettent pas de justifier ce choix/i.test(sentence)).join(" ").trim() : "";
}

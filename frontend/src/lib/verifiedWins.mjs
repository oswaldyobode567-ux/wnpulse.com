export const winsCopy = {
  fr:["Pronostics gagnants", "Extraits du bilan officiel", "Ces exemples sont choisis parmi les pronostics gagnants. Les résultats passés ne garantissent aucun gain.", "Voir les gagnants récents"],
  en:["Winning picks", "From the official record", "These examples are selected from winning picks. Past results do not guarantee winnings.", "See recent winners"],
  es:["Pronósticos ganadores", "Del historial oficial", "Estos ejemplos se eligen entre los aciertos. Los resultados pasados no garantizan ganancias.", "Ver aciertos recientes"],
  de:["Gewonnene Tipps", "Aus der offiziellen Bilanz", "Diese Beispiele sind ausgewählte Treffer. Frühere Ergebnisse garantieren keine Gewinne.", "Aktuelle Treffer ansehen"],
  pt:["Prognósticos vencedores", "Do histórico oficial", "Exemplos selecionados entre os acertos. Resultados passados não garantem ganhos.", "Ver acertos recentes"],
  ar:["توقعات ناجحة", "من السجل الرسمي", "هذه أمثلة مختارة من التوقعات الناجحة. النتائج السابقة لا تضمن الربح.", "عرض النجاحات الأخيرة"]
};

// Require affirmative verification, including when a browser has an older API response.
export function verifiedWins(data, now = Date.now()) {
  const rows = Array.isArray(data?.examples) ? data.examples : [data?.example];
  const seen = new Set();
  return rows.filter(row => {
    if (row?.result !== "won" || row.status !== "won" || row.result_verified !== true ||
        !Number.isFinite(row.pick_odds) || row.pick_odds <= 1 ||
        !["id", "home_team", "away_team", "pick", "final_score"].every(k => typeof row[k] === "string" && row[k].trim()) ||
        !/^\s*\d+\s*[-:]\s*\d+\s*$/.test(row.final_score)) return false;
    const start = Date.parse(row.start_time), settled = Date.parse(row.settled_at);
    if (!(Date.parse(row.published_at) < start && start <= settled && settled <= now && now-start <= 30*86400000)) return false;
    const key = JSON.stringify([row.sport_key, row.home_team, row.away_team, start]);
    if (seen.has(row.id) || seen.has(key)) return false;
    seen.add(row.id);
    seen.add(key);
    return true;
  }).slice(0,3);
}

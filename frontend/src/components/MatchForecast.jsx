import MatchOutlook from "@/components/MatchOutlook";

const copy = {
  fr: ["Pronostic WinPulse", "ou nul", "Match nul", "Victoire", "Les deux équipes marquent", "Au moins une équipe ne marque pas", "Plus de {line} buts", "Moins de {line} buts", "Modèle WinPulse", "Consensus des cotes", "Forme récente", "Tendance du championnat", "Hors bilan officiel", "matchs", "sources", "Une seule source de cotes", "Temps réglementaire", "Pas de match nul"],
  en: ["WinPulse forecast", "or draw", "Draw", "Win", "Both teams to score", "At least one team fails to score", "Over {line} goals", "Under {line} goals", "WinPulse model", "Market consensus", "Recent form", "League trend", "Outside the official record", "games", "sources", "Single odds source", "Regulation time", "No draw"],
  de: ["WinPulse-Prognose", "oder Unentschieden", "Unentschieden", "Sieg", "Beide Teams treffen", "Mindestens ein Team bleibt torlos", "Über {line} Tore", "Unter {line} Tore", "WinPulse-Modell", "Quotenkonsens", "Aktuelle Form", "Ligatrend", "Außerhalb der offiziellen Bilanz", "Spiele", "Quellen", "Nur eine Quotenquelle", "Reguläre Spielzeit", "Kein Unentschieden"],
  es: ["Pronóstico WinPulse", "o empate", "Empate", "Victoria", "Ambos equipos marcan", "Al menos un equipo no marca", "Más de {line} goles", "Menos de {line} goles", "Modelo WinPulse", "Consenso de cuotas", "Forma reciente", "Tendencia de la liga", "Fuera del balance oficial", "partidos", "fuentes", "Una sola fuente de cuotas", "Tiempo reglamentario", "Sin empate"],
  pt: ["Prognóstico WinPulse", "ou empate", "Empate", "Vitória", "Ambas as equipas marcam", "Pelo menos uma equipa não marca", "Mais de {line} golos", "Menos de {line} golos", "Modelo WinPulse", "Consenso das odds", "Forma recente", "Tendência da liga", "Fora do balanço oficial", "jogos", "fontes", "Uma única fonte de odds", "Tempo regulamentar", "Sem empate"],
  ar: ["توقع WinPulse", "أو التعادل", "تعادل", "فوز", "يسجل الفريقان", "فريق واحد على الأقل لا يسجل", "أكثر من {line} هدف", "أقل من {line} هدف", "نموذج WinPulse", "توافق أسعار السوق", "الأداء الأخير", "اتجاه الدوري", "خارج السجل الرسمي", "مباراة", "مصادر", "مصدر واحد للأسعار", "الوقت الأصلي", "لا تعادل"]
};

const evidence = {
  fr:["Données limitées","Données partielles","Données étoffées","matchs par équipe au minimum","Handicap"],
  en:["Limited data","Partial data","Extensive data","matches per team or more","Handicap"],
  de:["Wenige Daten","Teildaten","Umfangreiche Daten","Spiele pro Team oder mehr","Handicap"],
  es:["Datos limitados","Datos parciales","Datos amplios","partidos por equipo como mínimo","Hándicap"],
  pt:["Dados limitados","Dados parciais","Dados amplos","jogos por equipa no mínimo","Handicap"],
  ar:["بيانات محدودة","بيانات جزئية","بيانات موسعة","مباريات على الأقل لكل فريق","هانديكاب"]
};

const labels = {
  fr:["Suivi dans Résultats","Prudent","Modéré","Risqué"],
  en:["Tracked in Results","Cautious","Moderate","Risky"],
  de:["In Ergebnissen erfasst","Vorsichtig","Moderat","Riskant"],
  es:["En Resultados","Prudente","Moderado","Arriesgado"],
  pt:["Em Resultados","Prudente","Moderado","Arriscado"],
  ar:["مسجل في النتائج","حذر","متوسط","مرتفع المخاطر"]
};

export function riskName(label, language) {
  return (labels[language] || labels.en)[{safe:1,value:2,risky:3}[label]];
}

export default function MatchForecast({match, forecast, language, detail = false}) {
  const words = copy[language] || copy.en;
  const {side, probability, source, sample} = forecast;
  const home = <bdi>{match.home_team}</bdi>;
  const away = <bdi>{match.away_team}</bdi>;
  const line = new Intl.NumberFormat(language).format(forecast.point ?? 2.5);
  const estimate = ({fr:"Estimation seule · cote non vérifiée",en:"Estimate only · odds unverified",de:"Nur Schätzung · Quote unbestätigt",es:"Solo estimación · cuota sin verificar",pt:"Apenas estimativa · odd não verificada",ar:"تقدير فقط · السعر غير مؤكد"})[language] || "Estimate only";
  const terms = evidence[language] || evidence.en;
  const points = {fr:["Plus de","Moins de","points"], en:["Over","Under","points"],
    de:["Über","Unter","Punkte"],es:["Más de","Menos de","puntos"],
    pt:["Mais de","Menos de","pontos"],ar:["أكثر من","أقل من","نقطة"]};
  const units = points[language] || points.en;
  const total = over => /^(basketball|americanfootball|baseball)_/.test(match.sport_key)
    ? [units[over ? 0 : 1],line,units[2]].join(" ") : words[over ? 6 : 7].replace("{line}",line);
  const base = {
    "12": words[17],
    "1X": <>{home} {words[1]}</>, X2: <>{away} {words[1]}</>,
    home: <>{words[3]} · {home}</>, away: <>{words[3]} · {away}</>, draw:words[2],
    Yes:words[4], No:words[5], Over:total(true), Under:total(false)
  }[side];
  const label = forecast.market === "spreads"
    ? <>{terms[4]} · {side === "home" ? home : away} <bdi>{forecast.point > 0 ? "+" : ""}{line}</bdi></>
    : forecast.market === "team_totals" ? <>{forecast.team === "home" ? home : away} · {base}</> : base;
  const basis = words[{model:8,market:9,form:10,league:11,single:15}[source]];
  const percent = new Intl.NumberFormat(language, {style:"percent",maximumFractionDigits:2});
  return <section className={detail ? "" : "wp-pick-panel"} data-testid="match-forecast">
    <h3 className="text-xs font-bold tracking-wide text-slate-600">{words[0]}</h3>
    <div className="mt-2 flex items-center justify-between gap-3">
      <strong className="min-w-0 break-words text-base leading-snug text-slate-900">{label}</strong>
      <bdi className="shrink-0 rounded-lg bg-orange-500/10 px-2 py-1 text-lg font-extrabold tabular-nums text-orange-700">{percent.format(probability/100)}</bdi>
    </div>
    <p className="mt-2 text-xs leading-5 text-slate-600">
      {forecast.regulation && <>{words[16]} · </>}{basis}{sample > 1 && <> · {sample} {words[source === "market" ? 14 : 13]}</>} · {match.prediction?.published_forecast ? (labels[language] || labels.en)[0] : words[12]}
    </p>
    {match.prediction?.published_forecast && !match.prediction.pick_odds && <p className="mt-1 text-xs font-medium text-slate-600">{estimate}</p>}
    {forecast.quality && <p className="mt-1 text-xs font-medium text-slate-600">
      {terms[{limited:0,partial:1,rich:2}[forecast.quality]]}
      {detail && forecast.team_games > 0 && <> · {forecast.team_games} {terms[3]}</>}
    </p>}
    {detail && match.prediction.outlook && <div className="mt-4 border-t border-slate-400/20 pt-4">
      <MatchOutlook match={match} language={language} detail hideNote/>
    </div>}
  </section>;
}

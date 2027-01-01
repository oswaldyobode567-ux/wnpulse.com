import MatchForecast from "@/components/MatchForecast";
import MatchOutlook from "@/components/MatchOutlook";
import FormReview from "@/components/FormReview";
import FootballContext from "@/components/FootballContext";
import { fixtureStatus, forecastFor } from "@/lib/fixtureStatus.mjs";
import { matchStory } from "@/lib/matchStory.mjs";
import { fanCopy, sportsText } from "@/lib/fanCopy.mjs";
import { sportBrief } from "@/utils/sportBrief.mjs";
import { CompetitionMark } from "@/components/CompetitionMark";
import { lineBoard, leadForecasts } from "@/utils/lineBoard.mjs";
import { MatchInsights, TeamBadge, badgeUrl, badgeUrls, MediaCredits, MarketQuotes, PredictionEvidence, MultiMarketBoard, marketWinProbability, matchMarketOverview } from "@/components/MatchCard";
import { useMemo, useEffect, useRef, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import api from "@/lib/api";
import SportsQuickNav from "@/components/SportsQuickNav";
import AppLayout, { StadiumBackdrop, usePageLanguage, FollowPickButton } from "@/components/AppLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ChevronLeft, Brain, AlertTriangle, Lightbulb, Loader2, Lock, Radio, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import PaymentModal from "@/components/payment/PaymentModal";
import { AdminShareActions } from "@/components/MatchCard";

const DISCOVERY_COPY = {
  fr: {title:"Découvre WinPulse : jusqu’à 3 picks gratuits par jour",intro:"Les mêmes sélections pour tous, avec leur explication et leur suivi. Disponibilité selon les rencontres du jour.",pro:"À découvrir avec Pro",reserved:"pronostics réservés actuellement",cta:"Débloquer les pronostics et leurs analyses",offer:"Tu viens de découvrir une analyse WinPulse",offerText:"Accède aux autres sélections et aux marchés analysés inclus dans ton abonnement.",empty:"Les sélections du jour ne sont pas encore disponibles. Reviens un peu plus tard.",error:"Impossible de charger la sélection découverte.",retry:"Réessayer",pending:"Résultat non confirmé",won:"Gagné",lost:"Perdu",void:"Remboursé",count:"sélection(s) disponible(s)",note:"Heures affichées dans ton fuseau. Journée découverte : Africa/Porto-Novo.",noGuarantee:"Aucun gain garanti. Les résultats gagnés et perdus restent visibles.",follow:"Suis ces sélections depuis leur carte pour retrouver leurs résultats.",unavailable:"Aucune sélection exploitable pour cette rencontre actuellement."},
  en: {title:"Discover WinPulse: up to 3 free picks a day",intro:"The same selections for everyone, with explanations and tracking. Subject to today's fixtures.",pro:"Discover with Pro",reserved:"predictions currently reserved",cta:"Unlock predictions and their analysis",offer:"You have explored a WinPulse analysis",offerText:"Access the other selections and analysed markets included in your subscription.",empty:"Today's selections are not available yet. Check back later.",error:"Unable to load the discovery selection.",retry:"Try again",pending:"Result unconfirmed",won:"Won",lost:"Lost",void:"Refunded",count:"selection(s) available",note:"Times shown in your time zone. Discovery day: Africa/Porto-Novo.",noGuarantee:"No guaranteed winnings. Both wins and losses remain visible.",follow:"Follow these selections from their cards to find their results.",unavailable:"No usable selection is currently available for this fixture."},
  es: {title:"Descubre WinPulse: hasta 3 pronósticos gratis al día",intro:"Las mismas selecciones para todos, con explicación y seguimiento. Según los partidos del día.",pro:"Descubre Pro",reserved:"pronósticos reservados actualmente",cta:"Desbloquear pronósticos y análisis",offer:"Has descubierto un análisis WinPulse",offerText:"Accede a las demás selecciones y mercados analizados incluidos en tu suscripción.",empty:"Las selecciones de hoy aún no están disponibles. Vuelve más tarde.",error:"No se pudo cargar la selección gratuita.",retry:"Reintentar",pending:"Resultado sin confirmar",won:"Ganado",lost:"Perdido",void:"Reembolsado",count:"selección(es) disponible(s)",note:"Horarios en tu zona. Día de selección: Africa/Porto-Novo.",noGuarantee:"Sin ganancias garantizadas. Aciertos y pérdidas siguen visibles.",follow:"Sigue las selecciones desde sus tarjetas para consultar los resultados.",unavailable:"No hay ninguna selección disponible para este partido actualmente."},
  pt: {title:"Descobre a WinPulse: até 3 palpites grátis por dia",intro:"As mesmas seleções para todos, com explicação e acompanhamento. Conforme os jogos do dia.",pro:"Descobre o Pro",reserved:"palpites reservados atualmente",cta:"Desbloquear palpites e análises",offer:"Acabaste de descobrir uma análise WinPulse",offerText:"Acede às outras seleções e mercados analisados incluídos na tua subscrição.",empty:"As seleções de hoje ainda não estão disponíveis. Volta mais tarde.",error:"Não foi possível carregar a seleção gratuita.",retry:"Tentar novamente",pending:"Resultado não confirmado",won:"Ganho",lost:"Perdido",void:"Reembolsado",count:"seleção(ões) disponível(is)",note:"Horários no teu fuso. Dia de seleção: Africa/Porto-Novo.",noGuarantee:"Sem ganhos garantidos. Ganhos e perdas continuam visíveis.",follow:"Segue as seleções nos cartões para consultar os resultados.",unavailable:"Não existe uma seleção disponível para este jogo neste momento."},
  de: {title:"WinPulse entdecken: bis zu 3 kostenlose Tipps täglich",intro:"Dieselben Tipps für alle, mit Erklärung und Ergebnisverfolgung. Abhängig von den heutigen Spielen.",pro:"Mit Pro entdecken",reserved:"derzeit reservierte Tipps",cta:"Tipps und Analysen freischalten",offer:"Du hast eine WinPulse-Analyse entdeckt",offerText:"Erhalte die weiteren Tipps und analysierten Märkte deines Abonnements.",empty:"Die heutigen Tipps sind noch nicht verfügbar. Schau später wieder vorbei.",error:"Die kostenlose Auswahl konnte nicht geladen werden.",retry:"Erneut versuchen",pending:"Ergebnis unbestätigt",won:"Gewonnen",lost:"Verloren",void:"Erstattet",count:"verfügbare Tipps",note:"Zeiten in deiner Zeitzone. Auswahltag: Africa/Porto-Novo.",noGuarantee:"Keine garantierten Gewinne. Gewinne und Verluste bleiben sichtbar.",follow:"Verfolge die Tipps über ihre Karten, um Ergebnisse zu sehen.",unavailable:"Für dieses Spiel ist derzeit kein nutzbarer Tipp verfügbar."},
  ar: {title:"اكتشف WinPulse: حتى 3 توقعات مجانية يوميًا",intro:"اختيارات موحدة للجميع مع الشرح والمتابعة، حسب مباريات اليوم.",pro:"اكتشف اشتراك Pro",reserved:"توقعات متاحة للمشتركين حاليًا",cta:"افتح التوقعات وتحليلاتها",offer:"لقد اكتشفت تحليلًا من WinPulse",offerText:"اطلع على الاختيارات الأخرى والأسواق المحللة ضمن اشتراكك.",empty:"اختيارات اليوم غير متاحة بعد. عد لاحقًا.",error:"تعذر تحميل الاختيارات المجانية.",retry:"إعادة المحاولة",pending:"النتيجة غير مؤكدة",won:"فائز",lost:"خاسر",void:"مسترد",count:"اختيارات متاحة",note:"الأوقات بتوقيتك المحلي. يوم الاختيارات: Africa/Porto-Novo.",noGuarantee:"لا توجد أرباح مضمونة. تبقى النتائج الفائزة والخاسرة ظاهرة.",follow:"تابع الاختيارات من بطاقاتها لعرض نتائجها.",unavailable:"لا يوجد توقع متاح لهذه المباراة حاليًا."}
};
function discoveryCopy(language) { return DISCOVERY_COPY[language] || DISCOVERY_COPY.fr; }
const DETAIL_VISUAL_COPY = {
  fr: {riskTitle:"Point de vigilance", risk:"Les cotes et les estimations peuvent évoluer. Vérifie la période et les règles de règlement du marché ; aucun résultat n’est garanti.", source:"Les statistiques ci-dessous sont affichées uniquement lorsqu’elles sont disponibles."},
  en: {riskTitle:"What to watch", risk:"Odds and estimates can change. Check the market period and settlement rules; no outcome is guaranteed.", source:"The statistics below are shown only when available."},
  es: {riskTitle:"Punto de atención", risk:"Las cuotas y estimaciones pueden cambiar. Comprueba el periodo y las reglas del mercado; ningún resultado está garantizado.", source:"Las estadísticas siguientes solo se muestran cuando están disponibles."},
  pt: {riskTitle:"Ponto de atenção", risk:"As cotas e estimativas podem mudar. Confirma o período e as regras do mercado; nenhum resultado é garantido.", source:"As estatísticas abaixo só são apresentadas quando disponíveis."},
  de: {riskTitle:"Worauf du achten solltest", risk:"Quoten und Schätzungen können sich ändern. Prüfe Zeitraum und Marktregeln; kein Ergebnis ist garantiert.", source:"Die folgenden Statistiken werden nur angezeigt, wenn sie verfügbar sind."},
  ar: {riskTitle:"نقطة انتباه", risk:"قد تتغير المعاملات والتقديرات. تحقق من فترة السوق وقواعد التسوية؛ لا توجد نتيجة مضمونة.", source:"تُعرض الإحصاءات أدناه فقط عند توفرها."}
};

function discoveryEvent(event, surface) {
  api.post("/discovery/events", { event, surface }).catch(() => {});
}


function analysisPayload(response) {
  const value = response?.ai_analysis ?? response?.analysis;
  if (typeof value === "string" && value.trim()) {
    return {
      verdict: value.trim(),
      key_factors: [],
      source: "unknown"
    };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const verdict = typeof value.verdict === "string" ? value.verdict : typeof value.summary === "string" ? value.summary : "";
  const factors = Array.isArray(value.key_factors) ? value.key_factors.filter(item => typeof item === "string" && item.trim()) : [];
  if (!verdict.trim() && !factors.length) return null;
  return {
    ...value,
    verdict,
    key_factors: factors,
    risk_alert: typeof value.risk_alert === "string" ? value.risk_alert : "",
    alternative_bet: typeof value.alternative_bet === "string" ? value.alternative_bet : ""
  };
}
function readableNumber(i18n, value, suffix = "") {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return "Non communiqué";
  const number = Number(value);
  return Number.isFinite(number) ? `${new Intl.NumberFormat(i18n.locale, {
    maximumFractionDigits: 2
  }).format(number)}${suffix}` : "Non communiqué";
}
function pickExplanation(i18n, prediction) {
  const pick = String(prediction?.pick || "");
  const market = `${prediction?.market || ""} ${prediction?.market_label || ""} ${pick}`.toLowerCase();
  if (/double.chance/.test(market)) return i18n.t("Cette sélection couvre deux issues du match : celles indiquées dans le pronostic. Elle ne désigne pas nécessairement un vainqueur unique.");
  if (/draw_no_bet|nul rembours/.test(market)) return i18n.t("L’équipe indiquée doit gagner. Si la rencontre se termine sur un nul, la mise est remboursée selon les règles du marché.");
  if (/btts|équipes marquent/.test(market)) return i18n.t("Le pronostic porte sur le fait que les deux équipes marquent ou non pendant la période indiquée par le marché.");
  if (/handicap|spreads/.test(market)) return i18n.t("Le résultat est évalué après application du handicap indiqué dans la sélection. La période et les règles de règlement du bookmaker sont à vérifier.");
  if (/total|plus de|moins de/.test(market)) return i18n.t("La s\xE9lection \xAB {{v0}} \xBB porte sur le total de buts ou de points pour les \xE9quipes et la p\xE9riode indiqu\xE9es par le march\xE9. Elle ne d\xE9pend pas uniquement du vainqueur de la rencontre.", {
    v0: pick
  });
  if (/h2h|vainqueur|1x2|victoire/.test(market)) return /nul|draw/i.test(pick) ? i18n.t("La sélection prévoit un match nul pendant la période indiquée par le marché.") : i18n.t("La s\xE9lection pr\xE9voit la victoire de {{v0}}, selon la p\xE9riode et les r\xE8gles du march\xE9.", {
    v0: pick
  });
  return i18n.t("La s\xE9lection \xAB {{v0}} \xBB d\xE9crit l\u2019\xE9v\xE9nement attendu dans le march\xE9 indiqu\xE9. V\xE9rifie la p\xE9riode et les r\xE8gles de r\xE8glement du bookmaker.", {
    v0: pick
  });
}
export default function MatchDetailPage() {
  const i18n = usePageLanguage();
  const {
    matchId
  } = useParams();
  const navigate = useNavigate();
  const {
    user
  } = useAuth();
  const [responseState, setResponseState] = useState({ owner: null, data: null });
  const owner = user?.id || "anonymous";
  const data = responseState.owner === owner ? responseState.data : null;
  const [insights,setInsights]=useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [loadingMatch, setLoadingMatch] = useState(true);
  const [matchRetry, setMatchRetry] = useState(0);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [matchError, setMatchError] = useState("");
  const [analysisError, setAnalysisError] = useState("");
  const analysisRequest = useRef(null);
  const [payState, setPayState] = useState({
    isOpen: false,
    tier: "PRO"
  });
  const isAdmin = Boolean(user?.is_admin);
  const fan = fanCopy(i18n.language);
  const freeWords = discoveryCopy(i18n.language);
  const forecast = forecastFor(data);
  const pendingOdds = fixtureStatus(data, i18n.language);
  const detailWords = DETAIL_VISUAL_COPY[i18n.language] || DETAIL_VISUAL_COPY.fr;
  useEffect(() => {
    if (data?.prediction?.free_daily_pick && !data.prediction.locked && user?.id) discoveryEvent("analysis_view", "match_detail");
  }, [data, user?.id]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    analysisRequest.current?.abort();
    analysisRequest.current = null;
    setResponseState({ owner: user?.id || "anonymous", data: null });
    setAnalysis(null);
    setInsights(null);
    setAnalysisError("");
    setMatchError("");
    setLoadingAnalysis(false);
    setLoadingMatch(true);
    let retryTimer;
    const readMatch = () => api.get(`/matches/${encodeURIComponent(matchId)}`, {
      signal: controller.signal,
      timeout: 15_000
    });
    readMatch().catch(async error => {
      // The API returns 503 with Retry-After while warming the match catalogue.
      if (!active || error?.response?.status !== 503) throw error;
      const seconds = Number(error.response.headers?.["retry-after"]);
      const delay = seconds > 0 && seconds <= 15 ? seconds : 5;
      await new Promise(resolve => {
        retryTimer = setTimeout(resolve, delay * 1000);
        controller.signal.addEventListener("abort", resolve, { once: true });
      });
      if (!active) throw error;
      return readMatch();
    }).then(r => {
      if (active) setResponseState({ owner: user?.id || "anonymous", data: r.data });
    }).catch(error => {
      if (!active || controller.signal.aborted) return;
      setMatchError(error?.response?.status === 404 ? "Cette rencontre n’est plus disponible dans les matchs actuels." : "La rencontre ne peut pas être chargée pour le moment. Réessaie depuis le dashboard.");
    }).finally(() => {
      if (active) setLoadingMatch(false);
    });
    return () => {
      active = false;
      clearTimeout(retryTimer);
      controller.abort();
      analysisRequest.current?.abort();
      analysisRequest.current = null;
    };
  }, [matchId, user?.id, matchRetry]);
  // Check only the shared catalogue while a future selection is pending.
  // Leave the currently displayed match intact during a background request.
  const waitingForPick = Boolean(data && !data.prediction?.pick && !data.prediction?.locked
    && !data.is_finished && !data.completed && !data.is_live && !data.prediction?.is_live
    && !data.prediction?.is_finished && Date.parse(data.commence_time) > Date.now());
  useEffect(() => {
    if (!waitingForPick || loadingMatch) return;
    const controller = new AbortController();
    let busy = false;
    const refresh = async () => {
      if (busy || document.hidden || Date.parse(data.commence_time) <= Date.now()) return;
      busy = true;
      try {
        const response = await api.get(`/matches/${encodeURIComponent(matchId)}`, {signal: controller.signal, timeout: 10000});
        if (!controller.signal.aborted && String(response.data?.id) === String(matchId)) {
          setResponseState({owner, data:response.data});
        }
      } catch { /* The existing sheet and manual retry remain available. */ }
      finally { busy = false; }
    };
    const timer = window.setInterval(refresh, 120000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      controller.abort();
    };
  }, [waitingForPick, loadingMatch, matchId, owner, data?.commence_time]);
  const fetchAnalysis = async () => {
    if (analysisRequest.current) return;
    const controller = new AbortController();
    analysisRequest.current = controller;
    setAnalysisError("");
    setLoadingAnalysis(true);
    try {
      const {
        data: a
      } = await api.get(`/matches/${encodeURIComponent(matchId)}/analysis`, {
        signal: controller.signal,
        timeout: 20_000,
        params: { lang: i18n.language || "fr" }
      });
      if (controller.signal.aborted || analysisRequest.current !== controller) return;
      const content = analysisPayload(a);
      if (!content) throw new Error("EMPTY_ANALYSIS");
      setAnalysis(content);
    } catch (e) {
      if (controller.signal.aborted || analysisRequest.current !== controller) return;
      setAnalysisError(e?.response?.status === 403 ? "Le serveur réserve cette analyse à Pro. L’explication du pronostic reste disponible ci-dessus." : "L’explication complémentaire est indisponible pour le moment. Les informations du pronostic restent affichées.");
    } finally {
      if (analysisRequest.current === controller) {
        analysisRequest.current = null;
        if (!controller.signal.aborted) setLoadingAnalysis(false);
      }
    }
  };
  const handleBack = () => {
    if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate("/app");
    }
  };
  if (loadingMatch) {
    return <AppLayout>
        <div className="max-w-4xl mx-auto px-4 py-8 space-y-4">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-32" />
          <Skeleton className="h-64" />
        </div>
      </AppLayout>;
  }
  if (!data) {
    return <AppLayout>
        <div className="max-w-4xl mx-auto px-4 py-8"><p role="alert">{i18n.tx(matchError || "Match introuvable.")}</p><Button variant="outline" className="mt-4 me-2" onClick={()=>setMatchRetry(n=>n+1)}>{i18n.t("Réessayer")}</Button><Button asChild variant="outline" className="mt-4"><Link to="/app">{i18n.t("Retour au dashboard")}</Link></Button></div>
      </AppLayout>;
  }
  const p = data.prediction || {};
  const locked = Boolean(p.locked);
  const settledForMember = !isAdmin && Boolean(data.is_finished || data.completed || p.is_finished || ["won", "lost", "void"].includes(p.status));
  const showPick = !settledForMember || p.won === true || p.status === "won";
  const hasSelection = showPick && !locked && Boolean(p.pick);
  const story=matchStory(insights,data,i18n.language);
  const win=marketWinProbability(p);
  const showMarketBoard = !settledForMember && (hasSelection || (p.study_only && !locked)) && (isAdmin || p.priced_analysis?.length>0 || p.multi_market?.probabilities?.length>0 ||
    p.multi_market?.choices?.length>0 || p.recommendations?.length>0);
  const assisted=["gemini","anthropic","openai"].includes(analysis?.source);
  const model = p.multi_market;
  const outcomes = model?.outcomes_1x2;
  const beforeKickoff = !data.is_live && !data.is_finished && Date.parse(data.commence_time) > Date.now();
  const showOutcomes = beforeKickoff && hasSelection && Array.isArray(outcomes) && outcomes.length === 3 &&
    outcomes.every(n => Number.isFinite(n) && n >= 0 && n <= 100) &&
    Math.abs(outcomes.reduce((a,b)=>a+b,0)-100) < 0.02;
  const lead = ({
    fr:["Avant-match","Match nul","Chances estimées sur le temps réglementaire"],
    en:["Match preview","Draw","Estimated chances in regulation time"],
    de:["Vorschau","Unentschieden","Geschätzte Chancen in der regulären Spielzeit"],
    es:["Previa","Empate","Probabilidades estimadas en el tiempo reglamentario"],
    pt:["Pré-jogo","Empate","Probabilidades estimadas no tempo regulamentar"],
    ar:["قبل المباراة","تعادل","الاحتمالات المقدرة في الوقت الأصلي"]
  })[i18n.language] || ["Match preview","Draw","Estimated chances in regulation time"];
  const overview = !hasSelection ? {mode:'locked', rows:[]} : matchMarketOverview(p);
  const preview = overview.rows;
  const overviewCopy=({fr:['Analyse du moteur','Analyses enregistrées','Cotes relevées précédemment, non confirmées actuellement.','Aucune nouvelle sélection vérifiée pour cette rencontre.'],en:['Engine analysis','Recorded analyses','Previously observed odds, not currently confirmed.','No new verified selection for this fixture.'],es:['Análisis del motor','Análisis registrados','Cuotas observadas anteriormente, sin confirmación actual.','No hay una nueva selección verificada.'],pt:['Análise do motor','Análises registadas','Odds anteriores, sem confirmação atual.','Nenhuma nova seleção verificada.'],de:['Modellanalyse','Gespeicherte Analysen','Frühere Quoten, derzeit nicht bestätigt.','Keine neue bestätigte Auswahl.'],ar:['تحليل المحرك','تحليلات مسجلة','معاملات سابقة غير مؤكدة حالياً.','لا يوجد اختيار جديد مؤكد.']})[i18n.language] || ['Engine analysis','Recorded analyses','Previously observed odds, not currently confirmed.','No new verified selection for this fixture.'];
  const previewWords = ({fr:["Analyse actualisée","Autre marché analysé","Probabilité estimée","Cote observée","Pronostic publié"],en:["Updated analysis","Other analysed market","Estimated probability","Observed odds","Published prediction"],es:["Análisis actualizado","Otro mercado analizado","Probabilidad estimada","Cuota observada","Pronóstico publicado"],pt:["Análise atualizada","Outro mercado analisado","Probabilidade estimada","Odd observada","Palpite publicado"],de:["Aktualisierte Analyse","Weiterer analysierter Markt","Geschätzte Wahrscheinlichkeit","Beobachtete Quote","Veröffentlichter Tipp"],ar:["تحليل محدّث","سوق آخر محلل","احتمال تقديري","معامل مرصود","التوقع المنشور"]})[i18n.language] || ["Updated analysis","Other analysed market","Estimated probability","Observed odds","Published prediction"];
  const labelColor = "bg-white border-slate-200";
  return <AppLayout>
      <div className="wp-match-detail min-w-0 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 [overflow-wrap:anywhere]">
        <button onClick={handleBack} className="mb-4 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-slate-600 hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500" data-testid="back-link">
          <ChevronLeft className="h-4 w-4" />{i18n.t("Retour")}</button>
        {/* Match header */}
        <Card className={`wp-detail-header relative mb-4 overflow-hidden rounded-2xl border-slate-200 bg-gradient-to-br from-white via-white to-orange-50 p-4 shadow-sm sm:p-6 ${data.is_live ? "ring-2 ring-rose-500/40" : ""}`} data-testid="match-header"><StadiumBackdrop/><div className="wp-detail-header-content">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-slate-600">
              <CompetitionMark match={data} large/><Badge variant="outline" className="max-w-full whitespace-normal break-words bg-white font-semibold">{i18n.tx(data.sport_title)}</Badge>
              <span>·</span>
              <span>{i18n.formatPattern(data.commence_time, "dddd D MMM · HH:mm")}</span>
            </div> {i18n.tx(data.is_live && <span className="inline-flex items-center gap-1 rounded-full bg-rose-500 text-white px-2.5 py-1 text-[11px] font-black uppercase tracking-wider animate-pulse" data-testid="match-live-badge">
                <Radio className="h-3 w-3" />{i18n.t("LIVE")}</span>)}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 text-center sm:items-center sm:gap-5">
            <div className="text-center">
              <div className="mb-3 flex justify-center"><TeamBadge name={data.home_team} src={badgeUrl(data,"home")} fallbackSrcs={badgeUrls(data,"home")} sport={data.sport_key} kind={data.home_media?.kind} size="large" /></div><div className="break-words font-heading text-base font-extrabold leading-6 text-slate-900 sm:text-xl">{data.home_team}</div>
              <div className="text-xs text-slate-500 mt-1">{i18n.t("Domicile")}</div>
            </div>
            <div className="text-center">
              <div className="mt-5 grid h-10 w-10 place-items-center rounded-full border border-orange-100 bg-white text-xs font-extrabold text-slate-400 sm:mt-0 sm:h-12 sm:w-12">{i18n.t("VS")}</div>
            </div>
            <div className="text-center">
              <div className="mb-3 flex justify-center"><TeamBadge name={data.away_team} src={badgeUrl(data,"away")} fallbackSrcs={badgeUrls(data,"away")} sport={data.sport_key} kind={data.away_media?.kind} size="large" /></div><div className="break-words font-heading text-base font-extrabold leading-6 text-slate-900 sm:text-xl">{data.away_team}</div>
              <div className="text-xs text-slate-500 mt-1">{i18n.t("Ext\xE9rieur")}</div>
            </div>
          </div>
          </div>
        </Card>
        <div className="mb-4"><SportsQuickNav compact active=""/></div>
        <nav aria-label={i18n.t("Navigation de la rencontre")} className="mb-5 flex gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2" data-testid="match-section-navigation">
          {[["match-prediction","Pronostic"],...(hasSelection?[["match-brief","Synthèse"]]:[]),["match-statistics","Statistiques"],...(showMarketBoard?[["match-market-board",story.markets]]:[]),...(hasSelection?[["match-analysis","Analyse"]]:[])].map(([id,label])=><a key={id} href={`#${id}`} className="shrink-0 rounded-lg px-4 py-3 text-sm font-bold text-slate-700 hover:bg-orange-50 hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">{i18n.t(label)}</a>)}
        </nav>
        {hasSelection && <section id="match-brief" className="scroll-mt-24 mb-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" data-testid="match-editorial-brief"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-extrabold text-slate-900">{showOutcomes ? lead[0] : i18n.t("Synthèse du match")}</h2><span className="text-xs text-slate-500">{i18n.formatPattern(data.commence_time,"DD/MM/YYYY HH:mm")}</span></div><p className="mt-2 text-sm leading-6 text-slate-700">{(beforeKickoff && sportBrief(i18n.language,data,p,showOutcomes ? outcomes : null)) || story.intro[0] || i18n.bet(p.pick)}</p>{isAdmin && analysis?.key_factors?.length>0 && <ul className="mt-2 list-disc ps-5 text-sm leading-6 text-slate-700">{analysis.key_factors.slice(0,3).map((factor,index)=><li key={index}>{i18n.tx(factor)}</li>)}</ul>}
          {showOutcomes && <div className="mt-3 border-t pt-3" data-testid="match-outcomes">
            <p className="text-xs text-slate-600">{lead[2]}</p>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center">{[data.home_team,lead[1],data.away_team].map((name,i)=>
              <div key={i} className="min-w-0 break-words text-xs"><bdi>{name}</bdi><strong className="block text-base tabular-nums">{outcomes[i].toLocaleString(i18n.language,{maximumFractionDigits:1})} %</strong></div>)}</div>
          </div>}
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold"><a className="rounded-lg border px-3 py-2 text-orange-700" href="#match-analysis">{i18n.t("Analyse du match")}</a><a className="rounded-lg border px-3 py-2 text-orange-700" href="#match-statistics">{i18n.t("Statistiques")}</a><Link className="rounded-lg border px-3 py-2 text-orange-700" to="/app/explorer?tab=community">{i18n.t("Communauté")}</Link></div></section>}
        {beforeKickoff && !locked && p.line_comparison && <LineComparison report={p.line_comparison} i18n={i18n}/>}
        <div className="wp-detail-grid"><aside className="wp-detail-pick scroll-mt-24" id="match-prediction">

        {!settledForMember && hasSelection && !pendingOdds && (!p.published_forecast || preview.length>0) && <Card className="mb-4 p-4 sm:p-5 border-orange-200 bg-white" data-testid="current-market-summary" data-overview-mode={overview.mode}>
      {isAdmin && <ModelPrices match={data} language={i18n.language}/>}
          <h2 className="mb-3 text-sm font-extrabold text-slate-700">{fan.picks}</h2>
          {overview.mode !== "current" && <p className="mb-3 text-xs text-slate-600">{preview.length ? overviewCopy[2] : overviewCopy[3]}</p>}
          {preview.map((row,index)=><div key={index} className={index ? "mt-4 border-t border-slate-100 pt-4" : ""}>
            <p className="text-xs font-bold uppercase tracking-wide text-orange-700">{overview.mode === "current" ? (index === 0 ? previewWords[0] : `${previewWords[1]} ${index + 1}`) : `${overviewCopy[1]} · ${index + 1}`}</p>
            <h2 className="mt-1 text-xl font-extrabold text-slate-900">{i18n.bet(row.pick)}</h2>
            <div className="mt-2 grid grid-cols-2 gap-3"><Stat label={fan.estimate} value={readableNumber(i18n,marketWinProbability(row)," %")} /><Stat label={previewWords[3]} value={row.pick_odds} mono /></div>
            {isAdmin && <><p className="mt-2 text-xs font-semibold text-slate-600">{row.best_bookmaker}{Number(row.num_books)>0 && <> · {i18n.t("Bookmakers")} : {row.num_books}</>}</p><details className="mt-2 text-sm leading-6 text-slate-600"><summary className="cursor-pointer font-semibold text-orange-700">{i18n.t("Pourquoi cette sélection ?")}</summary><p className="mt-2">{pickExplanation(i18n,row)}</p>{Number.isFinite(row.sport_probability) && <p>{i18n.t("Probabilité du modèle sportif")} : {readableNumber(i18n,row.sport_probability," %")}</p>}{Number.isFinite(row.market_probability) && <p>{i18n.t("Estimation du marché")} : {readableNumber(i18n,row.market_probability," %")}</p>}</details></>}{row.quote_updated_at && <PublishedQuoteDetails prediction={row} compact />}
          </div>)}
        </Card>}
        {/* Prediction summary */}
        {showPick && i18n.tx(!locked && p.published_forecast ? <Card className="mb-6 p-5" data-testid="prediction-summary">
          <MatchForecast match={data} forecast={p.published_forecast} language={i18n.language} detail/>
          <div className="mt-3"><PredictionEvidence prediction={p} compact/></div>
        </Card> : forecast ? <Card className="mb-6 p-5">
          <MatchForecast match={data} forecast={forecast} language={i18n.language} detail/>
        </Card> : !p.pick && !p.locked ? <Card className="mb-6 p-5 text-sm text-slate-600" data-testid="prediction-unavailable">
          <MatchOutlook match={data} language={i18n.language} detail/>
          {pendingOdds ? <>
            <h2 className="font-bold text-slate-900">{pendingOdds[0]}</h2>
            <p className="mt-2 leading-6">{pendingOdds[1]}</p>
            <Button className="mt-3" variant="outline" onClick={() => setMatchRetry(n => n + 1)}>{pendingOdds[2]}</Button>
          </> : freeWords.unavailable}
        </Card> : locked ? <Card className="border border-dashed border-orange-300 bg-gradient-to-br from-orange-50 to-rose-50 p-6 mb-6" data-testid="prediction-locked">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl wp-gradient-warm grid place-items-center text-white flex-shrink-0">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wider text-orange-700 font-bold mb-1">{i18n.t("Pronostic verrouill\xE9")}</div>
                  <div className="font-heading text-xl font-extrabold text-slate-900">{i18n.t("Passe Pro pour voir le pick complet")}</div>
                  <div className="text-sm text-slate-700 mt-1">{freeWords.offerText}</div>
                </div>
              </div>
            </div>
            <Button className="wp-gradient-warm text-white border-0 hover:opacity-90" data-testid="upgrade-cta-match" onClick={() => setPayState({
          isOpen: true,
          tier: "PRO"
        })}>{i18n.t("D\xE9couvrir l\u2019offre Pro")}<ChevronLeft className="h-4 w-4 ms-2 rotate-180" />
            </Button>
          </Card> : <Card className={`mb-5 rounded-3xl border ${labelColor} p-4 shadow-sm sm:p-6`} data-testid="prediction-summary">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wider text-slate-600 font-semibold mb-1 flex items-center gap-2">
                <span>{previewWords[4]}</span>
                {i18n.tx(p.market_label && <span className="inline-flex items-center rounded-full bg-white border border-orange-200 text-orange-700 px-1.5 py-0 text-[10px] font-bold uppercase tracking-wide">
                    {i18n.bet(p.market_label)}
                  </span>)}
              </div>
              <div className="font-heading text-2xl font-extrabold leading-tight text-slate-900 [overflow-wrap:anywhere] sm:text-3xl">
                {i18n.bet(p.pick)}

              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-200/60">
            <Stat label={fan.estimate} value={readableNumber(i18n, marketWinProbability(p), " %")} />
            <Stat label={i18n.t("Cote publiée")} value={p.pick_odds} mono />
          </div>
          <div className="mt-3"><PredictionEvidence prediction={p} compact /></div>
          <PublishedQuoteDetails prediction={p} compact />
          {i18n.tx(isAdmin && <div className="mt-4 pt-4 border-t border-slate-200/60 flex items-center justify-between gap-2">
              <details className="text-xs text-slate-500"><summary className="cursor-pointer font-semibold">{i18n.t("Bookmakers utilis\xE9s :")}</summary>{i18n.tx(" ")}
                {i18n.tx((p.bookmakers_used || []).slice(0, 5).map(b => b.title || b.key).join(", ") || "—")}
              </details>
              <AdminShareActions isAdmin={isAdmin} item={{ ...data, prediction: p }} />
            </div>)}
        </Card>)}
        {isAdmin && !locked && <details className="mb-4"><summary className="cursor-pointer text-xs text-slate-500">{i18n.t("Administration · diagnostic")}</summary><DecisionReport matchId={matchId} owner={owner} match={data} /></details>}
        </aside><section className="wp-detail-analysis scroll-mt-24" id="match-statistics">
        {hasSelection && p.free_daily_pick && <Card className="mb-6 space-y-3 rounded-2xl border-orange-200 bg-gradient-to-br from-slate-950 to-slate-900 p-5 text-white" data-testid="free-analysis-upgrade">
          <h2 className="font-heading text-lg font-bold">{freeWords.offer}</h2>
          <p className="text-sm leading-6 text-slate-200">{freeWords.offerText}</p>
          <FollowPickButton matchId={matchId} pick={p.pick} market={p.market} disabled={p.is_live || p.is_finished} />
          <Button className="h-auto min-h-11 w-full whitespace-normal bg-orange-600 px-4 py-3 text-white hover:bg-orange-700 sm:w-auto" onClick={()=>{discoveryEvent("upgrade_click", "match_detail");setPayState({isOpen:true,tier:"PRO"});}}>{freeWords.cta}</Button>
        </Card>}

        {!locked && p.form_review && <FormReview key={matchId} match={data} review={p.form_review} language={i18n.language} />}
        <FootballContext match={data} data={insights} language={i18n.language} />
        <MatchInsights onInsights={setInsights} key={`${owner}:${matchId}`} match={data} />
        {/* AI Analysis */}
        {i18n.tx(hasSelection && <Card id="match-analysis" className="scroll-mt-24 bg-white border-slate-200 p-6 mb-6" data-testid="ai-analysis-card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Brain className="h-5 w-5 text-orange-600" />
              <h2 className="font-heading text-lg font-bold text-slate-900">{i18n.t("Analyse du match")}</h2>
            </div>
            {i18n.tx(!analysis && !locked && !pendingOdds && <Button size="sm" className="wp-gradient-warm text-white border-0 hover:opacity-90" onClick={fetchAnalysis} disabled={loadingAnalysis} data-testid="run-analysis-btn">
                {i18n.tx(loadingAnalysis ? <Loader2 className="h-4 w-4 animate-spin" /> : analysisError ? "Réessayer" : "Enrichir l’explication")}
              </Button>)}
          </div>
          <div className="space-y-4 text-sm leading-7 text-slate-700" data-testid="match-story">
            <h3 className="text-xl font-extrabold leading-tight text-slate-900"><bdi>{data.home_team}</bdi> <span className="text-orange-500">×</span> <bdi>{data.away_team}</bdi></h3>
            <p className="text-xs font-bold tracking-wide text-slate-500">{i18n.tx(data.sport_title)} · {i18n.formatPattern(data.commence_time,"DD/MM/YYYY HH:mm")}</p>
            {story.intro.length>0 && <p className="border-s-4 border-teal-500 ps-4">{story.intro.join(" ")}</p>}
            {(!story.intro.length && beforeKickoff) && <p>{sportBrief(i18n.language,data,p,showOutcomes?outcomes:null)}</p>}
            {(analysis || loadingAnalysis || analysisError) && story.detail.length>0 && <div>
              <h4 className="font-bold text-slate-900">{story.heading}</h4>
              {story.detail.map(line=><p key={line}>{line}</p>)}
            </div>}
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-4">
              <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase text-orange-800">
                {i18n.t("Verdict")}
                {win!=null && <span>{fan.estimate} · {readableNumber(i18n,win," %")}</span>}
              </div>
              <strong className="text-lg text-slate-900">{i18n.bet(p.pick)}</strong>
              {showOutcomes && <div className="flex flex-wrap gap-x-4 text-xs">{[data.home_team,lead[1],data.away_team].map((team,i)=><span key={i}>{team} · {readableNumber(i18n,outcomes[i]," %")}</span>)}</div>}
              {story.verdict && <p>{story.verdict}</p>}
              {assisted && <p>{sportsText(analysis.verdict)}</p>}
            </div>
          </div>
          {analysisError && <p className="mt-3 text-sm text-amber-800" role="alert">{i18n.tx(analysisError)}</p>}
          {i18n.tx(analysis && <div className="mt-4 space-y-4" data-testid="analysis-content">
              {i18n.tx((isAdmin ? analysis.key_factors : analysis.key_factors.map(sportsText).filter(Boolean)).length > 0 && <div>
                  <div className="text-xs uppercase tracking-wider text-slate-600 font-bold mb-2">{i18n.t("Facteurs cl\xE9s")}</div>
                  <ul className="space-y-1.5">
                    {i18n.tx((isAdmin ? analysis.key_factors : analysis.key_factors.map(sportsText).filter(Boolean)).map((f, i) => <li key={i} className="text-sm text-slate-700 flex gap-2">
                        <span className="text-orange-600 font-bold">·</span>
                        <span>{i18n.tx(f)}</span>
                      </li>))}
                  </ul>
                </div>)}
              {i18n.tx(analysis.risk_alert && <details className="text-xs text-slate-500"><summary className="cursor-pointer">{detailWords.riskTitle}</summary><p className="mt-2">{isAdmin ? analysis.risk_alert : sportsText(analysis.risk_alert) || fan.risk}</p></details>)}
              {["gemini", "anthropic", "openai"].includes(analysis.source) && <p className="mt-2 text-xs text-slate-500">{i18n.t("Résumé assisté par IA")}</p>}
            </div>)}
        </Card>)}
        {showMarketBoard && <section id="match-market-board" className="scroll-mt-24"><MultiMarketBoard prediction={p} match={data} />{isAdmin && !locked && !p.is_live && !p.is_finished && !p.analysis_snapshot?.archived && <ReceivedMarkets match={data} language={i18n.language}/> }</section>}
        {isAdmin && !locked && <details className="mb-4"><summary className="cursor-pointer text-xs text-slate-500">{i18n.t("Administration · cotes")}</summary><MarketQuotes match={data} /></details>}
        <MediaCredits match={data} />
        {!locked && <p className="mb-4 text-xs leading-5 text-slate-500">{detailWords.risk}</p>}
        </section></div>
      </div>
      <PaymentModal isOpen={payState.isOpen} onClose={() => setPayState({
      isOpen: false,
      tier: payState.tier
    })} targetTier={payState.tier} />
    </AppLayout>;
}
function PublishedQuoteDetails({ prediction, compact = false }) {
  const i18n = usePageLanguage();
  const copy = {
    fr: ["Source de la cote", "Heure de la cote", "Heure indisponible", "Cote ancienne lors de l’analyse"],
    en: ["Odds source", "Quote time", "Quote time unavailable", "Quote was stale at analysis time"],
    es: ["Fuente de la cuota", "Hora de la cuota", "Hora no disponible", "Cuota desactualizada durante el análisis"],
    pt: ["Fonte da cota", "Hora da cota", "Hora indisponível", "Cota desatualizada durante a análise"],
    de: ["Quotenquelle", "Zeitpunkt der Quote", "Zeitpunkt unbekannt", "Quote war bei der Analyse veraltet"],
    ar: ["مصدر المعامل", "وقت المعامل", "وقت المعامل غير متاح", "المعامل كان قديماً عند التحليل"],
  }[i18n.language] || ["Odds source", "Quote time", "Quote time unavailable", "Quote was stale at analysis time"];
  if (!Number.isFinite(Number(prediction.pick_odds)) || Number(prediction.pick_odds) <= 1) return null;
  const stamp = prediction.quote_updated_at;
  const hasTime = Boolean(stamp && Number.isFinite(Date.parse(stamp)));
  return <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs leading-5 text-slate-600" data-testid="published-quote-details">
    {!compact && prediction.best_bookmaker && <span>{copy[0]} <strong className="text-slate-800">{prediction.best_bookmaker}</strong></span>}
    {hasTime ? <span>{copy[1]} <time dateTime={stamp}>{i18n.formatDate(stamp, { dateStyle: "medium", timeStyle: "short" })}</time></span> : <span>{copy[2]}</span>}
    {prediction.quote_status === "stale" && <span className="font-semibold text-amber-800">{copy[3]}</span>}
  </div>;
}

function Stat({ label, value, mono }) {
  const i18n = usePageLanguage();
  return <div className="min-w-0">
    <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{i18n.tx(label)}</div>
    <div className={`break-words font-bold text-slate-900 ${mono ? "font-mono" : ""}`}>{value == null || value === "" ? "—" : i18n.tx(value)}</div>
  </div>;
}

const DECISION_COPY = {
  "fr": {
    "title": "La fiche de décision",
    "intro": "Les données qui accompagnent ce choix, leurs limites et leur historique.",
    "evidence": "Données du moteur",
    "cautions": "Points de vigilance",
    "engine_estimate": "Indicateur du moteur : {value} % (non garanti).",
    "source_count": "Bookmakers annoncés par le moteur : {value}.",
    "uncertain_estimate": "Le signal du moteur reste incertain.",
    "few_sources": "Peu de bookmakers annoncés pour cette sélection.",
    "unknown_sources": "Le nombre de sources n’est pas communiqué.",
    "unknown_freshness": "La date de collecte des cotes n’est pas communiquée.",
    "old_odds": "Les cotes disponibles ont plus de 24 heures.",
    "missing_history": "Aucun historique récent vérifié disponible ici.",
    "partial_history": "L’historique récent ne couvre qu’une des deux équipes.",
    "old_history": "Les statistiques disponibles datent de plus de 24 heures.",
    "alwaysRisk": "Une sélection peut perdre, même avec des données complètes.",
    "coverage": "Couverture des données",
    "complete": "Historique des deux équipes",
    "partial": "Historique partiel",
    "unavailable": "Données indisponibles",
    "games": "Matchs observés : domicile {home} · extérieur {away}",
    "collected": "Cotes collectées",
    "source": "Source des statistiques",
    "cohort": "Sélections historiques comparables",
    "basis": "Même compétition, marché, version du moteur, tranche de cote et tranche de confiance, sur les 90 jours précédents.",
    "wins": "Gagnées",
    "losses": "Perdues",
    "voids": "Remboursées",
    "rate": "Taux observé",
    "limited": "Moins de 30 sélections départagées : échantillon limité. Ce taux ne prédit pas l’issue du match.",
    "historical": "Résultats passés, pas une probabilité pour cette rencontre. Plusieurs sélections peuvent concerner un même match.",
    "none": "Aucun résultat comparable exploitable.",
    "frozen": "Première fiche enregistrée avant le coup d’envoi",
    "frozenNote": "Cette copie conserve la cote et l’indicateur lors de la première consultation ; elle n’est pas réécrite lorsque les cotes changent.",
    "notFrozen": "Aucune copie avant-match disponible. La date d’enregistrement n’est jamais reconstituée.",
    "initialOdds": "Cote enregistrée",
    "initialEstimate": "Indicateur enregistré",
    "recorded": "Enregistrée le",
    "result": "Résultat confirmé",
    "won": "Gagné",
    "lost": "Perdu",
    "void": "Remboursé",
    "retry": "Réessayer",
    "error": "La fiche ne peut pas être chargée. Le pronostic et les autres détails restent disponibles.",
    "loading": "Préparation de la fiche…",
    "unknown": "Non communiqué",
    "model": "Version du moteur",
    "contextTitle": "Forme récente observée",
    "contextNote": "Ces statistiques décrivent les matchs observés. Elles ne sont pas nécessairement utilisées par le moteur actuel ; adversaires et périodes peuvent différer.",
    "winsGames": "victoires / matchs",
    "history_against_pick": "Le taux de victoires récent de l’équipe choisie est inférieur à celui de l’adversaire dans les échantillons disponibles."
  },
  "en": {
    "title": "Decision report",
    "intro": "The evidence behind this selection, its limits and its history.",
    "evidence": "Engine data",
    "cautions": "Points to consider",
    "engine_estimate": "Engine indicator: {value}% (not guaranteed).",
    "source_count": "Bookmakers reported by the engine: {value}.",
    "uncertain_estimate": "The engine signal remains uncertain.",
    "few_sources": "Few bookmakers reported for this selection.",
    "unknown_sources": "The source count is not provided.",
    "unknown_freshness": "The odds collection time is not provided.",
    "old_odds": "Available odds are more than 24 hours old.",
    "missing_history": "No verified recent history is available here.",
    "partial_history": "Recent history covers only one team.",
    "old_history": "Available statistics are over 24 hours old.",
    "alwaysRisk": "A selection may lose even with complete data.",
    "coverage": "Data coverage",
    "complete": "History for both teams",
    "partial": "Partial history",
    "unavailable": "Data unavailable",
    "games": "Observed games: home {home} · away {away}",
    "collected": "Odds collected",
    "source": "Statistics source",
    "cohort": "Comparable historical selections",
    "basis": "Same competition, market, engine version, odds band and confidence band over the preceding 90 days.",
    "wins": "Won",
    "losses": "Lost",
    "voids": "Refunded",
    "rate": "Observed win rate",
    "limited": "Fewer than 30 graded selections: limited sample. This rate does not predict this match.",
    "historical": "Past results, not a probability for this fixture. Multiple selections may concern one match.",
    "none": "No usable comparable results.",
    "frozen": "First report recorded before kickoff",
    "frozenNote": "This copy preserves the odds and indicator at the first visit; later odds changes do not rewrite it.",
    "notFrozen": "No pre-match copy available. Recording dates are never reconstructed.",
    "initialOdds": "Recorded odds",
    "initialEstimate": "Recorded indicator",
    "recorded": "Recorded on",
    "result": "Confirmed result",
    "won": "Won",
    "lost": "Lost",
    "void": "Refunded",
    "retry": "Retry",
    "error": "Unable to load this report. The prediction and other details remain available.",
    "loading": "Preparing report…",
    "unknown": "Not provided",
    "model": "Engine version",
    "contextTitle": "Observed recent form",
    "contextNote": "These statistics describe observed games. The current engine may not use them; opponents and periods may differ.",
    "winsGames": "wins / games",
    "history_against_pick": "The selected team has a lower recent win rate than its opponent in the available samples."
  },
  "es": {
    "title": "Ficha de decisión",
    "intro": "Datos que acompañan la selección, sus límites e historial.",
    "evidence": "Datos del motor",
    "cautions": "Puntos de atención",
    "engine_estimate": "Indicador del motor: {value}% (sin garantía).",
    "source_count": "Casas indicadas por el motor: {value}.",
    "uncertain_estimate": "La señal del motor sigue siendo incierta.",
    "few_sources": "Pocas casas indicadas para esta selección.",
    "unknown_sources": "No se indica el número de fuentes.",
    "unknown_freshness": "No se indica cuándo se recogieron las cuotas.",
    "old_odds": "Las cuotas disponibles tienen más de 24 horas.",
    "missing_history": "No hay historial reciente verificado disponible.",
    "partial_history": "El historial reciente solo cubre un equipo.",
    "old_history": "Las estadísticas tienen más de 24 horas.",
    "alwaysRisk": "Una selección puede perder incluso con datos completos.",
    "coverage": "Cobertura de datos",
    "complete": "Historial de ambos equipos",
    "partial": "Historial parcial",
    "unavailable": "Datos no disponibles",
    "games": "Partidos observados: local {home} · visitante {away}",
    "collected": "Cuotas recogidas",
    "source": "Fuente estadística",
    "cohort": "Selecciones históricas comparables",
    "basis": "Misma competición, mercado, versión del motor, rango de cuota y confianza en los 90 días anteriores.",
    "wins": "Ganadas",
    "losses": "Perdidas",
    "voids": "Reembolsadas",
    "rate": "Tasa observada",
    "limited": "Menos de 30 selecciones evaluadas: muestra limitada. No predice este partido.",
    "historical": "Resultados pasados, no una probabilidad para este partido. Puede haber varias selecciones del mismo encuentro.",
    "none": "No hay resultados comparables utilizables.",
    "frozen": "Primera ficha registrada antes del inicio",
    "frozenNote": "Conserva la cuota y el indicador de la primera consulta, sin reescribirlos cuando cambian las cuotas.",
    "notFrozen": "No hay copia previa al partido. Nunca se reconstruye la fecha.",
    "initialOdds": "Cuota registrada",
    "initialEstimate": "Indicador registrado",
    "recorded": "Registrada el",
    "result": "Resultado confirmado",
    "won": "Ganado",
    "lost": "Perdido",
    "void": "Reembolsado",
    "retry": "Reintentar",
    "error": "No se pudo cargar la ficha. El pronóstico y otros detalles siguen disponibles.",
    "loading": "Preparando ficha…",
    "unknown": "No indicado",
    "model": "Versión del motor",
    "contextTitle": "Forma reciente observada",
    "contextNote": "Estas estadísticas describen partidos observados. El motor actual puede no usarlas; rivales y periodos pueden diferir.",
    "winsGames": "victorias / partidos",
    "history_against_pick": "El equipo elegido tiene una tasa reciente de victorias inferior a la del rival en las muestras disponibles."
  },
  "pt": {
    "title": "Ficha de decisão",
    "intro": "Os dados desta seleção, as suas limitações e o histórico.",
    "evidence": "Dados do motor",
    "cautions": "Pontos de atenção",
    "engine_estimate": "Indicador do motor: {value}% (sem garantia).",
    "source_count": "Casas indicadas pelo motor: {value}.",
    "uncertain_estimate": "O sinal do motor continua incerto.",
    "few_sources": "Poucas casas indicadas para esta seleção.",
    "unknown_sources": "O número de fontes não é comunicado.",
    "unknown_freshness": "A data de recolha das cotas não é comunicada.",
    "old_odds": "As cotas disponíveis têm mais de 24 horas.",
    "missing_history": "Não existe histórico recente verificado disponível.",
    "partial_history": "O histórico recente cobre apenas uma equipa.",
    "old_history": "As estatísticas têm mais de 24 horas.",
    "alwaysRisk": "Uma seleção pode perder mesmo com dados completos.",
    "coverage": "Cobertura dos dados",
    "complete": "Histórico das duas equipas",
    "partial": "Histórico parcial",
    "unavailable": "Dados indisponíveis",
    "games": "Jogos observados: casa {home} · fora {away}",
    "collected": "Cotas recolhidas",
    "source": "Fonte estatística",
    "cohort": "Seleções históricas comparáveis",
    "basis": "Mesma competição, mercado, versão, faixa de cota e confiança nos 90 dias anteriores.",
    "wins": "Ganhas",
    "losses": "Perdidas",
    "voids": "Reembolsadas",
    "rate": "Taxa observada",
    "limited": "Menos de 30 seleções avaliadas: amostra limitada. Não prevê este jogo.",
    "historical": "Resultados passados, não uma probabilidade para este encontro. Pode haver várias seleções do mesmo jogo.",
    "none": "Sem resultados comparáveis utilizáveis.",
    "frozen": "Primeira ficha registada antes do início",
    "frozenNote": "Preserva a cota e o indicador da primeira consulta, sem os alterar quando as cotas mudam.",
    "notFrozen": "Sem cópia anterior ao jogo. A data nunca é reconstruída.",
    "initialOdds": "Cota registada",
    "initialEstimate": "Indicador registado",
    "recorded": "Registada em",
    "result": "Resultado confirmado",
    "won": "Ganho",
    "lost": "Perdido",
    "void": "Reembolsado",
    "retry": "Tentar novamente",
    "error": "Não foi possível carregar a ficha. O palpite e outros detalhes continuam disponíveis.",
    "loading": "A preparar ficha…",
    "unknown": "Não comunicado",
    "model": "Versão do motor",
    "contextTitle": "Forma recente observada",
    "contextNote": "Estas estatísticas descrevem jogos observados. O motor atual pode não as utilizar; adversários e períodos podem variar.",
    "winsGames": "vitórias / jogos",
    "history_against_pick": "A equipa escolhida tem uma taxa recente de vitórias inferior à do adversário nas amostras disponíveis."
  },
  "de": {
    "title": "Entscheidungsbericht",
    "intro": "Daten zu diesem Tipp, ihre Grenzen und ihre Historie.",
    "evidence": "Modelldaten",
    "cautions": "Wichtige Einschränkungen",
    "engine_estimate": "Modellindikator: {value}% (ohne Garantie).",
    "source_count": "Vom Modell gemeldete Buchmacher: {value}.",
    "uncertain_estimate": "Das Modellsignal bleibt unsicher.",
    "few_sources": "Wenige gemeldete Buchmacher für diesen Tipp.",
    "unknown_sources": "Die Quellenanzahl wird nicht angegeben.",
    "unknown_freshness": "Die Erfassungszeit der Quoten wird nicht angegeben.",
    "old_odds": "Die verfügbaren Quoten sind älter als 24 Stunden.",
    "missing_history": "Keine verifizierte jüngere Historie verfügbar.",
    "partial_history": "Die jüngere Historie umfasst nur ein Team.",
    "old_history": "Die Statistiken sind älter als 24 Stunden.",
    "alwaysRisk": "Auch bei vollständigen Daten kann ein Tipp verlieren.",
    "coverage": "Datenabdeckung",
    "complete": "Historie beider Teams",
    "partial": "Teilweise Historie",
    "unavailable": "Daten nicht verfügbar",
    "games": "Beobachtete Spiele: Heim {home} · Gast {away}",
    "collected": "Quoten erfasst",
    "source": "Statistikquelle",
    "cohort": "Vergleichbare historische Tipps",
    "basis": "Gleicher Wettbewerb, Markt, Modellversion, Quoten- und Konfidenzbereich in den vorherigen 90 Tagen.",
    "wins": "Gewonnen",
    "losses": "Verloren",
    "voids": "Erstattet",
    "rate": "Beobachtete Trefferquote",
    "limited": "Weniger als 30 bewertete Tipps: begrenzte Stichprobe. Keine Vorhersage für dieses Spiel.",
    "historical": "Vergangene Ergebnisse, keine Wahrscheinlichkeit für diese Partie. Mehrere Tipps können dasselbe Spiel betreffen.",
    "none": "Keine nutzbaren vergleichbaren Ergebnisse.",
    "frozen": "Erster Bericht vor Spielbeginn",
    "frozenNote": "Quote und Indikator der ersten Abfrage bleiben erhalten; spätere Änderungen überschreiben sie nicht.",
    "notFrozen": "Keine Kopie vor Spielbeginn. Erfassungsdaten werden nie rekonstruiert.",
    "initialOdds": "Erfasste Quote",
    "initialEstimate": "Erfasster Indikator",
    "recorded": "Erfasst am",
    "result": "Bestätigtes Ergebnis",
    "won": "Gewonnen",
    "lost": "Verloren",
    "void": "Erstattet",
    "retry": "Erneut versuchen",
    "error": "Bericht nicht verfügbar. Tipp und andere Details bleiben zugänglich.",
    "loading": "Bericht wird vorbereitet…",
    "unknown": "Nicht angegeben",
    "model": "Modellversion",
    "contextTitle": "Beobachtete jüngste Form",
    "contextNote": "Diese Statistiken beschreiben beobachtete Spiele. Das aktuelle Modell nutzt sie nicht unbedingt; Gegner und Zeiträume können abweichen.",
    "winsGames": "Siege / Spiele",
    "history_against_pick": "Das ausgewählte Team hat in den verfügbaren Stichproben eine niedrigere jüngste Siegquote als sein Gegner."
  },
  "ar": {
    "title": "تقرير القرار",
    "intro": "بيانات هذا الاختيار وحدودها وسجلها.",
    "evidence": "بيانات المحرك",
    "cautions": "نقاط الانتباه",
    "engine_estimate": "مؤشر المحرك: {value}% (دون ضمان).",
    "source_count": "عدد المراهنين المعلن من المحرك: {value}.",
    "uncertain_estimate": "إشارة المحرك لا تزال غير مؤكدة.",
    "few_sources": "عدد المصادر المعلنة محدود.",
    "unknown_sources": "عدد المصادر غير مذكور.",
    "unknown_freshness": "وقت جمع المعاملات غير مذكور.",
    "old_odds": "المعاملات المتاحة أقدم من 24 ساعة.",
    "missing_history": "لا يوجد سجل حديث موثق متاح.",
    "partial_history": "السجل الحديث يغطي فريقاً واحداً فقط.",
    "old_history": "الإحصاءات أقدم من 24 ساعة.",
    "alwaysRisk": "قد يخسر الاختيار حتى مع اكتمال البيانات.",
    "coverage": "تغطية البيانات",
    "complete": "سجل الفريقين",
    "partial": "سجل جزئي",
    "unavailable": "البيانات غير متاحة",
    "games": "المباريات المرصودة: المضيف {home} · الضيف {away}",
    "collected": "جمع المعاملات",
    "source": "مصدر الإحصاءات",
    "cohort": "اختيارات تاريخية مشابهة",
    "basis": "نفس المسابقة والسوق وإصدار المحرك وفئة المعامل والثقة خلال التسعين يوماً السابقة.",
    "wins": "فائزة",
    "losses": "خاسرة",
    "voids": "مستردة",
    "rate": "النسبة المرصودة",
    "limited": "أقل من 30 اختياراً مقيماً: عينة محدودة لا تتنبأ بهذه المباراة.",
    "historical": "نتائج سابقة وليست احتمالاً لهذه المباراة. قد تخص عدة اختيارات مباراة واحدة.",
    "none": "لا توجد نتائج مشابهة قابلة للاستخدام.",
    "frozen": "أول تقرير مسجل قبل البداية",
    "frozenNote": "يحفظ المعامل والمؤشر عند أول عرض ولا يُعدل مع تغير المعاملات.",
    "notFrozen": "لا توجد نسخة قبل المباراة. لا يُختلق تاريخ التسجيل.",
    "initialOdds": "المعامل المسجل",
    "initialEstimate": "المؤشر المسجل",
    "recorded": "تاريخ التسجيل",
    "result": "نتيجة مؤكدة",
    "won": "فائز",
    "lost": "خاسر",
    "void": "مسترد",
    "retry": "إعادة المحاولة",
    "error": "تعذر تحميل التقرير. يبقى التوقع والتفاصيل الأخرى متاحة.",
    "loading": "جارٍ إعداد التقرير…",
    "unknown": "غير مذكور",
    "model": "إصدار المحرك",
    "contextTitle": "المستوى الحديث المرصود",
    "contextNote": "تصف الإحصاءات مباريات مرصودة. قد لا يستخدمها المحرك الحالي وقد يختلف الخصوم والفترات.",
    "winsGames": "انتصارات / مباريات",
    "history_against_pick": "نسبة الانتصارات الحديثة للفريق المختار أقل من خصمه في العينات المتاحة."
  }
};

function DecisionReport({
  matchId,
  owner,
  match
}) {
  const i18n = usePageLanguage();
  const w = DECISION_COPY[i18n.language] || DECISION_COPY.fr;
  const [state, setState] = useState({
    key: null,
    data: null,
    error: false,
    loading: true
  });
  const [retry, setRetry] = useState(0);
  const key = `${owner}:${matchId}`;
  const stateRef = useRef(null);
  stateRef.current = key;
  useEffect(() => {
    const controller = new AbortController();
    setState({
      key,
      data: null,
      error: false,
      loading: true
    });
    api.get(`/matches/${encodeURIComponent(matchId)}/decision`, {
      signal: controller.signal,
      timeout: 23000
    }).then(({
      data
    }) => {
      if (!controller.signal.aborted && stateRef.current === key) {
        if (data?.version !== 1 || data.status !== 'ready') throw new Error('Unavailable report');
        setState({
          key,
          data,
          error: false,
          loading: false
        });
      }
    }).catch(() => {
      if (!controller.signal.aborted && stateRef.current === key) setState({
        key,
        data: null,
        error: true,
        loading: false
      });
    });
    return () => controller.abort();
  }, [key, matchId, retry]);
  const data = state.key === key ? state.data : null;
  const failed = state.key === key && state.error;
  const text = (code, values = {}) => (w[code] || w.unknown).replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? '—'));
  const number = value => value !== null && value !== undefined && Number.isFinite(Number(value)) ? i18n.formatNumber(Number(value), {
    maximumFractionDigits: 2
  }) : '—';
  const c = data?.comparable || {};
  return <section className="wp-decision mb-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" data-testid="decision-report" dir={i18n.direction}>
  <h2 className="mt-2 text-2xl font-bold text-slate-900">{w.title}</h2><p className="mt-2 text-sm leading-6 text-slate-500">{w.intro}</p>
  {!data ? failed ? <div role="alert" className="mt-4 text-sm leading-6 text-slate-600"><p>{w.error}</p><button type="button" onClick={() => setRetry(n => n + 1)} className="mt-2 min-h-11 rounded-xl border px-4 font-bold text-orange-700">{w.retry}</button></div> : <p role="status" className="mt-4 text-sm text-slate-500">{w.loading}</p> : <>
   <div className="mt-5"><h3 className="text-base font-bold text-slate-900">{w.evidence}</h3><ul className="mt-2 space-y-2 text-sm leading-6 text-slate-600">{(data.support || []).map((fact, i) => <li key={i} className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-600" /><span>{text(fact.code, {
                value: number(fact.value)
              })}</span></li>)}</ul></div>
   <div className="mt-4 rounded-xl bg-amber-50 p-3"><h3 className="text-sm font-bold text-amber-900">{w.cautions}</h3><ul className="mt-2 space-y-2 text-sm leading-6 text-amber-900">{(data.cautions || []).map((fact, i) => <li key={i}>• {text(fact.code)}</li>)}<li>• {w.alwaysRisk}</li></ul></div>
   {data.context && (data.coverage?.home_games > 0 || data.coverage?.away_games > 0) && <details className="mt-4 border-t border-slate-200 pt-3" data-testid="decision-context"><summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-slate-800">{w.contextTitle}</summary><div className="mt-3 grid grid-cols-2 gap-3">{['home', 'away'].map(side => <div key={side} className="min-w-0 rounded-xl bg-slate-50 p-3"><p className="break-words text-xs font-bold">{match?.[`${side}_team`]}</p><strong className="mt-2 block font-mono text-lg">{number(data.context[side]?.wins)} / {number(data.context[side]?.played)}</strong><p className="text-xs text-slate-500">{w.winsGames}</p></div>)}</div><p className="mt-3 text-xs leading-6 text-slate-500">{w.contextNote}</p></details>}
   <details className="mt-3 border-t border-slate-200 pt-3" data-testid="decision-cohort"><summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-slate-800">{w.cohort} <span className="text-slate-500">({number(c.evaluated ?? 0)})</span></summary><p className="mt-2 text-xs leading-6 text-slate-500">{w.basis}</p><div className="mt-3 grid grid-cols-3 gap-2">{[[w.wins, c.won], [w.losses, c.lost], [w.voids, c.void]].map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-3"><strong className="font-mono text-lg">{number(value ?? 0)}</strong><p className="mt-1 text-xs text-slate-500">{label}</p></div>)}</div><p className="mt-3 text-sm font-bold">{w.rate} : {c.win_rate == null ? '—' : `${number(c.win_rate)} %`}</p><p className="mt-2 text-xs leading-6 text-slate-500">{c.evaluated ? c.evaluated < 30 ? w.limited : w.historical : w.none}</p><p className="mt-2 text-xs leading-6 text-slate-500">{w.model} : {c.model_version || w.unknown}</p></details>
   {data.result && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm font-bold">{w.result} : {w[data.result.result] || w.unknown} {data.result.final_score && <bdi>· {data.result.final_score}</bdi>}</p>}
  </>}
 </section>;
}




export function PrimarySelectionNotice({prediction,language='fr'}) {
  const frozen=Boolean(prediction?.selection_context?.official_choice_frozen || prediction?.official_frozen_at);
  const fallback=prediction?.primary_selection?.fallback_used;
  if(!frozen&&!fallback)return null;
  const words={
    fr:["Choix officiel conservé","Ce pronostic a été enregistré avant le match. Les alternatives sont des analyses actualisées ; elles ne remplacent pas le choix officiel déjà publié et suivi dans les résultats.","Préférences non réunies","Aucun choix ne remplit toutes les préférences de probabilité et de cote. Ce pari reste le meilleur candidat disponible selon le classement ; sa réussite n’est pas garantie."],
    en:["Official selection preserved","This prediction was recorded before kickoff. Alternatives are updated analyses; they do not replace the published official selection tracked in results.","Preferences not fully met","No selection meets every probability and odds preference. This is the best available ranked candidate; success is not guaranteed."],
    es:["Selección oficial conservada","Este pronóstico se registró antes del partido. Las alternativas son análisis actualizados y no sustituyen la selección oficial publicada que se registra en los resultados.","Preferencias no satisfechas","Ninguna selección cumple todas las preferencias de probabilidad y cuota. Esta es la mejor opción disponible según la clasificación; no hay garantía de acierto."],
    pt:["Seleção oficial preservada","Este prognóstico foi registado antes do jogo. As alternativas são análises atualizadas e não substituem a seleção oficial publicada e acompanhada nos resultados.","Preferências não satisfeitas","Nenhuma seleção cumpre todas as preferências de probabilidade e odd. Esta é a melhor opção disponível na classificação; não há garantia de acerto."],
    de:["Offizielle Auswahl beibehalten","Dieser Tipp wurde vor Spielbeginn gespeichert. Alternativen sind aktualisierte Analysen; sie ersetzen nicht den veröffentlichten offiziellen Tipp im Ergebnisverlauf.","Präferenzen nicht vollständig erfüllt","Keine Auswahl erfüllt alle Wahrscheinlichkeits- und Quotenpräferenzen. Dies ist der bestplatzierte verfügbare Tipp; ein Erfolg ist nicht garantiert."],
    ar:["تم حفظ الاختيار الرسمي","سُجل هذا التوقع قبل بداية المباراة. البدائل تحليلات محدثة ولا تستبدل الاختيار الرسمي المنشور والمتابع في سجل النتائج.","لم تتحقق جميع التفضيلات","لا يحقق أي اختيار جميع تفضيلات الاحتمال والسعر. هذا هو أفضل اختيار متاح حسب الترتيب، ولا توجد نتيجة مضمونة."]
  }[language]||["Official selection preserved","The published selection is preserved for a transparent record.","Preferences not fully met","This is the best available ranked candidate, without a guarantee of success."];
  const publishedAt=prediction?.official_frozen_at || prediction?.selection_context?.frozen_at;
  const publishedDate=publishedAt ? new Date(publishedAt) : null;
  const locale={fr:'fr-FR',en:'en-GB',es:'es-ES',pt:'pt-PT',de:'de-DE',ar:'ar'}[language] || 'fr-FR';
  const timestamp=publishedDate && Number.isFinite(publishedDate.getTime()) ? new Intl.DateTimeFormat(locale,{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(publishedDate) : null;
  const index=frozen?0:2;
  return <div role="note" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900" data-testid="primary-selection-notice"><p className="font-bold">{words[index]}</p>{frozen && timestamp && <time className="mt-1 block text-xs" dateTime={publishedAt}>{timestamp}</time>}<p className="mt-1">{words[index+1]}</p></div>;
}

function ReceivedMarkets({match,language}) {
  const [query,setQuery]=useState("");
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return ()=>clearInterval(timer)},[]);
  const rows=useMemo(()=>lineBoard(match,now),[match,now]);
  if(!rows.length) return null;
  const labels=({
    fr:["Tous les marchés reçus","Rechercher une équipe, un marché ou une ligne","Meilleure cote récente par ligne (6 h maximum). Pour les demi-points, la médiane hors marge exige deux opérateurs complets. Ces chiffres reflètent le marché. Les simulations sur 6 à 10 matchs par équipe restent expérimentales.","Marché","Cote à vérifier","Plus de","Moins de","Aucun résultat"],
    en:["All received markets","Search team, market or line","Best recent odds per line (up to 6h). Half-line margin-free median requires two complete books. These are market prices. Simulations using 6–10 games per team remain experimental.","Market","Check odds","Over","Under","No results"],
    es:["Mercados recibidos","Buscar equipo, mercado o línea","Mejor cuota reciente (6 h). La mediana sin margen requiere dos casas completas en líneas de medio punto. Las simulaciones de 6 a 10 partidos por equipo son experimentales.","Mercado","Verificar cuota","Más de","Menos de","Sin resultados"],
    pt:["Mercados recebidos","Pesquisar equipa, mercado ou linha","Melhor odd recente (6 h). A mediana sem margem exige duas casas completas nas linhas de meio ponto. Simulações de 6 a 10 jogos por equipa são experimentais.","Mercado","Verificar odd","Mais de","Menos de","Sem resultados"],
    de:["Alle erhaltenen Märkte","Team, Markt oder Linie suchen","Beste aktuelle Quote (6 Std.). Median ohne Marge nur bei halben Linien mit zwei vollständigen Anbietern. Simulationen mit 6 bis 10 Spielen pro Team sind experimentell.","Markt","Quote prüfen","Über","Unter","Keine Treffer"]
  })[language] || null;
  const [heading,placeholder,note,market,check,over,under,empty]=labels || ["Markets","Search","Experimental estimates. Market median based on two or more bookmakers.","Market","Check odds","Over","Under","No results"];
  const title=r=>[r.team,r.name==="Over"?over:r.name==="Under"?under:r.name,r.line,r.period].filter(v=>v!=null && v!=="").join(" ");
  const filtered=rows.filter(r=>(title(r)+" "+r.key.replaceAll("_"," ")+" "+r.best.source).toLowerCase().includes(query.trim().toLowerCase().replaceAll("_"," ").replace(/(\d),(\d)/g,"$1.$2")));
  return <details className="mt-4 rounded-2xl border border-orange-200 bg-white p-4 text-slate-900">
    <summary className="cursor-pointer font-bold">{heading} · {new Set(rows.map(r=>r.key)).size}</summary>
    <p className="my-3 text-xs text-slate-600">{note}</p>
    <input className="w-full rounded-full border px-4 py-2 text-sm" type="search" aria-label={placeholder} placeholder={placeholder} value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="mt-3 max-h-96 overflow-auto divide-y">{!filtered.length && empty}
      {filtered.map((r,i)=><div key={i} className="flex items-center justify-between gap-3 py-3 text-sm">
        <div className="min-w-0 break-words"><div className="text-xs text-slate-500">{r.key.replaceAll("_"," ")}</div>
          <strong>{title(r)}</strong>
          {r.consensus!=null && <div>{market} · {(100*r.consensus).toFixed(1)} % ({r.books})</div>}</div>
        <div className="text-right text-xs"><b className="text-base">{r.best.price.toFixed(2)}</b> · {r.best.source}
          {!r.best.fresh && <div className="text-amber-800">{check}</div>}
          {Number.isFinite(r.best.at) && <div>{new Date(r.best.at).toLocaleString()}</div>}</div>
      </div>)}
    </div>
  </details>
}

function ModelPrices({match,language}) {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return ()=>clearInterval(timer)},[]);
  const rows=useMemo(()=>leadForecasts(match,now),[match,now]);
  if(!rows.length) return null;
  const [title,warning,more,market,games,refund]=({
    fr:["Estimations WNPulse avec cote","Modèle expérimental. Les scénarios d’un même match peuvent être liés. Vérifie la cote avant de jouer.","Autres lignes","Marché","matchs minimum par équipe","Remboursement"],
    en:["WNPulse estimates with odds","Experimental model. Outcomes can be correlated. Check the latest price.","Other lines","Market","minimum games per team","Refund"],
    es:["Estimaciones WNPulse con cuota","Modelo experimental. Los resultados pueden estar relacionados. Verifica la cuota.","Otras líneas","Mercado","partidos mínimos por equipo","Reembolso"],
    pt:["Estimativas WNPulse com odds","Modelo experimental. Os resultados podem estar relacionados. Verifica a odd.","Outras linhas","Mercado","jogos mínimos por equipa","Reembolso"],
    de:["WNPulse mit Quoten","Experimentelles Modell. Ergebnisse können zusammenhängen. Quote prüfen.","Mehr Linien","Markt","Spiele mindestens pro Team","Rückzahlung"],
    ar:["تقديرات WNPulse مع الأسعار","نموذج تجريبي وقد ترتبط النتائج ببعضها. تحقق من السعر.","خيارات أخرى","السوق","مباريات على الأقل لكل فريق","استرداد"]
  })[language] || ["WNPulse","Experimental model","More","Market","games per team","Refund"];
  const families=new Set(),top=[],others=[];
  for(const entry of rows){
    const k=entry.forecast.market;
    if(top.length<3 && !families.has(k)){top.push(entry);families.add(k)}
    else others.push(entry);
  }
  const render=({forecast:r,prob,offer:o},i)=><div key={i} className="flex items-start justify-between gap-3 border-t border-orange-100 py-3 text-sm">
    <div className="min-w-0 break-words"><b>{r.pick}</b>
      <div className="text-xs text-slate-600">{o.best.source} · {new Date(o.best.at).toLocaleString()}</div>
      {r.evidence_team_games>0 && <div className="text-xs text-slate-500">{r.evidence_team_games} {games}</div>}
      {r.push_probability>0 && <div className="text-xs">{refund} · {r.push_probability}%</div>}
    </div>
    <div className="shrink-0 text-right"><strong className="text-base text-orange-800">{prob.toFixed(1)} %</strong> · × {o.best.price.toFixed(2)}
      {o.consensus!=null && <p className="text-xs text-slate-600">{market} · {(100*o.consensus).toFixed(1)} %</p>}</div>
  </div>;
  return <section className="mb-4 border-b border-orange-200 pb-2 text-slate-900">
    <h2 className="font-bold">{title}</h2><p className="mb-2 text-xs text-slate-600">{warning}</p>
    {top.map(render)}
    {!!others.length && <details><summary className="cursor-pointer text-sm font-bold">{more} ({others.length})</summary><div className="max-h-80 overflow-auto">{others.map(render)}</div></details>}
  </section>;
}


const comparisonText = {
  fr:["Comparaison des cotes","Estimations expérimentales · paris individuels","Aucune offre ne remplit les critères.","Modèle","Marché hors marge","Cote","offres comparées","Voir les autres offres"],
  en:["Odds comparison","Experimental estimates · single bets","No offer meets the criteria.","Model","Market without margin","Odds","offers compared","More offers"],
  es:["Comparación de cuotas","Estimaciones experimentales · apuestas individuales","Ninguna oferta cumple los criterios.","Modelo","Mercado sin margen","Cuota","ofertas comparadas","Más ofertas"],
  pt:["Comparação de odds","Estimativas experimentais · apostas simples","Nenhuma oferta cumpre os critérios.","Modelo","Mercado sem margem","Odd","ofertas comparadas","Mais ofertas"],
  de:["Quotenvergleich","Experimentelle Schätzungen · Einzelwetten","Kein Angebot erfüllt die Kriterien.","Modell","Markt ohne Marge","Quote","verglichene Angebote","Weitere Angebote"],
  ar:["مقارنة الأسعار","تقديرات تجريبية · رهانات فردية","لا يوجد عرض يستوفي المعايير.","النموذج","السوق دون هامش","السعر","عروض تمت مقارنتها","المزيد"]
};

function LineComparison({report,i18n}) {
  const w=comparisonText[i18n.language] || comparisonText.en;
  const rows=report.ranked.filter(r=>Date.parse(r.quote_updated_at)<=Date.now() && Date.now()-Date.parse(r.quote_updated_at)<=5400000);
  const number=v=>v.toLocaleString(i18n.language,{maximumFractionDigits:2});
  const line=(r,i)=><div key={i} className="border-t border-slate-200 py-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <strong className="break-words text-sm text-slate-900">{i18n.bet(r.pick)}</strong>
      <span className="text-xs text-slate-500">{r.best_bookmaker} · {i18n.formatPattern(r.quote_updated_at,"DD/MM HH:mm")}</span>
    </div>
    <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
      {[[w[3],number(r.estimated_win_probability)+" %"],[w[4],number(r.market_probability)+" %"],[w[5],number(r.pick_odds)]].map(([label,value])=>
        <div key={label}><dt className="text-xs text-slate-600">{label}</dt><dd className="font-bold tabular-nums text-slate-900">{value}</dd></div>)}
    </dl>
  </div>;
  return <section className="mb-5 border-y border-slate-200 bg-white px-4 py-3" data-testid="line-comparison">
    <h2 className="font-bold text-slate-900">{w[0]}</h2>
    <p className="mb-3 text-xs leading-5 text-slate-600">{w[1]} · {report.examined} {w[6]}</p>
    {!rows.length && <p className="text-sm text-slate-700">{w[2]}</p>}
    {rows.slice(0,3).map(line)}
    {rows.length>3 && <details><summary className="cursor-pointer py-2 text-sm font-bold text-orange-700">{w[7]} ({rows.length-3})</summary>{rows.slice(3).map(line)}</details>}
  </section>;
}

import { feedback } from "@/lib/feedback";
import { fanCopy } from "@/lib/fanCopy.mjs";
import { marketWinProbability } from "@/components/MatchCard";
import { probabilityWords, estimateMessage, winPercent } from "@/lib/comboProbability.mjs";
import TicketShare from "@/components/TicketShare";
import { loadComboData } from "@/lib/comboRequest";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, CalendarDays, Check, ChevronDown, Clock, Copy, Info, Loader2, Lock, Plus, RefreshCw, Save, Search, SlidersHorizontal, Sparkles, Trash2, Trophy, X } from "lucide-react";
import AppLayout, { usePageLanguage, ExperienceToolNav } from "@/components/AppLayout";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
const FRESH_MS = 5 * 60 * 1000;
const SPORT_TABS = [{
  key: "all",
  label: "Tous les sports"
}, {
  key: "soccer",
  label: "Football"
}, {
  key: "basketball",
  label: "Basketball"
}, {
  key: "tennis",
  label: "Tennis"
}, {
  key: "americanfootball",
  label: "Foot US"
}, {
  key: "icehockey",
  label: "Hockey"
}, {
  key: "volleyball",
  label: "Volleyball"
}, {
  key: "other",
  label: "Autres"
}];
const GROUPS = {
  all: "Tous les marchés",
  winner: "Vainqueur",
  totals: "Buts / points",
  handicap: "Handicap",
  other: "Autres marchés"
};
function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function string(value, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}
function numeric(value) {
  if (!["number", "string"].includes(typeof value) || typeof value === "string" && !/^\s*-?\d+(?:[.,]\d+)?\s*$/.test(value)) return null;
  const result = Number(typeof value === "string" ? value.replace(",", ".") : value);
  return Number.isFinite(result) ? result : null;
}
function percent(value) {
  const n = numeric(value);
  return n !== null && n >= 0 && n <= 100 ? n : null;
}
function price(value) {
  const n = numeric(value);
  return n !== null && n > 1 ? n : null;
}
function format(i18n, value, digits = 2) {
  return value === null || value === undefined ? "—" : new Intl.NumberFormat(i18n.locale, {
    maximumFractionDigits: digits
  }).format(value);
}
function normalize(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
function dateValue(value) {
  if (typeof value !== "string" || !value.includes("T")) return null;
  const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(value) ? `${value}Z` : value;
  const n = Date.parse(iso);
  return Number.isFinite(n) ? n : null;
}
function dateLabel(i18n, value) {
  const n = dateValue(value);
  return n === null ? "Horaire non communiqué" : new Intl.DateTimeFormat(i18n.locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(n));
}
function paidAccount(user, now = Date.now()) {
  if (!record(user)) return false;
  if (user.is_admin === true) return true;
  const tier = string(user.subscription, string(user.subscription_tier)).toLowerCase();
  if (!tier || ["free", "none", "expired", "inactive", "null", "undefined"].includes(tier)) return false;
  if (user.subscription_expires_at) {
    const expiration = dateValue(user.subscription_expires_at);
    if (expiration === null || expiration <= now) return false;
  }
  return true;
}
function sportKey(match) {
  const value = normalize(`${match.sport_key || ""} ${match.sport_title || ""}`);
  if (/american.?football|nfl|ncaaf|football americain/.test(value)) return "americanfootball";
  if (/soccer|football/.test(value)) return "soccer";
  if (/basket|nba|wnba/.test(value)) return "basketball";
  if (/tennis|\batp\b|\bwta\b/.test(value)) return "tennis";
  if (/hockey|\bnhl\b/.test(value)) return "icehockey";
  if (/volley/i.test(value)) return "volleyball";
  return "other";
}
function countryName(match) {
  const supplied = string(match.country_name, string(match.country));
  if (supplied) return supplied;
  const title = string(match.league_name, string(match.league, string(match.sport_title)));
  if (/uefa|fifa|world cup|champions league|europa league/i.test(title)) return "International";
  const aliases = {
    Spain: "Espagne",
    Germany: "Allemagne",
    France: "France",
    Italy: "Italie",
    England: "Angleterre",
    Poland: "Pologne",
    Finland: "Finlande",
    Japan: "Japon",
    China: "Chine",
    Portugal: "Portugal",
    Netherlands: "Pays-Bas",
    Brazil: "Brésil",
    Argentina: "Argentine"
  };
  return Object.entries(aliases).find(([source]) => new RegExp(`\\b${source}\\b`, "i").test(title))?.[1] || "";
}
function pickKey(matchId, pick) {
  return JSON.stringify([String(matchId), string(pick.market), string(pick.pick), numeric(pick.pick_point), string(pick.team)]);
}
function marketGroup(pick) {
  const value = normalize(`${pick.market} ${pick.market_label}`);
  if (/handicap|spread/.test(value)) return "handicap";
  if (/total|over|under|btts|equipes marquent/.test(value)) return "totals";
  if (/h2h|1x2|vainqueur|double.?chance|draw_no_bet|nul rembourse/.test(value)) return "winner";
  return "other";
}
function explainMarket(i18n, pick) {
  const market = normalize(`${pick.market} ${pick.market_label}`),
    choice = normalize(pick.pick);
  if (/double.?chance/.test(market)) return i18n.t("Deux issues sont couvertes : celles indiquées dans la sélection, sur la période du marché.");
  if (/draw_no_bet|nul rembourse/.test(market)) return "Le choix porte sur une victoire ; le nul relève de la règle de remboursement propre à ce marché.";
  if (/btts|equipes marquent/.test(market)) return i18n.t("Le marché porte sur le fait que les deux équipes marquent, ou non, pendant la période indiquée.");
  if (/handicap|spreads/.test(market)) return i18n.t("Le résultat est évalué après application du handicap affiché. La ligne et la période du marché déterminent son règlement.");
  if (/total/.test(market) || /moins de|plus de|over|under/.test(choice)) {
    const values = pick.pick.match(/\d+(?:[.,]\d+)?/g),
      threshold = pick.pick_point ?? (values?.length ? numeric(values[values.length - 1]) : null);
    if (threshold !== null && threshold % 1 === 0.5) {
      if (/moins de|under/.test(choice)) return i18n.t("Le total doit rester inf\xE9rieur \xE0 {{v0}} sur la p\xE9riode couverte.", {
        v0: format(i18n, threshold)
      });
      if (/plus de|over/.test(choice)) return i18n.t("Le total doit d\xE9passer {{v0}} sur la p\xE9riode couverte.", {
        v0: format(i18n, threshold)
      });
    }
    return i18n.t("Le pari porte sur le total indiqué. Vérifie les règles de la ligne et de la période choisies.");
  }
  if (/vainqueur|victoire|h2h|1x2/.test(market)) return /^(nul|draw|match nul)$/.test(choice) ? i18n.t("La sélection prévoit un match nul sur la période couverte.") : i18n.bet(pick.pick);

  return i18n.t("Lis cette sélection avec son marché et sa période. La fiche du match présente les informations disponibles.");
}
function normalizeCatalogue(payload) {
  if (!record(payload) || !Array.isArray(payload.matches)) throw new Error("INVALID_CATALOGUE");
  const seen = new Set();
  let skipped = 0;
  const matches = payload.matches.flatMap(raw => {
    const id = record(raw) && ["number", "string"].includes(typeof (raw.match_id ?? raw.id)) ? String(raw.match_id ?? raw.id) : "";
    if (!id || !record(raw) || !Array.isArray(raw.picks) || seen.has(id)) {
      skipped += 1;
      return [];
    }
    seen.add(id);
    const pickIds = new Set();
    const picks = raw.picks.flatMap((value, index) => {
      if (!record(value)) return [];
      const locked = value.locked === true;
      const pick = {
        market: string(value.market),
        market_label: string(value.market_label, locked ? "Marché réservé" : "Marché non communiqué"),
        pick: locked ? "" : string(value.pick),
        team: locked ? "" : string(value.team),
        analysis_only: !locked && value.analysis_only === true,
        pick_odds: locked || value.analysis_only ? null : price(value.pick_odds),
        confidence: locked ? null : percent(value.confidence),
        estimated_win_probability: locked ? null : percent(value.estimated_win_probability),
        label: locked ? "" : string(value.label),
        synthetic: value.synthetic === true,
        pick_point: numeric(value.pick_point),
        locked
      };
      pick._key = locked ? `${id}:locked:${index}` : pickKey(id, pick);
      if (pickIds.has(pick._key)) return [];
      pickIds.add(pick._key);
      return [pick];
    });
    return [{
      match_id: id,
      home_team: string(raw.home_team),
      away_team: string(raw.away_team),
      sport_key: string(raw.sport_key),
      sport_title: string(raw.sport_title),
      sport: sportKey(raw),
      competition: string(raw.league_name, string(raw.league, string(raw.sport_title, "Compétition non communiquée"))),
      country: countryName(raw),
      commence_time: dateValue(raw.commence_time) === null ? null : raw.commence_time,
      completed: raw.completed === true || raw.is_finished === true,
      picks
    }];
  });
  if (payload.matches.length && !matches.length) throw new Error("INVALID_CATALOGUE");
  return {
    matches,
    skipped
  };
}
function withDetailMarkets(match, data, probability = marketWinProbability) {
  const p = data?.prediction;
  if (!p || p.locked || p.free_daily_pick || p.is_finished || p.is_live || p.analysis_snapshot?.archived ||
      String(p.match_id ?? data.id ?? data.match_id) !== match.match_id) return match;
  const rows = [p.multi_market?.analysis, p.multi_market?.choices, p.recommendations, p.markets]
    .flatMap(list => Array.isArray(list) ? list : [])
    .filter(row => row?.pick && row.market && !row.synthetic && !row.locked && !row.is_combo && row.quote_status !== "stale")
    .map(row => {
      const analysis = row.analysis_only || row.selection_available === false || price(row.pick_odds) === null;
      return {...row, estimated_win_probability: probability(row), analysis_only: analysis,
        pick_odds: analysis ? null : row.pick_odds};
    }).filter(row => row.estimated_win_probability !== null || !row.analysis_only);
  const picks = normalizeCatalogue({matches:[{...match,picks:[...rows, ...match.picks]}]}).matches[0].picks;
  picks.sort((a,b)=>(b.estimated_win_probability ?? -1)-(a.estimated_win_probability ?? -1));
  return {...match, picks, detailReady:true};
}
function upcoming(match, now) {
  const start = dateValue(match.commence_time);
  return !match.completed && start !== null && start > now;
}
function selectable(match, pick, now) {
  return Boolean(upcoming(match, now) && match.home_team && match.away_team && !pick.locked && pick.pick && (pick.pick_odds !== null || (pick.analysis_only && pick.estimated_win_probability !== null)));
}
const CONFIDENCE_FILTERS = [
  { key: "all", label: "Toutes les rencontres", min: 0, max: 101 },
  { key: "70+", label: "Toutes à 70 % et plus", min: 70, max: 101 },
  { key: "90+", label: "90 % et plus", min: 90, max: 101 },
  { key: "80–89", label: "80 à moins de 90 %", min: 80, max: 90 },
  { key: "70–79", label: "70 à moins de 80 %", min: 70, max: 80 },
];

function toSelection(match, pick) {
  return {
    _key: pick._key,
    team: pick.team,
    analysis_only: pick.analysis_only,
    match_id: match.match_id,
    home_team: match.home_team,
    away_team: match.away_team,
    sport_title: match.sport_title,
    sport: match.sport,
    competition: match.competition,
    country: match.country,
    commence_time: match.commence_time,
    pick: pick.pick,
    pick_odds: pick.pick_odds,
    confidence: pick.confidence,
    estimated_win_probability: pick.estimated_win_probability,
    market: pick.market,
    market_label: pick.market_label,
    pick_point: pick.pick_point,
    synthetic: pick.synthetic,
    _available: true,
    _issue: "",
    _previous_odds: null
  };
}
function reconcileSelections(previous, matches, now) {
  const byId = new Map(matches.map(match => [match.match_id, match]));
  return previous.map(old => {
    const match = byId.get(old.match_id),
      pick = match?.picks.find(p => p._key === old._key);
    if (!match || !pick || !selectable(match, pick, now)) return {
      ...old,
      _available: false,
      _issue: match && !upcoming(match, now) ? "Rencontre commencée ou horaire à vérifier" : "Sélection à vérifier : elle n’est plus proposée avec une cote disponible"
    };
    return {
      ...toSelection(match, pick),
      _previous_odds: old.pick_odds !== pick.pick_odds ? old.pick_odds : null
    };
  });
}
function applyPick(previous, match, pick, now) {
  if (!selectable(match, pick, now)) return previous;
  if (previous.some(p => p._key === pick._key)) return previous.filter(p => p._key !== pick._key);
  return [...previous.filter(p => p.match_id !== match.match_id), toSelection(match, pick)];
}
function ticketMetrics(picks) {
  if (!picks.length) return {
    totalOdds: null,
    confidence: null,
    sports: 0
  };
  const product = picks.every(p => price(p.pick_odds) !== null) ? picks.reduce((total, p) => total * p.pick_odds, 1) : null;
  return {
    totalOdds: product !== null && Number.isFinite(product) ? product : null,
    confidence: picks.every(p => percent(p.confidence) !== null) ? picks.reduce((total, p) => total + p.confidence, 0) / picks.length : null,
    independenceEstimate: picks.every(p => percent(p.estimated_win_probability) !== null) ? 100 * picks.reduce((total, p) => total * p.estimated_win_probability / 100, 1) : null,
    sports: new Set(picks.map(p => p.sport).filter(Boolean)).size
  };
}
function ticketUsable(picks, loadedAt, now) {
  return Boolean(picks.length && loadedAt !== null && now >= loadedAt && now - loadedAt < FRESH_MS && picks.every(p => p._available && p.pick && (price(p.pick_odds) !== null || (p.analysis_only && percent(p.estimated_win_probability) !== null)) && dateValue(p.commence_time) !== null && dateValue(p.commence_time) > now));
}
function savePayload(name, picks) {
  return {
    name: name.trim().slice(0, 100),
    legs: picks.map(p => ({
      match_id: p.match_id,
      home_team: p.home_team,
      away_team: p.away_team,
      sport_title: p.sport_title,
      commence_time: p.commence_time,
      pick: p.pick,
      pick_odds: p.pick_odds,
      confidence: p.confidence,
      estimated_win_probability: p.estimated_win_probability,
      market: p.market,
      market_label: p.market_label,
      synthetic: p.synthetic,
      ...(p.pick_point !== null ? {
        pick_point: p.pick_point
      } : {})
    }))
  };
}
function ticketMessage(i18n, name, picks) {
  if (picks.some(p => p.analysis_only)) return estimateMessage(picks, name.trim() || i18n.t("Mon ticket WNPulse"), i18n);
  const metrics = ticketMetrics(picks);
  return [`🎯 ${name.trim() || i18n.t("Mon ticket WNPulse")}`, i18n.t("Horaires : {{v0}}", {
    v0: Intl.DateTimeFormat().resolvedOptions().timeZone || i18n.t("heure locale du navigateur")
  }), ...picks.map((p, index) => i18n.t("{{v0}}. {{v1}} vs {{v2}}\n{{v3}}{{v4}}\n{{v5}}\n{{v6}} : {{v7}}\nCote : {{v8}}{{v9}}", {
    v0: index + 1,
    v1: p.home_team,
    v2: p.away_team,
    v3: p.competition || p.sport_title,
    v4: p.country ? ` · ${p.country}` : "",
    v5: dateLabel(i18n, p.commence_time),
    v6: i18n.bet(p.market_label),
    v7: i18n.bet(p.pick),
    v8: format(i18n, p.pick_odds),
    v9: p.synthetic ? i18n.t(" · Marché estimé, cote à confirmer") : ""
  })), i18n.t("Cote cumul\xE9e : {{v0}}", {
    v0: format(i18n, metrics.totalOdds)
  }), metrics.confidence !== null ? fanCopy(i18n.language).average + " · " + format(i18n, metrics.confidence, 1) + " %"

  : i18n.t("Confiance moyenne non disponible"), i18n.t("Sélections et cotes à vérifier avant les rencontres."), "https://wnpulse.com"].join("\n\n");
}
function normalizeSaved(payload) {
  if (!record(payload) || !Array.isArray(payload.combos)) throw new Error("INVALID_SAVED");
  const ids = new Set();
  return payload.combos.flatMap(raw => {
    if (!record(raw) || !["number", "string"].includes(typeof raw.id) || ids.has(String(raw.id))) return [];
    ids.add(String(raw.id));
    return [{
      id: String(raw.id),
      name: string(raw.name, "Ticket enregistré"),
      total_odds: price(raw.total_odds),
      num_legs: Number.isInteger(raw.num_legs) && raw.num_legs >= 0 ? raw.num_legs : Array.isArray(raw.legs) ? raw.legs.length : null,
      created_at: raw.created_at,
      legs: Array.isArray(raw.legs) ? raw.legs.filter(record) : []
    }];
  });
}
function statsValues(i18n, payload, sport) {
  if (!record(payload)) throw new Error("INVALID_STATS");
  const fields = [["home_win", i18n.t("Domicile"), payload.probs], ["draw", i18n.t("Nul"), payload.probs], ["away_win", i18n.t("Extérieur"), payload.probs]];
  if (sport === "soccer") fields.push(["btts_yes_pct", i18n.t("Les deux équipes marquent"), payload.expectations], ["over_2_5_pct", i18n.t("Plus de 2,5 buts"), payload.expectations], ["over_1_5_pct", i18n.t("Plus de 1,5 but"), payload.expectations], ["clean_sheet_home_pct", i18n.t("Domicile : aucun but encaissé"), payload.expectations], ["clean_sheet_away_pct", i18n.t("Extérieur : aucun but encaissé"), payload.expectations]);
  // This server uses zero for missing market estimates. Do not present its
  // placeholders as measured probabilities.
  return fields.flatMap(([key, label, values]) => {
    const n = percent(values?.[key]);
    return n !== null && n > 0 ? [{
      label,
      value: n
    }] : [];
  });
}
function requestError(i18n, error, fallback) {
  if (error?.response?.status === 401) return i18n.t("Ta session a expiré. Reconnecte-toi.");
  if (error?.response?.status === 403) return i18n.t("Cette fonction est réservée aux abonnés. Vérifie ton accès.");
  if (error?.response?.status === 429) return i18n.t("Les actualisations sont temporairement limitées. Réessaie dans quelques instants.");
  if (["ECONNABORTED", "ETIMEDOUT"].includes(error?.code)) return i18n.t("Le serveur met trop de temps à répondre. Réessaie.");
  return fallback;
}
const BUILDER_CSS = `.cb-page { --cb-ink:#162338; --cb-muted:#526176; --cb-line:#e1e7ef; width:100%; max-width:1320px; margin:0 auto; padding:28px 24px 48px; color:var(--cb-ink); font-size:16px; line-height:1.6; }
.cb-page *, .cb-page *::before, .cb-page *::after { box-sizing:border-box; }
.cb-page :is(h1,h2,h3,p,dl,dd) { margin:0; }
.cb-page :is(h1,h2,h3,p,span,strong,b,dt,dd,label) { overflow-wrap:anywhere; }
.cb-page :is(button,input,select,textarea) { font:inherit; }
.cb-page svg { width:20px; height:20px; flex-shrink:0; }
.cb-page button { cursor:pointer; }
.cb-page a { text-decoration:none; }
.cb-page [hidden] { display:none !important; }
.cb-page :is(button,a,input,select,summary,textarea):focus-visible { outline:3px solid #ea580c; outline-offset:3px; }
.cb-page .cb-hero { display:grid; grid-template-columns:minmax(0,1fr) 290px; gap:36px; padding:38px; border-radius:28px; background:radial-gradient(ellipse at 100% 0%,#754023,transparent 60%),linear-gradient(130deg,#142033,#1c2d45); color:white; box-shadow:0 16px 34px rgb(20 32 51 / 10%); }
.cb-page .cb-eyebrow { display:flex; align-items:center; flex-wrap:wrap; gap:9px; color:#fdba74; font-size:14px; font-weight:800; letter-spacing:.08em; }
.cb-page .cb-hero h1 { font-size:clamp(36px,4.5vw,58px); line-height:1.08; letter-spacing:-.045em; font-weight:850; margin-top:20px; }
.cb-page .cb-hero h1 span { color:#ffad67; }
.cb-page .cb-intro { max-width:630px; margin-top:22px; font-size:18px; line-height:1.65; color:#e0e7f0; }
.cb-page .cb-time { display:flex; align-items:flex-start; gap:8px; margin-top:24px; color:#d7e1ee; font-size:14px; line-height:1.6; }
.cb-page .cb-time svg { width:17px; height:17px; margin-top:3px; }
.cb-page .cb-hero-aside { display:grid; grid-template-columns:1fr 1fr; align-content:center; gap:12px; min-width:0; }
.cb-page .cb-hero-aside > div { display:flex; flex-direction:column; padding:18px 14px; border:1px solid #ffffff30; background:#ffffff0a; border-radius:16px; min-width:0; }
.cb-page .cb-hero-aside strong { font-size:34px; font-weight:850; line-height:1.2; }
.cb-page .cb-hero-aside span { font-size:14px; color:#e0e7f0; margin-top:9px; }
.cb-page .cb-hero-aside .cb-button { grid-column:1/-1; }
.cb-page .cb-button { display:inline-flex; justify-content:center; align-items:center; gap:9px; min-height:48px; height:auto; max-width:100%; padding:12px 16px; border:1px solid transparent; border-radius:12px; font-size:16px; line-height:1.5; font-weight:750; white-space:normal; text-align:center; transition:background-color .15s,border-color .15s; }
.cb-page .cb-button:disabled { opacity:.6; cursor:not-allowed; }
.cb-page .cb-button--primary { background:#c2410c; color:#fff; }
.cb-page .cb-button--primary:hover:not(:disabled) { background:#9a3412; }
.cb-page .cb-button--outline { background:#fff; color:#162338; border-color:#d6dee8; }
.cb-page .cb-button--outline:hover:not(:disabled) { border-color:#fb923c; background:#fff7ed; }
.cb-page .cb-button--hero { color:#142033; background:#ffad67; }
.cb-page .cb-button--selected { color:#065f46; background:#ecfdf5; border-color:#6ee7b7; }
.cb-page .cb-button--whatsapp { color:#065f46; background:#ecfdf5; border-color:#a7f3d0; }
.cb-page .cb-wide { width:100%; }
.cb-page .cb-alert { display:flex; align-items:flex-start; gap:12px; padding:16px 18px; margin:20px 0; border:1px solid #fcd34d; background:#fffbeb; color:#854d0e; border-radius:14px; font-size:16px; line-height:1.65; }
.cb-page .cb-alert > div { min-width:0; }
.cb-page .cb-alert svg { margin-top:3px; }
.cb-page .cb-alert p + p { margin-top:8px; }
.cb-page .cb-alert .cb-button { margin-top:12px; }
.cb-page .cb-controls { display:grid; grid-template-columns:minmax(0,1fr) 180px 180px; gap:16px; margin:28px 0 18px; padding:20px; background:#fff; border:1px solid var(--cb-line); border-radius:20px; }
.cb-page .cb-search, .cb-page .cb-filter { min-width:0; }
.cb-page .cb-search label, .cb-page .cb-filter { font-size:15px; font-weight:700; color:#43536a; }
.cb-page .cb-search label { display:flex; align-items:center; gap:8px; margin-bottom:8px; }
.cb-page .cb-search > div { display:flex; border:1px solid #cbd5e1; border-radius:11px; background:#fff; }
.cb-page input, .cb-page select { width:100%; min-width:0; height:auto; min-height:50px; font-size:16px; line-height:1.5; background:#fff; color:#162338; border:1px solid #cbd5e1; border-radius:11px; padding:12px; }
.cb-page .cb-search input { border:0; background:transparent; }
.cb-page .cb-search button { display:grid; place-items:center; min-width:44px; border:0; border-radius:10px; color:#526176; background:#fff; }
.cb-page .cb-filter select { display:block; margin-top:8px; }
.cb-page .cb-competition-control { margin:0 0 18px; max-width:560px; }
.cb-page .cb-competition-heading { margin:14px 0 4px; padding:10px 13px; border-inline-start:4px solid #ea580c; background:#f1f5f9; color:#142033; font-size:15px; font-weight:800; overflow-wrap:anywhere; border-radius:8px; }
.cb-page .cb-sports { display:flex; flex-wrap:wrap; gap:9px; margin-bottom:26px; }
.cb-page .cb-sports button { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:44px; padding:10px 15px; border:1px solid #dbe2eb; border-radius:24px; background:#fff; color:#43536a; font-size:15px; font-weight:700; }
.cb-page .cb-sports button[aria-pressed="true"] { color:#fff; background:#142033; border-color:#142033; }
.cb-page .cb-sports button span { font-size:14px; opacity:.85; }
.cb-page .cb-main { display:grid; grid-template-columns:minmax(0,1fr) 350px; gap:26px; align-items:start; }
.cb-page .cb-catalogue, .cb-page .cb-sidebar { min-width:0; }
.cb-page .cb-sidebar { position:sticky; top:20px; }
.cb-page .cb-section-title { display:flex; flex-wrap:wrap; gap:15px; margin-bottom:20px; }
.cb-page .cb-kicker { color:#9a3412; font-size:14px; font-weight:800; letter-spacing:.05em; }
.cb-page .cb-section-title h2 { font-size:26px; line-height:1.3; font-weight:800; letter-spacing:-.02em; margin:6px 0 10px; }
.cb-page .cb-section-title p:not(.cb-kicker) { color:#526176; font-size:16px; }
.cb-page .cb-matches { display:grid; gap:20px; }
.cb-page .cb-match { min-width:0; border:1px solid var(--cb-line); border-radius:22px; background:#fff; box-shadow:0 5px 16px rgb(20 32 51 / 4%); }
.cb-page .cb-match--selected { border-color:#ea580c; box-shadow:0 0 0 1px #ea580c; }
.cb-page .cb-match-header { display:flex; flex-direction:column; align-items:stretch; width:100%; min-width:0; padding:23px; border:0; border-radius:22px 22px 0 0; background:transparent; text-align:left; color:#162338; }
.cb-page .cb-match-competition { display:flex; align-items:flex-start; flex-wrap:wrap; gap:8px; font-size:16px; font-weight:700; line-height:1.55; }
.cb-page .cb-country { display:inline-flex; padding:2px 9px; border-radius:20px; border:1px solid #dce4ed; background:#f8fafc; color:#526176; font-size:14px; font-weight:600; }
.cb-page .cb-match-date { display:flex; align-items:flex-start; gap:8px; color:#526176; font-size:15px; margin-top:9px; }
.cb-page .cb-match-date svg { width:17px; height:17px; margin-top:3px; }
.cb-page .cb-team-pair { display:flex; flex-direction:column; gap:3px; margin-top:20px; }
.cb-page .cb-team-pair strong { font-size:24px; line-height:1.3; font-weight:800; letter-spacing:-.015em; }
.cb-page .cb-team-pair > span { font-size:14px; color:#526176; }
.cb-page .cb-market-count { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; font-size:14px; color:#526176; margin-top:19px; }
.cb-page .cb-market-count > span:last-child { display:flex; align-items:center; gap:7px; font-size:15px; color:#9a3412; font-weight:750; }
.cb-page .cb-primary { display:flex; flex-wrap:wrap; align-items:center; gap:16px; margin:0 23px 23px; padding:17px; border:1px solid #fed7aa; border-left:4px solid #ea580c; border-radius:14px; background:#fff7ed; }
.cb-page .cb-primary > div { flex:1 1 180px; min-width:0; }
.cb-page .cb-label { display:block; font-size:14px; font-weight:700; color:#9a3412; }
.cb-page .cb-primary > div > strong { display:block; font-size:21px; font-weight:800; line-height:1.4; margin-top:6px; }
.cb-page .cb-primary > div > div { display:flex; flex-wrap:wrap; gap:7px 16px; margin-top:8px; font-size:15px; color:#526176; }
.cb-page .cb-primary b { color:#9a3412; font-size:19px; }
.cb-page .cb-estimated { display:block; font-size:14px; color:#854d0e; line-height:1.6; margin-top:8px; }
.cb-page .cb-no-pick { display:flex; align-items:flex-start; flex-wrap:wrap; gap:10px; margin:0 23px 23px; padding:16px; border:1px solid #e3e8ef; border-radius:12px; background:#f8fafc; font-size:16px; color:#526176; }
.cb-page .cb-no-pick p { flex:1 1 200px; }
.cb-page .cb-no-pick a { display:flex; align-items:center; gap:7px; color:#c2410c; min-height:44px; font-weight:700; }
.cb-page .cb-other-selected { display:flex; align-items:flex-start; gap:8px; font-size:15px; margin:0 23px 20px; color:#047857; }
.cb-page .cb-expanded { border-top:1px solid var(--cb-line); padding:22px; background:#f8fafc; border-radius:0 0 22px 22px; }
.cb-page .cb-market-filters { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.cb-page .cb-market-filters > svg { color:#526176; }
.cb-page .cb-market-filters button { min-height:44px; padding:8px 12px; border:1px solid #d6dee8; border-radius:11px; background:#fff; color:#43536a; font-size:15px; font-weight:700; }
.cb-page .cb-market-filters button[aria-pressed="true"] { background:#142033; color:white; border-color:#142033; }
.cb-page .cb-small-note { font-size:14px; line-height:1.65; color:#526176; margin:14px 0; }
.cb-page .cb-option-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:17px 0; }
.cb-page .cb-option { min-width:0; border:1px solid #dce3ec; border-radius:14px; background:#fff; }
.cb-page .cb-option--selected { border-color:#ea580c; box-shadow:0 0 0 1px #ea580c; }
.cb-page .cb-option--locked { background:#f1f5f9; }
.cb-page .cb-option-select { width:100%; display:flex; flex-direction:column; align-items:stretch; gap:12px; padding:16px; border:0; border-radius:14px; background:transparent; color:#162338; text-align:left; }
.cb-page .cb-option-select:disabled { cursor:not-allowed; }
.cb-page .cb-option-market { display:flex; align-items:flex-start; justify-content:space-between; gap:8px; font-size:14px; font-weight:700; color:#526176; }
.cb-page .cb-option-pick { font-size:18px; line-height:1.45; font-weight:800; }
.cb-page .cb-option-metrics { display:flex; flex-wrap:wrap; gap:10px; justify-content:space-between; font-size:14px; color:#526176; }
.cb-page .cb-option-metrics > span { display:flex; flex-direction:column; gap:4px; }
.cb-page .cb-option-metrics b { font-size:21px; color:#9a3412; }
.cb-page .cb-option-metrics > span:last-child b { color:#162338; }
.cb-page .cb-risk { display:inline-flex; align-self:flex-start; border:1px solid #d6dee8; border-radius:20px; padding:3px 10px; font-size:14px; font-weight:700; color:#43536a; background:#f8fafc; }
.cb-page .cb-risk--safe { border-color:#a7f3d0; background:#ecfdf5; color:#065f46; }
.cb-page .cb-risk--moderate { border-color:#fde68a; background:#fffbeb; color:#854d0e; }
.cb-page .cb-risk--risky { border-color:#fecdd3; background:#fff1f2; color:#9f1239; }
.cb-page details > summary { list-style:none; cursor:pointer; }
.cb-page summary::-webkit-details-marker { display:none; }
.cb-page .cb-pick-explanation { border-top:1px solid #e1e7ef; }
.cb-page .cb-pick-explanation summary { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:12px 14px; min-height:48px; font-size:14px; font-weight:700; color:#43536a; }
.cb-page .cb-pick-explanation p { padding:0 14px 16px; font-size:16px; line-height:1.65; color:#526176; }
.cb-page details[open] > summary > svg:last-child, .cb-page .cb-rotated { transform:rotate(180deg); }
.cb-page .cb-unlock-link, .cb-page .cb-match-link { display:flex; align-items:center; gap:9px; min-height:48px; font-size:16px; font-weight:700; color:#c2410c; padding:12px 0; }
.cb-page .cb-match-link { justify-content:space-between; }
.cb-page .cb-stats-block { border:1px solid var(--cb-line); background:#fff; border-radius:13px; margin-top:18px; }
.cb-page .cb-stats-toggle { display:flex; align-items:center; gap:9px; width:100%; min-height:50px; border:0; border-radius:13px; padding:14px; color:#43536a; background:transparent; text-align:left; font-size:16px; font-weight:700; }
.cb-page .cb-stats-toggle > svg:last-child { margin-left:auto; }
.cb-page .cb-stats-content { padding:0 16px 18px; color:#526176; font-size:16px; line-height:1.65; }
.cb-page .cb-stats-content a { color:#c2410c; font-weight:700; }
.cb-page .cb-stats-content dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin-top:15px; }
.cb-page .cb-stats-content dl > div { padding:12px; border-radius:10px; background:#f1f5f9; min-width:0; }
.cb-page .cb-stats-content dt { font-size:14px; }
.cb-page .cb-stats-content dd { font-size:21px; font-weight:800; color:#162338; }
.cb-page .cb-empty { padding:34px 24px; border:1px solid var(--cb-line); border-radius:20px; background:#fff; text-align:center; }
.cb-page .cb-empty > svg { display:block; width:34px; height:34px; margin:0 auto 16px; color:#c2410c; }
.cb-page .cb-empty :is(h2,h3) { font-size:23px; line-height:1.35; font-weight:800; }
.cb-page .cb-empty p { color:#526176; margin-top:12px; font-size:16px; }
.cb-page .cb-empty .cb-button { margin-top:20px; }
.cb-page .cb-results-count { margin-top:20px; font-size:15px; color:#526176; text-align:center; }
.cb-page .cb-show-more { width:100%; margin-top:14px; }
.cb-page .cb-ticket { border:1px solid #dce3ec; border-radius:22px; background:#fff; box-shadow:0 10px 26px rgb(20 32 51 / 8%); scroll-margin-top:80px; }
.cb-page .cb-ticket > header { display:flex; align-items:flex-start; justify-content:space-between; gap:15px; padding:24px; border-radius:21px 21px 0 0; background:#142033; color:#fff; }
.cb-page .cb-ticket > header > div { min-width:0; }
.cb-page .cb-ticket header .cb-kicker { color:#fdba74; }
.cb-page .cb-ticket header h2 { font-size:25px; line-height:1.3; font-weight:800; margin-top:6px; }
.cb-page .cb-ticket header p:last-child { font-size:15px; color:#d7e1ee; margin-top:10px; }
.cb-page .cb-ticket header > svg { width:27px; height:27px; color:#fdba74; margin-top:8px; }
.cb-page .cb-ticket-toggle { display:flex; align-items:center; justify-content:space-between; gap:12px; width:100%; min-height:50px; padding:14px 20px; border:0; border-bottom:1px solid var(--cb-line); background:#fff7ed; color:#9a3412; font-size:16px; font-weight:750; border-radius:0 0 20px 20px; }
.cb-page .cb-ticket-toggle[aria-expanded="true"] { border-radius:0; }
.cb-page .cb-ticket-content { padding:22px; }
.cb-page .cb-ticket-empty { padding:24px 0; text-align:center; }
.cb-page .cb-ticket-empty > svg { width:32px; height:32px; color:#c2410c; margin:0 auto 12px; }
.cb-page .cb-ticket-empty h3 { font-size:20px; font-weight:800; }
.cb-page .cb-ticket-empty p { margin-top:12px; font-size:16px; color:#526176; }
.cb-page .cb-ticket-total { padding:18px; border-radius:14px; background:#fff7ed; border:1px solid #fed7aa; }
.cb-page .cb-ticket-total > span { color:#9a3412; font-size:16px; font-weight:700; }
.cb-page .cb-ticket-total strong { display:block; font-size:44px; line-height:1.2; font-weight:850; color:#9a3412; margin-top:5px; }
.cb-page .cb-ticket-total p { color:#78513a; font-size:14px; margin-top:8px; }
.cb-page .cb-ticket-metrics { display:grid; gap:13px; margin-top:18px; }
.cb-page .cb-ticket-metrics > div { display:flex; flex-wrap:wrap; justify-content:space-between; gap:7px 12px; }
.cb-page .cb-ticket-metrics dt { color:#526176; font-size:15px; flex:1 1 150px; }
.cb-page .cb-ticket-metrics dd { font-size:18px; font-weight:800; }
.cb-page .cb-ticket-list { border-top:2px dashed #dce3ec; margin-top:20px; padding-top:18px; display:grid; gap:14px; }
.cb-page .cb-ticket-leg { display:flex; align-items:flex-start; gap:10px; padding-bottom:14px; border-bottom:1px solid #e6ebf1; }
.cb-page .cb-ticket-leg > div:nth-child(2) { flex:1; min-width:0; }
.cb-page .cb-ticket-leg p { font-size:15px; line-height:1.65; }
.cb-page .cb-ticket-leg p + p { margin-top:5px; }
.cb-page .cb-ticket-leg p:first-child { font-size:16px; font-weight:750; }
.cb-page .cb-ticket-leg p:first-child > span { color:#526176; font-weight:500; }
.cb-page .cb-ticket-leg strong { color:#9a3412; }
.cb-page .cb-leg-number { min-width:24px; height:24px; display:grid; place-items:center; background:#fff2e8; color:#9a3412; border-radius:50%; font-size:14px; font-weight:800; margin-top:3px; }
.cb-page .cb-icon-button { display:inline-grid; place-items:center; min-width:44px; min-height:44px; height:auto; border:1px solid #dce3ec; border-radius:10px; background:#fff; color:#526176; }
.cb-page .cb-icon-button:hover:not(:disabled) { background:#fff1f2; color:#be123c; }
.cb-page .cb-icon-button:disabled { opacity:.6; cursor:not-allowed; }
.cb-page .cb-leg-warning, .cb-page .cb-action-help { color:#854d0e; font-size:15px; line-height:1.65; background:#fffbeb; padding:10px; border-radius:9px; }
.cb-page .cb-ticket-leg--warning { border-color:#fcd34d; }
.cb-page .cb-clear { display:flex; align-items:center; gap:8px; min-height:44px; border:0; background:transparent; color:#9f1239; font-size:15px; font-weight:700; margin:12px 0; padding:8px 0; }
.cb-page .cb-name { display:block; font-size:16px; font-weight:700; margin:16px 0; }
.cb-page .cb-name > span { font-weight:400; color:#526176; }
.cb-page .cb-name input { margin-top:8px; }
.cb-page .cb-action-help { margin-bottom:14px; }
.cb-page .cb-share-actions { display:flex; flex-wrap:wrap; gap:10px; margin-top:10px; }
.cb-page .cb-share-actions > button { flex:1 1 110px; }
.cb-page .cb-free-note { display:flex; flex-wrap:wrap; align-items:flex-start; gap:9px; padding:16px; border:1px solid #fed7aa; border-radius:12px; background:#fff7ed; margin-top:20px; }
.cb-page .cb-free-note > p { flex:1 1 150px; font-size:15px; color:#78513a; }
.cb-page .cb-free-note > svg { color:#9a3412; margin-top:2px; }
.cb-page .cb-free-note a { display:flex; align-items:center; gap:8px; min-height:44px; color:#9a3412; font-size:16px; font-weight:750; }
.cb-page .cb-notice { margin-top:16px; padding:14px; border:1px solid #cbd5e1; border-radius:12px; font-size:16px; color:#162338; background:#f8fafc; }
.cb-page .cb-manual-copy { margin-top:18px; }
.cb-page .cb-manual-copy label { font-size:16px; font-weight:700; }
.cb-page .cb-manual-copy textarea { width:100%; min-height:260px; font-size:16px; line-height:1.65; padding:12px; border:1px solid #cbd5e1; border-radius:11px; margin:10px 0; color:#162338; resize:vertical; }
.cb-page .cb-saved { margin-top:20px; background:#fff; border:1px solid var(--cb-line); border-radius:18px; padding:20px; }
.cb-page .cb-saved-drawer > summary { display:flex; align-items:center; justify-content:space-between; gap:10px; min-height:44px; font-size:20px; font-weight:800; }
.cb-page .cb-saved-heading { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:12px 0 16px; }
.cb-page .cb-saved-heading > p { color:#526176; font-size:15px; }
.cb-page .cb-saved-body > p { color:#526176; font-size:16px; }
.cb-page .cb-saved-item { display:flex; align-items:flex-start; gap:8px; border-top:1px solid #e1e7ef; padding:14px 0; }
.cb-page .cb-saved-item > details { flex:1; min-width:0; }
.cb-page .cb-saved-item summary { display:flex; align-items:flex-start; gap:8px; min-height:44px; }
.cb-page .cb-saved-item summary > span { flex:1; min-width:0; display:flex; flex-direction:column; gap:5px; }
.cb-page .cb-saved-item summary > span > strong { font-size:16px; font-weight:750; }
.cb-page .cb-saved-item summary > span > span { font-size:14px; color:#526176; }
.cb-page .cb-saved-legs p { font-size:14px; color:#526176; margin-top:12px; }
.cb-page .cb-saved-legs p :is(strong,span) { display:block; }
.cb-page .cb-saved-legs strong { color:#162338; font-size:15px; }
.cb-page .cb-ticket-jump { display:none; }
.cb-page .cb-spin { animation:cb-spin 1s linear infinite; }
@keyframes cb-spin { to { transform:rotate(360deg); } }
@media (max-width:1120px) {
  .cb-page .cb-main { grid-template-columns:minmax(0,1fr) 320px; gap:20px; }
  .cb-page .cb-hero { padding:30px; gap:25px; grid-template-columns:minmax(0,1fr) 260px; }
}
@media (max-width:980px) {
  .cb-page .cb-main { grid-template-columns:minmax(0,1fr); }
  .cb-page .cb-sidebar { position:static; order:-1; }
  .cb-page .cb-ticket-jump { position:sticky; top:calc(80px + env(safe-area-inset-top, 0px)); z-index:15; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px 14px; padding:14px 16px; margin-bottom:18px; border:1px solid #fdba74; border-radius:14px; background:#fff7ed; color:#9a3412; box-shadow:0 4px 12px rgb(20 32 51 / 8%); font-size:15px; }
  .cb-page .cb-ticket-jump > span { display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0; }
  .cb-page .cb-ticket-jump > strong { display:flex; align-items:center; gap:8px; font-size:16px; }
  .cb-page .cb-controls { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .cb-page .cb-search { grid-column:1/-1; }
}
@media (max-width:760px) {
  .cb-page { padding:20px 16px 40px; }
  .cb-page .cb-hero { grid-template-columns:minmax(0,1fr); padding:28px 24px; gap:24px; }
  .cb-page .cb-hero h1 { font-size:40px; }
  .cb-page .cb-intro { font-size:17px; }
  .cb-page .cb-hero-aside { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .cb-page .cb-option-grid { grid-template-columns:minmax(0,1fr); }
  .cb-page .cb-sports button { flex:1 1 130px; }
}
@media (max-width:480px) {
  .cb-page { padding:16px 12px 32px; }
  .cb-page .cb-hero { padding:26px 20px; border-radius:23px; }
  .cb-page .cb-hero h1 { font-size:36px; }
  .cb-page .cb-intro { font-size:16px; }
  .cb-page .cb-controls { padding:16px; gap:12px; }
  .cb-page .cb-match-header { padding:19px; }
  .cb-page .cb-team-pair strong { font-size:22px; }
  .cb-page .cb-primary { margin-left:19px; margin-right:19px; padding:15px; }
  .cb-page .cb-primary > .cb-button { width:100%; }
  .cb-page .cb-primary > div > strong { font-size:21px; }
  .cb-page .cb-expanded { padding:16px; }
  .cb-page .cb-ticket-content { padding:19px; }
  .cb-page .cb-ticket > header { padding:21px; }
  .cb-page .cb-ticket-leg { gap:8px; flex-wrap:wrap; }
  .cb-page .cb-ticket-leg > div:nth-child(2) { flex:1 1 130px; }
  .cb-page .cb-ticket-leg > .cb-icon-button { margin-left:auto; }
  .cb-page .cb-share-actions > button { flex-basis:100%; }
  .cb-page .cb-stats-content dl { grid-template-columns:minmax(0,1fr); }
}
@media (max-width:350px) {
  .cb-page .cb-controls { grid-template-columns:minmax(0,1fr); }
  .cb-page .cb-filter { grid-column:1/-1; }
  .cb-page .cb-hero-aside { grid-template-columns:minmax(0,1fr); }
}
@media (max-width:980px) {
  .cb-page { padding-bottom:calc(110px + env(safe-area-inset-bottom, 0px)); }
}
@media (prefers-reduced-motion:reduce) {
  .cb-page *, .cb-page *::before, .cb-page *::after { animation:none !important; transition:none !important; scroll-behavior:auto !important; }
}
`;
export default function ComboBuilderPage() {
  const i18n = usePageLanguage();
  const {
    user,
    loading: authLoading = false
  } = useAuth();
  const [matches, setMatches] = useState([]),
    [loadedAt, setLoadedAt] = useState(null);
  const [account, setAccount] = useState(null),
    [verifiedAt, setVerifiedAt] = useState(null);
  const [loading, setLoading] = useState(true),
    [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(""),
    [accessError, setAccessError] = useState("");
  const [unauthorized, setUnauthorized] = useState(false),
    [skipped, setSkipped] = useState(0);
  const [sport, setSport] = useState("all"),
    [query, setQuery] = useState(""),
    [day, setDay] = useState("all");
  const [confidenceFilter, setConfidenceFilter] = useState("all");
  const [competitionFilter, setCompetitionFilter] = useState("all");
  const [order, setOrder] = useState("competition"),
    [limit, setLimit] = useState(12);
  const [selectedPicks, setSelectedPicks] = useState([]),
    [comboName, setComboName] = useState("");
  const [expandedMatchId, setExpandedMatchId] = useState(null),
    [matchStats, setMatchStats] = useState({});
  const [saving, setSaving] = useState(false),
    [lastSaved, setLastSaved] = useState("");
  const [savedCombos, setSavedCombos] = useState([]),
    [savedStatus, setSavedStatus] = useState("idle"),
    [savedError, setSavedError] = useState("");
  const [deleting, setDeleting] = useState([]),
    [notice, setNotice] = useState(""),
    [manualCopy, setManualCopy] = useState("");
  const [ticketOpen, setTicketOpen] = useState(false);
  const [mobile, setMobile] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 980px)").matches : false);
  const [now, setNow] = useState(Date.now);
  const mounted = useRef(false),
    epoch = useRef(0),
    mainRequest = useRef(null),
    savedRequest = useRef(null);
  const statsRequests = useRef(new Map()),
    statsCache = useRef({}),
    accountRef = useRef(null),
    verifiedRef = useRef(null);
  const catalogueStamp = useRef(null),
    savingRef = useRef(null),
    deletingRef = useRef(new Set()),
    copyGeneration = useRef(0);
  const sessionKey = user?.id || user?.email || "anonymous";
  const active = token => mounted.current && epoch.current === token;
  const isPaid = paidAccount(account, now);
  const accessFresh = verifiedAt !== null && now >= verifiedAt && now - verifiedAt < FRESH_MS;
  const canPersist = isPaid && accessFresh;
  const fresh = loadedAt !== null && now >= loadedAt && now - loadedAt < FRESH_MS;
  const metrics = useMemo(() => ticketMetrics(selectedPicks), [selectedPicks]);
  const usable = ticketUsable(selectedPicks, loadedAt, now);
  const fingerprint = useMemo(() => JSON.stringify(savePayload(comboName, selectedPicks)), [comboName, selectedPicks]);
  // Load the exact detail board on demand. Also restore selected lines after a catalogue refresh.
  const [detailState, setDetailState] = useState({});
  const requestedIds = JSON.stringify([...new Set([expandedMatchId,...selectedPicks.map(p=>p.match_id)])]
    .filter(id=>id && matches.some(m=>m.match_id===id && !m.detailReady)));
  useEffect(()=>{
    const ids=JSON.parse(requestedIds);
    if (!fresh || !canPersist || !ids.length) return;
    const token=epoch.current, controller=new AbortController();
    const update=(id,status)=>setDetailState(old=>({...old,[id]:status}));
    const load=async id=>{
      const match=matches.find(m=>m.match_id===id);
      update(id,"loading");
      try {
        const {data}=await loadComboData("/matches/"+encodeURIComponent(id),{signal:controller.signal, timeout:15000});
        if (!active(token) || controller.signal.aborted || catalogueStamp.current!==loadedAt) return;
        const enriched=withDetailMarkets(match,data);
        if (!enriched.detailReady) {update(id,"error");return;}
        setMatches(old=>old.map(m=>m.match_id===id ? enriched : m));
        setSelectedPicks(old=>old.map(p=>p.match_id===id ? reconcileSelections([p],[enriched],Date.now())[0] : p));
        update(id,"ready");
      } catch {
        if(active(token) && !controller.signal.aborted) update(id,"error");
      }
    };
    (async()=>{for(const id of ids){if(controller.signal.aborted) break;await load(id);}})();
    return ()=>controller.abort();
  },[requestedIds, loadedAt, sessionKey, fresh, canPersist]);
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "heure locale du navigateur", []);
  const loadSaved = useCallback(async () => {
    if (!mounted.current || savedRequest.current || !paidAccount(accountRef.current)) return;
    const token = epoch.current,
      controller = new AbortController();
    savedRequest.current = controller;
    setSavedStatus("loading");
    setSavedError("");
    try {
      const response = await api.get("/builder/my-combos", {
        timeout: 10000,
        signal: controller.signal
      });
      const items = normalizeSaved(response.data);
      if (mounted.current && epoch.current === token && !controller.signal.aborted) {
        setSavedCombos(items);
        setSavedStatus("ready");
      }
    } catch (error) {
      if (mounted.current && epoch.current === token && !controller.signal.aborted) {
        if ([401, 403].includes(error?.response?.status)) setSavedCombos([]);
        setSavedError(requestError(i18n, error, "Impossible de charger les tickets enregistrés."));
        setSavedStatus("error");
      }
    } finally {
      if (savedRequest.current === controller) savedRequest.current = null;
    }
  }, [i18n]);
  const loadCatalogue = useCallback(async () => {
    if (!mounted.current || mainRequest.current) return;
    const token = epoch.current,
      controller = new AbortController();
    mainRequest.current = controller;
    setRefreshing(true);
    try {
      const [profile, catalogue] = await Promise.allSettled([api.get("/auth/me", {
        timeout: 8000,
        signal: controller.signal
      }), loadComboData("/builder/matches", {
        timeout: 20000,
        signal: controller.signal
      })]);
      if (!mounted.current || epoch.current !== token || controller.signal.aborted) return;
      if ([profile, catalogue].some(result => result.status === "rejected" && result.reason?.response?.status === 401)) {
        accountRef.current = null;
        verifiedRef.current = null;
        catalogueStamp.current = null;
        setAccount(null);
        setVerifiedAt(null);
        setMatches([]);
        setSelectedPicks([]);
        setSavedCombos([]);
        setLoadedAt(null);
        setUnauthorized(true);
        setLoadError("");
        setAccessError("");
        return;
      }
      setUnauthorized(false);
      if (profile.status === "fulfilled" && record(profile.value.data)) {
        const stamp = Date.now();
        accountRef.current = profile.value.data;
        verifiedRef.current = stamp;
        setAccount(profile.value.data);
        setVerifiedAt(stamp);
        setAccessError("");
      } else {
        verifiedRef.current = null;
        setVerifiedAt(null);
        setAccessError("Ton accès n’a pas pu être actualisé. L’enregistrement sera disponible après vérification.");
      }
      if (catalogue.status === "rejected") throw catalogue.reason;
      const data = normalizeCatalogue(catalogue.value.data),
        stamp = Date.now();
      catalogueStamp.current = stamp;
      setMatches(data.matches);
      setLoadedAt(stamp);
      setNow(stamp);
      setSkipped(data.skipped);
      setSelectedPicks(previous => reconcileSelections(previous, data.matches, stamp));
      setLoadError("");
    } catch (error) {
      if (mounted.current && epoch.current === token && !controller.signal.aborted) setLoadError(requestError(i18n, error, "Impossible d’actualiser les rencontres. La dernière liste chargée reste disponible."));
    } finally {
      if (mainRequest.current === controller) {
        mainRequest.current = null;
        if (mounted.current && epoch.current === token && !controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }
  }, [i18n]);
  useEffect(() => {
    if (authLoading) return;
    mounted.current = true;
    epoch.current += 1;
    accountRef.current = null;
    verifiedRef.current = null;
    catalogueStamp.current = null;
    statsCache.current = {};
    savingRef.current = null;
    deletingRef.current = new Set();
    setMatches([]);
    setLoadedAt(null);
    setAccount(null);
    setVerifiedAt(null);
    setSelectedPicks([]);
    setComboName("");
    setSavedCombos([]);
    setSavedStatus("idle");
    setSavedError("");
    setMatchStats({});
    setExpandedMatchId(null);
    setLoading(true);
    setRefreshing(false);
    setSaving(false);
    setDeleting([]);
    setLastSaved("");
    setNotice("");
    setManualCopy("");
    loadCatalogue();
    const poll = () => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
        if (catalogueStamp.current === null || Date.now() - catalogueStamp.current >= 120000) loadCatalogue();
      }
    };
    const timer = window.setInterval(poll, 120000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("focus", poll);
    return () => {
      mounted.current = false;
      epoch.current += 1;
      copyGeneration.current += 1;
      mainRequest.current?.abort();
      mainRequest.current = null;
      savedRequest.current?.abort();
      savedRequest.current = null;
      statsRequests.current.forEach(controller => controller.abort());
      statsRequests.current.clear();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
    };
  }, [authLoading, sessionKey, loadCatalogue]);
  useEffect(() => {
    if (mounted.current) loadCatalogue();
  }, [user?.subscription, user?.subscription_tier, loadCatalogue]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 980px)"),
      change = () => setMobile(media.matches);
    change();
    if (media.addEventListener) {
      media.addEventListener("change", change);
      return () => media.removeEventListener("change", change);
    }
    media.addListener(change);
    return () => media.removeListener(change);
  }, []);
  useEffect(() => {
    if (isPaid && account) loadSaved();else {
      savedRequest.current?.abort();
      savedRequest.current = null;
      setSavedCombos([]);
      setSavedStatus("idle");
      setSavedError("");
    }
  }, [account, isPaid, loadSaved]);
  useEffect(() => {
    setLimit(12);
  }, [sport, query, day, order, confidenceFilter, competitionFilter]);
  useEffect(() => {
    copyGeneration.current += 1;
    setManualCopy("");
    setNotice("");
  }, [fingerprint]);
  const eligible = useMemo(() => matches.filter(match => !match.completed && (dateValue(match.commence_time) === null || dateValue(match.commence_time) > now)), [matches, now]);
  const sportCounts = useMemo(() => {
    const counts = {
      all: eligible.length
    };
    eligible.forEach(match => {
      counts[match.sport] = (counts[match.sport] || 0) + 1;
    });
    return counts;
  }, [eligible]);
  const competitionKey = match => JSON.stringify([match.sport,match.country || "",match.competition]);
  const competitionOptions = useMemo(() => {
    const counts = new Map();
    for (const match of eligible) {
      if (sport !== "all" && match.sport !== sport) continue;
      if(day !== "all") {const start=dateValue(match.commence_time);const target=new Date(now);if(day==="tomorrow")target.setDate(target.getDate()+1);if(start===null||new Date(start).toDateString()!==target.toDateString())continue;}
      const key = competitionKey(match);
      const entry = counts.get(key) || {key,label:match.competition,country:match.country,count:0};
      entry.count++; counts.set(key,entry);
    }
    return [...counts.values()].sort((a,b)=>a.label.localeCompare(b.label,i18n.locale) || a.key.localeCompare(b.key));
  }, [eligible,sport,day,now,i18n.locale]);
  const activeCompetition = competitionOptions.some(option=>option.key===competitionFilter) ? competitionFilter : "all";
  const baseFiltered = useMemo(() => {
    const wanted = normalize(query).trim().split(/\s+/).filter(Boolean),
      today = new Date(now),
      tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    return eligible.filter(match => {
      if (sport !== "all" && match.sport !== sport) return false;
      if (activeCompetition !== "all" && competitionKey(match) !== activeCompetition) return false;
      const haystack = normalize([match.home_team, match.away_team, match.competition, match.country, i18n.tx(match.country), match.sport_title, SPORT_TABS.find(s => s.key === match.sport)?.label, i18n.tx(SPORT_TABS.find(s => s.key === match.sport)?.label)].join(" "));
      if (!wanted.every(word => haystack.includes(word))) return false;
      const start = dateValue(match.commence_time);
      return day === "all" || start !== null && sameDay(new Date(start), day === "today" ? today : tomorrow);
    }).sort((a, b) => order === "competition" ? a.competition.localeCompare(b.competition, i18n.locale) || competitionKey(a).localeCompare(competitionKey(b)) || (dateValue(a.commence_time) ?? Infinity) - (dateValue(b.commence_time) ?? Infinity) : (dateValue(a.commence_time) ?? Infinity) - (dateValue(b.commence_time) ?? Infinity) || a.match_id.localeCompare(b.match_id));
  }, [eligible, sport, query, day, order, now, i18n, i18n.language, activeCompetition]);
  const bestPicks = useMemo(() => {
    const best = new Map();
    for (const match of baseFiltered) {
      const pick = match.picks.reduce((highest, candidate) => {
        if (!selectable(match, candidate, now) || candidate.estimated_win_probability === null) return highest;
        return !highest || candidate.estimated_win_probability > highest.estimated_win_probability ? candidate : highest;
      }, null);
      if (pick) best.set(match.match_id, pick);
    }
    return best;
  }, [baseFiltered, now]);
  const confidenceOptions = CONFIDENCE_FILTERS.map(filter => ({
    ...filter,
    count: filter.key === "all" ? baseFiltered.length : [...bestPicks.values()].filter(pick =>
      pick.estimated_win_probability >= filter.min && pick.estimated_win_probability < filter.max
    ).length,
  }));
  const activeConfidence = confidenceOptions.find(filter => filter.key === confidenceFilter);
  const filtered = confidenceFilter === "all" ? baseFiltered : baseFiltered.filter(match => {
    const score = bestPicks.get(match.match_id)?.estimated_win_probability;
    return score >= activeConfidence.min && score < activeConfidence.max;
  }).sort((a, b) => {
    const scoreA = bestPicks.get(a.match_id).estimated_win_probability;
    const scoreB = bestPicks.get(b.match_id).estimated_win_probability;
    const tier = score => score >= 90 ? 3 : score >= 80 ? 2 : 1;
    if (order === "competition") return a.competition.localeCompare(b.competition,i18n.locale) || competitionKey(a).localeCompare(competitionKey(b)) || tier(scoreB)-tier(scoreA) || scoreB-scoreA;
    return tier(scoreB) - tier(scoreA) || scoreB - scoreA;
  });
  const selectedKeys = useMemo(() => new Set(selectedPicks.map(p => p._key)), [selectedPicks]);
  const availableOptions = useMemo(() => eligible.reduce((sum, match) => sum + match.picks.filter(p => selectable(match, p, now)).length, 0), [eligible, now]);
  function togglePick(match, pick) {
    if (!fresh || !selectable(match, pick, Date.now())) {
      setNotice("Cette sélection n’est pas disponible avec une cote et un horaire utilisables. Actualise le catalogue.");
      return;
    }
    feedback(selectedKeys.has(pick._key) ? "tap" : "pick");
    setSelectedPicks(previous => applyPick(previous, match, pick, Date.now()));
  }
  async function loadStats(match) {
    if (!paidAccount(accountRef.current) || verifiedRef.current === null || Date.now() - verifiedRef.current >= FRESH_MS) {
      setMatchStats(previous => ({
        ...previous,
        [match.match_id]: {
          status: "error",
          error: "Actualise le catalogue pour vérifier ton accès aux repères."
        }
      }));
      return;
    }
    if (statsRequests.current.has(match.match_id)) return;
    const cached = statsCache.current[match.match_id];
    if (cached && Date.now() - cached.timestamp < FRESH_MS) {
      setMatchStats(previous => ({
        ...previous,
        [match.match_id]: cached
      }));
      return;
    }
    const token = epoch.current,
      controller = new AbortController();
    statsRequests.current.set(match.match_id, controller);
    setMatchStats(previous => ({
      ...previous,
      [match.match_id]: {
        status: "loading"
      }
    }));
    try {
      const response = await api.get(`/builder/stats/${encodeURIComponent(match.match_id)}`, {
        timeout: 12000,
        signal: controller.signal
      });
      const entry = {
        status: "ready",
        values: statsValues(i18n, response.data, match.sport),
        timestamp: Date.now()
      };
      if (active(token) && !controller.signal.aborted) {
        statsCache.current[match.match_id] = entry;
        setMatchStats(previous => ({
          ...previous,
          [match.match_id]: entry
        }));
      }
    } catch (error) {
      if (active(token) && !controller.signal.aborted) setMatchStats(previous => ({
        ...previous,
        [match.match_id]: {
          status: "error",
          error: requestError(i18n, error, "Les repères de marché ne sont pas disponibles. Réessaie.")
        }
      }));
    } finally {
      if (statsRequests.current.get(match.match_id) === controller) statsRequests.current.delete(match.match_id);
    }
  }
  async function saveCombo() {
    if (savingRef.current) return;
    if (!paidAccount(accountRef.current) || verifiedRef.current === null || Date.now() - verifiedRef.current >= FRESH_MS) {
      setNotice("Actualise le catalogue pour vérifier ton accès à l’enregistrement.");
      return;
    }
    if (selectedPicks.some(p => p.analysis_only) || !ticketUsable(selectedPicks, catalogueStamp.current, Date.now())) {
      setNotice("Actualise les rencontres et vérifie les sélections signalées avant d’enregistrer.");
      return;
    }
    const payload = savePayload(comboName, selectedPicks),
      signature = JSON.stringify(payload);
    if (signature === lastSaved) {
      setNotice("Ce ticket est déjà enregistré.");
      return;
    }
    const token = epoch.current,
      operation = {};
    savingRef.current = operation;
    setSaving(true);
    setNotice("");
    try {
      const response = await api.post("/builder/save", payload, {
        timeout: 15000
      });
      if (response.data?.ok !== true) throw new Error("INVALID_SAVE");
      if (active(token)) {
        setLastSaved(signature);
        setNotice("Ticket enregistré dans tes combinés.");
        loadSaved();
      }
    } catch (error) {
      if (active(token)) setNotice(requestError(i18n, error, "L’enregistrement n’a pas été confirmé. Vérifie la liste des tickets avant de réessayer."));
    } finally {
      if (savingRef.current === operation) {
        savingRef.current = null;
        if (active(token)) setSaving(false);
      }
    }
  }
  async function copyTicket() {
    if (!ticketUsable(selectedPicks, catalogueStamp.current, Date.now())) return;
    const content = ticketMessage(i18n, comboName, selectedPicks),
      token = epoch.current,
      generation = copyGeneration.current;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("NO_CLIPBOARD");
      await navigator.clipboard.writeText(content);
      if (active(token) && generation === copyGeneration.current) {
        setNotice("Ticket copié.");
        setManualCopy("");
      }
    } catch {
      if (active(token) && generation === copyGeneration.current) {
        setNotice("Sélectionne le texte ci-dessous pour le copier.");
        setManualCopy(content);
      }
    }
  }
  async function deleteSaved(id) {
    if (deletingRef.current.has(id) || !paidAccount(accountRef.current)) return;
    const token = epoch.current;
    deletingRef.current.add(id);
    setDeleting(previous => [...previous, id]);
    try {
      await api.delete(`/builder/my-combos/${encodeURIComponent(id)}`, {
        timeout: 10000
      });
      if (active(token)) {
        setSavedCombos(previous => previous.filter(combo => combo.id !== id));
        setNotice("Ticket supprimé.");
        setLastSaved("");
      }
    } catch (error) {
      if (active(token)) setNotice(requestError(i18n, error, "La suppression n’a pas été confirmée. Actualise la liste."));
    } finally {
      deletingRef.current.delete(id);
      if (active(token)) setDeleting(previous => previous.filter(value => value !== id));
    }
  }
  return <AppLayout><div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6"><ExperienceToolNav /></div>
    <style>{i18n.tx(BUILDER_CSS)}</style>
    <div className="cb-page" data-testid="builder-page">
      <header className="cb-hero"><div><p className="cb-eyebrow"><Sparkles aria-hidden="true" />{i18n.t("WNPULSE \xB7 COMBO BUILDER")}</p><h1>{i18n.rich("Ton combin\xE9.{{v0}}{{v1}}", {
              v0: <br />,
              v1: <span>{i18n.t("Tes choix.")}</span>
            })}</h1><p className="cb-intro">{i18n.t("Explore les rencontres, compare les march\xE9s et r\xE9unis tes s\xE9lections dans un ticket qui se lit en un coup d\u2019\u0153il.")}</p><p className="cb-time"><Clock aria-hidden="true" />{i18n.rich("Horaires : {{v0}}{{v1}}", {
              v0: i18n.tx(timeZone),
              v1: i18n.tx(loadedAt !== null ? i18n.t(" \xB7 Charg\xE9 \xE0 {{v0}}", {
                v0: new Intl.DateTimeFormat(i18n.locale, {
                  hour: "2-digit",
                  minute: "2-digit"
                }).format(new Date(loadedAt))
              }) : "")
            })}</p></div><div className="cb-hero-aside"><div><strong>{i18n.tx(loading ? "—" : eligible.length)}</strong><span>{i18n.t("rencontres au catalogue")}</span></div><div><strong>{i18n.tx(loading ? "—" : availableOptions)}</strong><span>{i18n.t("options s\xE9lectionnables")}</span></div><button type="button" className="cb-button cb-button--hero" onClick={loadCatalogue} disabled={loading || refreshing || authLoading} data-testid="builder-refresh-btn"><RefreshCw aria-hidden="true" className={refreshing ? "cb-spin" : ""} />{i18n.tx(refreshing ? "Actualisation…" : "Actualiser")}</button></div></header>
      {i18n.tx((loadError || accessError) && <div role="alert" className="cb-alert"><Info aria-hidden="true" /><div>{i18n.tx(loadError && <p>{i18n.tx(loadError)}</p>)}{i18n.tx(accessError && <p>{i18n.tx(accessError)}</p>)}<button type="button" className="cb-button cb-button--outline" onClick={loadCatalogue} disabled={refreshing}>{i18n.t("R\xE9essayer")}</button></div></div>)}
      {i18n.tx(unauthorized ? <section className="cb-empty"><Lock aria-hidden="true" /><h2>{i18n.t("Reconnecte-toi pour continuer")}</h2><p>{i18n.t("Ta session a expir\xE9. Les s\xE9lections de la session pr\xE9c\xE9dente ont \xE9t\xE9 retir\xE9es.")}</p><Link to="/login" className="cb-button cb-button--primary">{i18n.t("Se connecter")}</Link></section> : <>
        <section className="cb-controls" aria-label={i18n.t("Rechercher et filtrer les rencontres")}><div className="cb-search"><label htmlFor="cb-search"><Search aria-hidden="true" />{i18n.t("Quelle rencontre cherches-tu ?")}</label><div><input id="cb-search" value={query} onChange={event => setQuery(event.target.value)} placeholder={i18n.t("Équipe, championnat ou pays…")} type="search" data-testid="builder-search" />{i18n.tx(query && <button type="button" onClick={() => setQuery("")} aria-label={i18n.t("Effacer la recherche")}><X aria-hidden="true" /></button>)}</div></div><label className="cb-filter" htmlFor="cb-day">{i18n.rich("Date{{v0}}", {
              v0: <select id="cb-day" value={day} onChange={event => setDay(event.target.value)}><option value="all">{i18n.t("Toutes les dates")}</option><option value="today">{i18n.t("Aujourd\u2019hui")}</option><option value="tomorrow">{i18n.t("Demain")}</option></select>
            })}</label><label className="cb-filter" htmlFor="cb-order">{i18n.rich("Classer par{{v0}}", {
              v0: <select id="cb-order" value={order} onChange={event => setOrder(event.target.value)}><option value="time">{i18n.t("Horaire")}</option><option value="competition">{i18n.t("Comp\xE9tition")}</option></select>
            })}</label></section>
        <div className="cb-sports" aria-label={i18n.t("Choisir un sport")} data-testid="builder-sport-tabs">{i18n.tx(SPORT_TABS.filter(tab => tab.key !== "other" || sportCounts.other).map(tab => <button key={tab.key} type="button" data-feedback="sport" onClick={() => {setSport(tab.key);setCompetitionFilter("all");}} aria-pressed={sport === tab.key} data-testid={`builder-tab-${tab.key}`}>{i18n.tx(tab.label)}<span>{i18n.tx(loading ? "—" : sportCounts[tab.key] || 0)}</span></button>))}</div>
        <section className="cb-competition-control" aria-label={i18n.t("Compétition")}><label className="cb-filter" htmlFor="cb-competition">{i18n.t("Compétition")}<select id="cb-competition" data-testid="builder-competition-filter" value={activeCompetition} onChange={event=>setCompetitionFilter(event.target.value)}><option value="all">{i18n.t("Toutes les compétitions")} ({competitionOptions.length})</option>{competitionOptions.map(option=><option key={option.key} value={option.key}>{option.label}{option.country ? ` · ${i18n.tx(option.country)}` : ""} ({option.count})</option>)}</select></label></section>
        <section className="wp-confidence-panel" aria-labelledby="builder-confidence-title">
          <h2 id="builder-confidence-title">{probabilityWords(i18n)[0]}</h2>
          <div className="cb-sports wp-confidence-tabs" role="group" aria-label={probabilityWords(i18n)[0]} data-testid="builder-confidence-filters">
              {confidenceOptions.map(filter => <button key={filter.key} type="button" aria-pressed={confidenceFilter === filter.key} onClick={() => setConfidenceFilter(filter.key)}>
                {i18n.t(filter.label)}<span>{i18n.tx(loading ? "—" : filter.count)}</span>
              </button>)}
            </div>
        </section>
        <div className="cb-main">
          <section className="cb-catalogue" aria-labelledby="cb-matches-heading"><div className="cb-section-title"><div><p className="cb-kicker">{i18n.t("01 \xB7 Compose ton ticket")}</p><h2 id="cb-matches-heading">{i18n.t("Les rencontres \xE0 explorer")}</h2><p>{i18n.tx(loading ? "Chargement du programme…" : i18n.t("{{v0}} rencontre{{v1}} correspond{{v2}} \xE0 tes filtres", {
                    v0: filtered.length,
                    v1: filtered.length > 1 ? "s" : "",
                    v2: filtered.length > 1 ? "ent" : ""
                  }))}</p></div></div>
            {i18n.tx(selectedPicks.length > 0 && <a href="#builder-ticket" onClick={() => setTicketOpen(true)} className="cb-ticket-jump"><span><Trophy aria-hidden="true" />{i18n.rich("{{v0}} s\xE9lection{{v1}}{{v2}}", {
                  v0: i18n.tx(selectedPicks.length),
                  v1: i18n.tx(selectedPicks.length > 1 ? "s" : ""),
                  v2: <b>{i18n.rich("Cote {{v0}}", {
                      v0: i18n.tx(format(i18n, metrics.totalOdds))
                    })}</b>
                })}</span><strong>{i18n.t("Voir le ticket")}<ArrowRight aria-hidden="true" /></strong></a>)}
            {i18n.tx(loadedAt !== null && !fresh && <p className="cb-alert" role="status">{i18n.t("Le catalogue n\u2019a pas \xE9t\xE9 v\xE9rifi\xE9 depuis plus de cinq minutes. Actualise avant d\u2019ajouter ou de partager une s\xE9lection.")}</p>)}
            {i18n.tx(skipped > 0 && <p className="cb-small-note">{i18n.t("Certaines donn\xE9es incompl\xE8tes n\u2019ont pas pu \xEAtre affich\xE9es.")}</p>)}
            {i18n.tx(loading || authLoading ? <div className="cb-empty" role="status"><Loader2 aria-hidden="true" className="cb-spin" /><h3>{i18n.t("Chargement des rencontres")}</h3><p>{i18n.t("Les options disponibles appara\xEEtront ici.")}</p></div> : !filtered.length ? <div className="cb-empty"><Search aria-hidden="true" /><h3>{i18n.tx(eligible.length && confidenceFilter !== "all" ? "Aucun pronostic disponible dans cette tranche" : eligible.length ? "Aucune rencontre pour ces filtres" : "Aucune rencontre disponible actuellement")}</h3><p>{i18n.tx(eligible.length ? "Essaie une autre équipe ou élargis les filtres." : "Actualise plus tard pour retrouver les prochains marchés proposés.")}</p>{i18n.tx(eligible.length > 0 && <button type="button" className="cb-button cb-button--outline" onClick={() => {
                setSport("all");
                setCompetitionFilter("all");
                setDay("all");
                setQuery("");
                setConfidenceFilter("all");
              }}>{i18n.t("R\xE9initialiser les filtres")}</button>)}</div> : <><div className="cb-matches" key={confidenceFilter}>{i18n.tx(filtered.slice(0, limit).map((match, index) => {
              const pick = bestPicks.get(match.match_id);
              const band = confidenceOptions.slice(2).find(filter => pick?.estimated_win_probability >= filter.min && pick?.estimated_win_probability < filter.max);
              const previous = bestPicks.get(filtered[index - 1]?.match_id);
              const showCompetition = order === "competition" && (index===0 || competitionKey(match)!==competitionKey(filtered[index-1]));
              const showBand = order !== "competition" && confidenceFilter === "70+" && band &&
                !(previous?.estimated_win_probability >= band.min && previous?.estimated_win_probability < band.max);
              return <Fragment key={match.match_id}>
                {showCompetition && <h3 className="cb-competition-heading" data-testid="builder-competition-heading">{match.competition}{match.country ? ` · ${i18n.tx(match.country)}` : ""}</h3>}
                 {showBand && <h3 className="wp-confidence-band">{i18n.t(band.label)} <span>{band.count}</span></h3>}
                <MatchCard key={match.match_id} match={match} detailStatus={canPersist ? detailState[match.match_id] : null} preferredPick={confidenceFilter === "all" ? null : bestPicks.get(match.match_id)} expanded={expandedMatchId === match.match_id} onToggle={() => setExpandedMatchId(value => value === match.match_id ? null : match.match_id)} onPickToggle={togglePick} selectedKeys={selectedKeys} now={now} fresh={fresh} canStats={canPersist} stats={canPersist ? matchStats[match.match_id] : null} onStats={() => loadStats(match)} />
              </Fragment>;
            }))}</div><p className="cb-results-count">{i18n.rich("{{v0}} sur {{v1}} rencontres affich\xE9es", {
                  v0: i18n.tx(Math.min(limit, filtered.length)),
                  v1: i18n.tx(filtered.length)
                })}</p>{i18n.tx(limit < filtered.length && <button type="button" className="cb-button cb-button--outline cb-show-more" onClick={() => setLimit(value => value + 12)}>{i18n.t("Afficher les rencontres suivantes")}<Plus aria-hidden="true" /></button>)}</>)}
          </section>
          <aside className="cb-sidebar" aria-label={i18n.t("Ton ticket et tes sauvegardes")}>
            <section className="cb-ticket" id="builder-ticket" data-testid="builder-panel"><header><div><p className="cb-kicker">{i18n.t("02 \xB7 Ton ticket")}</p><h2>{i18n.t("Mon combin\xE9")}</h2><p>{i18n.tx(selectedPicks.length ? i18n.t("{{v0}} s\xE9lection{{v1}} \xB7 Cote {{v2}}", {
                      v0: selectedPicks.length,
                      v1: selectedPicks.length > 1 ? "s" : "",
                      v2: format(i18n, metrics.totalOdds)
                    }) : "Une sélection par rencontre")}</p></div><Trophy aria-hidden="true" /></header>
              {i18n.tx(mobile && <button type="button" className="cb-ticket-toggle" aria-expanded={ticketOpen} aria-controls="cb-ticket-content" onClick={() => setTicketOpen(value => !value)}>{i18n.tx(ticketOpen ? "Replier le ticket" : "Ouvrir mon ticket")}<ChevronDown aria-hidden="true" className={ticketOpen ? "cb-rotated" : ""} /></button>)}
              <div id="cb-ticket-content" hidden={mobile && !ticketOpen} className="cb-ticket-content">
                {i18n.tx(!selectedPicks.length ? <div className="cb-ticket-empty"><Plus aria-hidden="true" /><h3>{i18n.t("Ton ticket commence ici")}</h3><p>{i18n.t("Ajoute une option sur une rencontre. Tu peux remplacer ton choix sans ajouter deux paris sur le m\xEAme match.")}</p></div> : <>
                  <div className="cb-ticket-total"><span>{i18n.t("Cote cumul\xE9e")}</span><strong data-testid="builder-total-odds">{metrics.totalOdds === null ? probabilityWords(i18n)[1] : format(i18n, metrics.totalOdds)}</strong><p>{metrics.totalOdds === null ? probabilityWords(i18n)[2] : i18n.t("Produit des cotes des s\xE9lections du ticket.")}</p></div>
                  <dl className="cb-ticket-metrics"><div><dt>{fanCopy(i18n.language).average}</dt><dd>{i18n.tx(metrics.confidence === null ? "Non disponible" : `${format(i18n, metrics.confidence, 1)} %`)}</dd></div><div><dt>{i18n.t("Estimation sous hypothèse d’indépendance")}</dt><dd>{metrics.independenceEstimate == null ? "—" : `${format(i18n, metrics.independenceEstimate, 1)} %`}</dd></div><div><dt>{i18n.t("Sports repr\xE9sent\xE9s")}</dt><dd>{i18n.tx(metrics.sports)}</dd></div></dl><p className="cb-small-note">{i18n.t("La confiance moyenne ne repr\xE9sente pas la probabilit\xE9 que le combin\xE9 passe.")}</p>
                  <div className="cb-ticket-list" data-testid="builder-legs-list">{i18n.tx(selectedPicks.map((pick, index) => {
                      const outdated = !pick._available || dateValue(pick.commence_time) === null || dateValue(pick.commence_time) <= now;
                      return <div key={pick._key} className={`cb-ticket-leg${outdated ? " cb-ticket-leg--warning" : ""}`}><div className="cb-leg-number">{i18n.tx(index + 1)}</div><div><p>{pick.home_team} <span>{i18n.t("contre")}</span> {pick.away_team}</p><p>{i18n.bet(pick.market_label)} · <strong>{i18n.bet(pick.pick)}</strong></p><p>{i18n.rich("{{v0}} \xB7 Cote {{v1}}", {
                              v0: i18n.tx(dateLabel(i18n, pick.commence_time)),
                              v1: pick.analysis_only ? "—" : i18n.tx(format(i18n, pick.pick_odds))
                            })}</p>{winPercent(pick,i18n) && <p className="cb-estimated">{probabilityWords(i18n)[0]} · {winPercent(pick,i18n)}{pick.analysis_only && " · " + probabilityWords(i18n)[1]}</p>}{i18n.tx(pick.synthetic && <p className="cb-estimated">{i18n.t("March\xE9 estim\xE9 \xB7 cote \xE0 confirmer")}</p>)}{i18n.tx(pick._previous_odds !== null && <p className="cb-estimated">{i18n.rich("Cote actualis\xE9e : {{v0}} \u2192 {{v1}}", {
                              v0: i18n.tx(format(i18n, pick._previous_odds)),
                              v1: pick.analysis_only ? "—" : i18n.tx(format(i18n, pick.pick_odds))
                            })}</p>)}{i18n.tx(outdated && <p className="cb-leg-warning">{i18n.tx(pick._issue || "Rencontre commencée ou horaire à vérifier")}</p>)}</div><button type="button" className="cb-icon-button" onClick={() => setSelectedPicks(previous => previous.filter(item => item._key !== pick._key))} aria-label={i18n.tx(i18n.t("Retirer {{v0}} contre {{v1}}", {
                          v0: pick.home_team,
                          v1: pick.away_team
                        }))} data-testid={`builder-remove-${index}`}><Trash2 aria-hidden="true" /></button></div>;
                    }))}</div>
                  <button type="button" className="cb-clear" onClick={() => setSelectedPicks([])} data-testid="builder-clear-btn"><Trash2 aria-hidden="true" />{i18n.t("Vider le ticket")}</button>
                  <label className="cb-name" htmlFor="cb-name">{i18n.rich("Nom du ticket {{v0}}{{v1}}", {
                      v0: <span>{i18n.t("(facultatif)")}</span>,
                      v1: <input id="cb-name" maxLength={100} value={comboName} onChange={event => setComboName(event.target.value)} placeholder={i18n.t("Mon combiné du week-end")} data-testid="builder-name-input" />
                    })}</label>
                  {usable && metrics.totalOdds === null && <p className="cb-action-help">{probabilityWords(i18n)[3]}</p>}
                  {i18n.tx(!usable && <p className="cb-action-help">{i18n.t("Actualise le catalogue et retire ou remplace les s\xE9lections signal\xE9es pour enregistrer ou partager le ticket.")}</p>)}
                  {i18n.tx(canPersist ? <button type="button" className="cb-button cb-button--primary cb-wide" onClick={saveCombo} disabled={saving || !usable || metrics.totalOdds === null || fingerprint === lastSaved} data-testid="builder-save-btn">{i18n.tx(saving ? <Loader2 aria-hidden="true" className="cb-spin" /> : fingerprint === lastSaved ? <Check aria-hidden="true" /> : <Save aria-hidden="true" />)}{i18n.tx(saving ? "Enregistrement…" : fingerprint === lastSaved ? "Ticket enregistré" : "Enregistrer le ticket")}</button> : account && !isPaid && accessFresh ? <Link to="/app/abonnement" className="cb-button cb-button--primary cb-wide"><Lock aria-hidden="true" />{i18n.t("Enregistrer avec Pro")}</Link> : <button type="button" className="cb-button cb-button--outline cb-wide" onClick={loadCatalogue} disabled={refreshing}>{i18n.t("V\xE9rifier mon acc\xE8s")}<RefreshCw aria-hidden="true" /></button>)}
                  <div className="cb-share-actions"><button type="button" className="cb-button cb-button--outline" onClick={copyTicket} disabled={!usable} data-testid="builder-copy-btn"><Copy aria-hidden="true" />{i18n.t("Copier")}</button></div>
                  {usable && <TicketShare title={comboName.trim() || i18n.t("Mon ticket WNPulse")} odds={metrics.totalOdds} legs={selectedPicks}
                    message={ticketMessage(i18n, comboName, selectedPicks)} i18n={i18n}
                    isUsable={() => ticketUsable(selectedPicks, catalogueStamp.current, Date.now())} />}
                </>)}
                {i18n.tx(account && !isPaid && <div className="cb-free-note"><Lock aria-hidden="true" /><p>{i18n.t("Les options avec un cadenas demandent un abonnement. L\u2019enregistrement des tickets est r\xE9serv\xE9 aux abonn\xE9s.")}</p><Link to="/app/abonnement">{i18n.t("Voir les formules")}<ArrowRight aria-hidden="true" /></Link></div>)}
                {i18n.tx(notice && <p className="cb-notice" role="status">{i18n.tx(notice)}</p>)}
                {i18n.tx(manualCopy && usable && <div className="cb-manual-copy"><label htmlFor="cb-copy-text">{i18n.t("Texte du ticket")}</label><textarea id="cb-copy-text" readOnly value={manualCopy} onFocus={event => event.target.select()} /><button type="button" className="cb-button cb-button--outline" onClick={() => setManualCopy("")}>{i18n.t("Fermer")}<X aria-hidden="true" /></button></div>)}
              </div>
            </section>
            <section className="cb-saved" data-testid="builder-saved-list"><details className="cb-saved-drawer" open={!mobile}><summary><span>{i18n.t("Mes tickets enregistr\xE9s")}</span><ChevronDown aria-hidden="true" /></summary><div className="cb-saved-body"><div className="cb-saved-heading"><p>{i18n.t("Historique de tes tickets")}</p>{i18n.tx(isPaid && <button type="button" className="cb-icon-button" onClick={loadSaved} disabled={savedStatus === "loading"} aria-label={i18n.t("Actualiser les tickets enregistrés")}><RefreshCw aria-hidden="true" className={savedStatus === "loading" ? "cb-spin" : ""} /></button>)}</div>
              {i18n.tx(!account || !accessFresh ? <p>{i18n.t("Ton acc\xE8s est en cours de v\xE9rification.")}</p> : !isPaid ? <p>{i18n.t("Retrouve tes tickets enregistr\xE9s avec un abonnement.")}</p> : <>
                {i18n.tx(savedStatus === "loading" && <p role="status">{i18n.t("Chargement des sauvegardes\u2026")}</p>)}{i18n.tx(savedError && <p role="alert">{i18n.tx(savedError)}</p>)}
                {i18n.tx(savedStatus === "ready" && !savedCombos.length && <p>{i18n.t("Aucun ticket enregistr\xE9 pour le moment.")}</p>)}
                {i18n.tx(savedCombos.map(combo => <div key={combo.id} className="cb-saved-item"><details><summary><span><strong>{i18n.tx(combo.name)}</strong><span>{i18n.rich("Cote {{v0}} \xB7 {{v1}} s\xE9lection{{v2}}", {
                                v0: i18n.tx(format(i18n, combo.total_odds)),
                                v1: i18n.tx(combo.num_legs ?? "—"),
                                v2: i18n.tx(combo.num_legs > 1 ? "s" : "")
                              })}</span><span>{i18n.tx(dateLabel(i18n, combo.created_at))}</span></span><ChevronDown aria-hidden="true" /></summary><div className="cb-saved-legs">{i18n.tx(combo.legs.length ? combo.legs.map((leg, index) => <p key={index}><strong>{i18n.rich("{{v0}} contre {{v1}}", {
                                v0: i18n.tx(string(leg.home_team, "Équipe à confirmer")),
                                v1: i18n.tx(string(leg.away_team, "Équipe à confirmer"))
                              })}</strong><span>{i18n.rich("{{v0}} \xB7 Cote {{v1}}", {
                                v0: i18n.bet(string(leg.pick, "Sélection non communiquée")),
                                v1: i18n.tx(format(i18n, price(leg.pick_odds)))
                              })}</span></p>) : <p>{i18n.t("Le d\xE9tail de ce ticket n\u2019est pas disponible.")}</p>)}<p>{i18n.t("Ticket archiv\xE9 : les horaires et cotes ne sont pas actualis\xE9s ici.")}</p></div></details><button type="button" className="cb-icon-button" disabled={deleting.includes(combo.id)} onClick={() => deleteSaved(combo.id)} aria-label={i18n.tx(i18n.t("Supprimer le ticket {{v0}}", {
                        v0: combo.name
                      }))} data-testid={`saved-delete-${combo.id}`}>{i18n.tx(deleting.includes(combo.id) ? <Loader2 aria-hidden="true" className="cb-spin" /> : <Trash2 aria-hidden="true" />)}</button></div>))}
              </>)}
              </div></details>
            </section>
          </aside>
        </div>
      </>)}
    </div>
  </AppLayout>;
}
function RiskLabel({
  value
}) {
  const i18n = usePageLanguage();
  if (!value) return null;
  const label = normalize(value),
    kind = /risqu|risky/.test(label) ? "risky" : /modere|value/.test(label) ? "moderate" : /safe|sur/.test(label) ? "safe" : "neutral";
  const labels = {
    safe: "Prudent",
    value: "Modéré",
    risky: "Risqué"
  };
  return <span className={`cb-risk cb-risk--${kind}`}>{i18n.tx(labels[value] || value)}</span>;
}
function MatchCard({
  match,
  preferredPick,
  detailStatus,
  expanded,
  onToggle,
  onPickToggle,
  selectedKeys,
  now,
  fresh,
  canStats,
  stats,
  onStats
}) {
  const i18n = usePageLanguage();
  const [group, setGroup] = useState("all"),
    [visible, setVisible] = useState(6),
    [statsOpen, setStatsOpen] = useState(false);
  const available = match.picks.filter(pick => selectable(match, pick, now));
  const primary = preferredPick || available[0],
    selected = match.picks.find(pick => selectedKeys.has(pick._key));
  const options = match.picks.filter(pick => group === "all" || marketGroup(pick) === group);
  const selectedPrimary = primary && selectedKeys.has(primary._key);
  return <article className={`cb-match${selected ? " cb-match--selected" : ""}`} data-testid={`builder-match-${match.match_id}`}>
    <button type="button" className="cb-match-header" onClick={onToggle} aria-expanded={expanded} aria-controls={`cb-markets-${encodeURIComponent(match.match_id)}`}>
      <span className="cb-match-competition"><span>{i18n.tx(match.competition)}</span>{i18n.tx(match.country && <span className="cb-country">{i18n.tx(match.country)}</span>)}</span>
      <span className="cb-match-date"><CalendarDays aria-hidden="true" />{i18n.tx(dateLabel(i18n, match.commence_time))}</span>
      <span className="cb-team-pair"><strong>{i18n.tx(match.home_team || "Équipe à confirmer")}</strong><span>{i18n.t("contre")}</span><strong>{i18n.tx(match.away_team || "Équipe à confirmer")}</strong></span>
      <span className="cb-market-count"><span>{i18n.rich("{{v0}} option{{v1}} s\xE9lectionnable{{v2}} \xB7 {{v3}} propos\xE9e{{v4}}", {
            v0: i18n.tx(available.length),
            v1: i18n.tx(available.length > 1 ? "s" : ""),
            v2: i18n.tx(available.length > 1 ? "s" : ""),
            v3: i18n.tx(match.picks.length),
            v4: i18n.tx(match.picks.length > 1 ? "s" : "")
          })}</span><span>{i18n.tx(expanded ? "Replier" : "Voir les marchés")}<ChevronDown aria-hidden="true" className={expanded ? "cb-rotated" : ""} /></span></span>
    </button>
    {i18n.tx(primary ? <div className="cb-primary"><div><span className="cb-label">{i18n.rich("Choix propos\xE9 \xB7 {{v0}}", {
            v0: i18n.bet(primary.market_label)
          })}</span><strong>{i18n.bet(primary.pick)}</strong><div><span>{primary.analysis_only ? probabilityWords(i18n)[1] : i18n.rich("Cote {{v0}}", {v0:format(i18n,primary.pick_odds)})}</span>
            <span>{probabilityWords(i18n)[0]} · {winPercent(primary,i18n) || "—"}</span></div>{i18n.tx(primary.synthetic && <span className="cb-estimated">{i18n.t("March\xE9 estim\xE9 \xB7 cote \xE0 confirmer")}</span>)}</div><button type="button" className={`cb-button ${selectedPrimary ? "cb-button--selected" : "cb-button--primary"}`} disabled={!fresh} aria-pressed={Boolean(selectedPrimary)} data-feedback="confirm" onClick={() => onPickToggle(match, primary)} data-testid={`builder-quick-${match.match_id}`}>{i18n.tx(selectedPrimary ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />)}{i18n.tx(selectedPrimary ? "Retirer" : "Ajouter")}</button></div> : <div className="cb-no-pick"><Lock aria-hidden="true" /><p>{i18n.tx(match.picks.some(pick => pick.locked) ? "Des marchés de cette rencontre sont réservés aux abonnés." : "Aucune option avec une cote et un horaire disponibles.")}</p>{i18n.tx(match.picks.some(pick => pick.locked) && <Link to="/app/abonnement">{i18n.t("Voir les formules")}<ArrowRight aria-hidden="true" /></Link>)}</div>)}
    {i18n.tx(selected && selected._key !== primary?._key && <p className="cb-other-selected"><Check aria-hidden="true" />{i18n.t("Une autre option de cette rencontre est dans ton ticket.")}</p>)}
    {i18n.tx(expanded && <div className="cb-expanded" id={`cb-markets-${encodeURIComponent(match.match_id)}`}>
      {detailStatus==="loading" && <p role="status" className="cb-small-note"><Loader2 className="cb-spin inline" aria-hidden="true" /> {probabilityWords(i18n)[0]}…</p>}
      {detailStatus==="error" && <Link className="cb-small-note" to={`/app/match/${encodeURIComponent(match.match_id)}`}>{i18n.t("Voir la fiche du match")} ↗</Link>}
      <div className="cb-market-filters" aria-label={i18n.tx(i18n.t("Filtrer les march\xE9s de {{v0}}", {
        v0: match.home_team
      }))}><SlidersHorizontal aria-hidden="true" />{i18n.tx(Object.entries(GROUPS).filter(([key]) => key === "all" || match.picks.some(pick => marketGroup(pick) === key)).map(([key, label]) => <button type="button" key={key} aria-pressed={group === key} onClick={() => {
          setGroup(key);
          setVisible(6);
        }}>{i18n.tx(label)}</button>))}</div>
      <p className="cb-small-note">{i18n.t("Un seul choix par rencontre : ajouter une autre option remplace la pr\xE9c\xE9dente.")}</p>
      <div className="cb-option-grid">{i18n.tx(options.slice(0, group === "all" ? visible : options.length).map((pick, index) => {
          const picked = selectedKeys.has(pick._key),
            allowed = selectable(match, pick, now),
            disabled = !allowed || !fresh;
          return <div className={`cb-option${picked ? " cb-option--selected" : ""}${pick.locked ? " cb-option--locked" : ""}`} key={pick._key}>
          <button type="button" className="cb-option-select" disabled={disabled} aria-pressed={picked} data-feedback="confirm" onClick={() => onPickToggle(match, pick)} data-testid={`builder-pick-${match.match_id}-${pick.market}-${index}`}>
            <span className="cb-option-market">{i18n.bet(pick.market_label)}{i18n.tx(pick.locked ? <Lock aria-hidden="true" /> : picked ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />)}</span>
            <strong className="cb-option-pick">{i18n.tx(pick.locked ? "Sélection réservée" : pick.pick || "Sélection non communiquée")}</strong>
            <span className="cb-option-metrics">
              <span>{pick.locked ? "—" : pick.analysis_only ? probabilityWords(i18n)[1] : i18n.rich("Cote {{v0}}", {v0:format(i18n,pick.pick_odds)})}</span>
              {!pick.locked && <span>{probabilityWords(i18n)[0]} · <b>{winPercent(pick,i18n) || "—"}</b></span>}
            </span>
            {i18n.tx(!pick.locked && !pick.analysis_only && <RiskLabel value={pick.label} />)}{i18n.tx(pick.synthetic && <span className="cb-estimated">{i18n.t("March\xE9 estim\xE9 \xB7 cote \xE0 confirmer")}</span>)}
          </button>
          {i18n.tx(!pick.locked && pick.pick && <details className="cb-pick-explanation"><summary>{i18n.t("Comprendre ce march\xE9")}<ChevronDown aria-hidden="true" /></summary><p>{i18n.tx(explainMarket(i18n, pick))}</p></details>)}
        </div>;
        }))}</div>
      {i18n.tx(group === "all" && visible < options.length && <button type="button" className="cb-button cb-button--outline cb-wide" onClick={() => setVisible(value => value + 8)}>{i18n.rich("Afficher plus de march\xE9s ({{v0}})", {
          v0: i18n.tx(options.length - visible)
        })}<Plus aria-hidden="true" /></button>)}
      {i18n.tx(match.picks.some(pick => pick.locked) && <Link className="cb-unlock-link" to="/app/abonnement"><Lock aria-hidden="true" />{i18n.t("D\xE9bloquer les march\xE9s r\xE9serv\xE9s")}<ArrowRight aria-hidden="true" /></Link>)}
      <div className="cb-stats-block"><button type="button" className="cb-stats-toggle" aria-expanded={statsOpen} onClick={() => {
          setStatsOpen(value => !value);
          if (!statsOpen && canStats) onStats();
        }}><BarChart3 aria-hidden="true" />{i18n.t("Rep\xE8res de march\xE9")}<ChevronDown aria-hidden="true" className={statsOpen ? "cb-rotated" : ""} /></button>
        {i18n.tx(statsOpen && <div className="cb-stats-content">{i18n.tx(!canStats ? <p>{i18n.rich("Les rep\xE8res suppl\xE9mentaires demandent un acc\xE8s abonn\xE9 v\xE9rifi\xE9. {{v0}}", {
              v0: <Link to="/app/abonnement">{i18n.t("Voir les formules")}</Link>
            })}</p> : !stats || stats.status === "loading" ? <p role="status">{i18n.t("Chargement des rep\xE8res\u2026")}</p> : stats.status === "error" ? <div><p role="alert">{i18n.tx(stats.error)}</p><button type="button" className="cb-button cb-button--outline" onClick={onStats}>{i18n.t("R\xE9essayer")}</button></div> : stats.values.length ? <><p>{i18n.t("Estimations de march\xE9 disponibles pour cette rencontre. Les donn\xE9es insuffisantes ne sont pas affich\xE9es.")}</p><dl>{i18n.tx(stats.values.map(item => <div key={item.label}><dt>{i18n.tx(item.label)}</dt><dd>{i18n.tx(format(i18n, item.value, 1))} %</dd></div>))}</dl></> : <p>{i18n.t("Les rep\xE8res ne sont pas renseign\xE9s pour cette rencontre.")}</p>)}</div>)}
      </div>
      <Link className="cb-match-link" to={`/app/match/${encodeURIComponent(match.match_id)}`}>{i18n.t("Ouvrir la fiche de la rencontre")}<ArrowRight aria-hidden="true" /></Link>
    </div>)}
  </article>;
}

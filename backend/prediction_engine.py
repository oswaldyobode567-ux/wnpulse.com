"""
WNPulse Prediction Engine v8.7 — probability-first primary choice — double chance and prospective comparison
- Preserve every fixture in analyze_all; quality ranking never filters the cache.
- Use all unique quoted operators, with exact quote provenance.
- Compare identical lines; distinguish overlapping outcomes and refunded bets.
- Statistical football/tennis/basketball challengers remain observational.
- No same-event combo without a provider-priced joint market.
"""
from typing import Dict, List, Optional, Tuple
import statistics
from datetime import datetime, timezone, timedelta
import hashlib

from stats_service import lookup_real_stats

# ─── Bookmakers Afrique de l'Ouest ───────────────────────────────────────────
WEST_AFRICA_BOOKMAKERS = {
    "onexbet", "1xbet", "betway", "melbet", "pmu", "sportybet"
}
BOOKMAKER_PRIORITY = ["1xbet", "onexbet", "betway", "melbet", "pmu", "sportybet"]

# ─── Seuils qualité ───────────────────────────────────────────────────────────
MIN_ODDS = 1.15          # Redescendu a 1.15 sur demande explicite (volume/attractivite prioritaires sur le ROI mesure ; decision assumee malgre le ROI negatif observe sur cette plage dans le track record reel)
MAX_ODDS = 8.00          # Cote maximum pour picks principaux
MIN_CONFIDENCE = 60.0    # Seuil minimum de score pour publication
MIN_EDGE = 1.0           # Edge affiche/tri; le filtre Value Bets reste distinct
MIN_BOOKMAKERS = 1       # Minimum pour analyser un marche disponible
MIN_BOOKMAKERS_STRONG = 2     # minimum pour une recommandation forte
MODEL_VERSION = "8.6"
CALIBRATION_MIN_SAMPLE = 30

# ─── Seuils de label et ciblage de "bonnes cotes" ────────────────────────────
# Recalibres pour donner davantage de picks "safe" a MIN_ODDS=1.15 (avant,
# 75/65 etait pense pour une distribution de cotes plus hautes). Un pick
# reste "safe" seulement si sa confiance est reellement elevee — ce n'est
# pas un abaissement artificiel de l'exigence, juste un ajustement coherent
# avec le nouveau MIN_ODDS.
SAFE_THRESHOLD = 70.0
VALUE_THRESHOLD = 60.0

# Plage de cotes jugee "interessante" (ni symbolique ni exageree) : parmi
# plusieurs marches surs pour le meme match, celui dont la cote tombe dans
# cette fourchette est prefere au marche le plus sur mais le moins payant
# (ex: favori ecrasant a 1.15) — objectif : moins de "petites cotes sans
# interet" affichees comme pick principal quand une alternative fiable et
# mieux payee existe pour le meme match.
GOOD_ODDS_MIN = 1.50
GOOD_ODDS_MAX = 4.00

MAX_PICKS_PER_DAY = 15
MAX_PICKS_PER_MATCH = 3

# Cible pour les picks combinés (quand la cote simple est trop basse)
COMBO_TARGET_MIN_ODDS = 1.50   # En dessous de ça, on tente de combiner
COMBO_MIN_CONFIDENCE = 70.0    # Seuil légèrement plus souple pour le 2ème pick du combo


def _bookmaker_allowed(bm: Dict) -> bool:
    key = (bm.get("key") or "").lower()
    title = (bm.get("title") or "").lower().replace(" ", "")
    if key in WEST_AFRICA_BOOKMAKERS:
        return True
    for wa in WEST_AFRICA_BOOKMAKERS:
        if wa in title:
            return True
    return False


def _filtered_bookmakers(match: Dict) -> List[Dict]:
    """All unique available operators; quote provenance never depends on priority."""
    seen = set()
    books = []
    for book in match.get("bookmakers", []) or []:
        if not isinstance(book, dict):
            continue
        identity = str(book.get("key") or book.get("title") or "").strip().casefold()
        if not identity or identity in seen:
            continue
        seen.add(identity)
        books.append(book)
    return books


def _get_best_bookmaker_title(bookmakers: List[Dict]) -> str:
    if not bookmakers:
        return "1xBet"
    return bookmakers[0].get("title") or "1xBet"


# ─── Labels français ──────────────────────────────────────────────────────────

MARKET_LABELS_FR = {
    "h2h": "Vainqueur (1X2)",
    "totals": "Total buts/points",
    "spreads": "Handicap",
    "btts": "Les 2 équipes marquent",
    "draw_no_bet": "Match nul remboursé",
    "double_chance": "Double chance",
    "h2h_h1": "Vainqueur 1ère mi-temps",
    "totals_h1": "Total buts 1ère mi-temps",
    "totals_h2": "Total buts 2ème mi-temps",
    "team_totals": "Total d'une équipe",
    "syn_btts": "Les 2 équipes marquent (IA)",
    "syn_over_25": "Plus de 2.5 buts (IA)",
    "syn_over_15": "Plus de 1.5 buts (IA)",
    "syn_over_05_h1": "But en 1ère mi-temps (IA)",
    "syn_under_15_h2": "Moins de 1.5 buts 2ème MT (IA)",
    "syn_double_chance": "Double chance (IA)",
    "syn_draw_no_bet": "Match nul remboursé (IA)",
    "syn_clean_sheet_home": "Domicile sans encaisser (IA)",
    "syn_clean_sheet_away": "Extérieur sans encaisser (IA)",
    "syn_cards_over_35": "Plus de 3.5 cartons (IA)",
    "syn_cards_over_45": "Plus de 4.5 cartons (IA)",
    "syn_corners_over_95": "Plus de 9.5 corners (IA)",
    "syn_corners_over_105": "Plus de 10.5 corners (IA)",
    "syn_first_to_score_home": "1ère équipe à marquer (IA)",
    "syn_first_to_score_away": "1ère équipe à marquer (IA)",
    "syn_nba_over": "Plus de points NBA (IA)",
    "syn_nba_spread": "Handicap NBA (IA)",
    "syn_hockey_over": "Plus de buts Hockey (IA)",
    "syn_tennis_under_sets": "Victoire en 2 sets (IA)",
    "combo": "Combiné (IA)",
}


def _label_for_market(market_key: str) -> str:
    return MARKET_LABELS_FR.get(market_key, market_key.upper().replace("_", " "))


def _outcome_label_fr(market_key: str, outcome_name: str,
                       point: Optional[float] = None) -> str:
    if market_key in ("h2h", "h2h_h1"):
        if outcome_name == "Draw":
            return "Match nul"
        return outcome_name
    if market_key in ("totals", "totals_h1", "totals_h2", "team_totals"):
        side = "Plus de" if outcome_name.lower() == "over" else "Moins de"
        return f"{side} {point} buts" if point is not None else outcome_name
    if market_key == "spreads":
        sign = "+" if (point is not None and point >= 0) else ""
        return f"{outcome_name} ({sign}{point})"
    if market_key == "btts":
        return "Oui — Les 2 équipes marquent" if outcome_name.lower() in ("yes", "oui") \
               else "Non — Au moins 1 équipe ne marque pas"
    if market_key == "draw_no_bet":
        return f"{outcome_name} (remboursé si nul)"
    if market_key == "double_chance":
        labels = {"1X": "Victoire domicile ou Nul", "X2": "Nul ou Victoire extérieure",
                  "12": "Victoire domicile ou extérieure"}
        return labels.get(outcome_name, outcome_name)
    return outcome_name


# ─── Système anti-contradiction ───────────────────────────────────────────────

FORBIDDEN_COMBINATIONS = [
    ("victoire", "moins de 0.5"),
    ("moins de 0.5", "victoire"),
    ("les 2 équipes marquent", "sans encaisser"),
    ("oui — les 2", "domicile sans encaisser"),
    ("oui — les 2", "extérieur sans encaisser"),
    ("moins de 1.5 buts", "oui — les 2"),
    ("moins de 1.5", "les 2 équipes marquent"),
    ("plus de 3.5 buts", "non — au moins 1"),
    ("plus de 3.5 buts", "btts non"),
    ("match nul remboursé", "victoire extérieure"),
    ("double chance 1x", "victoire extérieure"),
    ("sans encaisser", "plus de 2.5 buts"),
    ("moins de 0.5 buts", "but en 1ère"),
]


def _are_contradictory(pick_a: str, pick_b: str) -> bool:
    a = (pick_a or "").lower()
    b = (pick_b or "").lower()
    for kw_a, kw_b in FORBIDDEN_COMBINATIONS:
        if kw_a in a and kw_b in b:
            return True
        if kw_a in b and kw_b in a:
            return True
    return False


def _validate_picks_compatibility(picks: List[Dict]) -> List[Dict]:
    if len(picks) <= 1:
        return picks
    valid = [picks[0]]
    for pick in picks[1:]:
        contradicts = False
        for existing in valid:
            if _are_contradictory(pick.get("pick", ""), existing.get("pick", "")):
                contradicts = True
                break
        if not contradicts:
            valid.append(pick)
    return valid[:MAX_PICKS_PER_MATCH]


# ─── Ajustement base sur les vraies stats (football-data.org) ───────────────

def _form_win_rate(form: str) -> Optional[float]:
    """Taux de victoire pondere (W=1, D=0.5, L=0) sur une chaine de forme
    reelle du type 'WWDLW'. None si aucune donnee."""
    if not form:
        return None
    wins = form.count("W")
    draws = form.count("D")
    return (wins + 0.5 * draws) / len(form)


def _real_stats_confidence_delta(real_stats: Optional[Dict], pick: str,
                                  home: str, away: str) -> float:
    """
    Calcule un ajustement de confiance (-6 a +6 points) base sur la VRAIE
    forme recente et le VRAI historique H2H (football-data.org), uniquement
    quand ces donnees existent reellement pour ce match — sinon retourne 0
    et le pick garde exactement sa confiance basee sur les cotes, comme
    avant. Volontairement plafonne et modeste : c'est un ajustement du
    raisonnement, pas un remplacement du calcul principal base sur les cotes
    des bookmakers, qui reste la source de verite pour la cote elle-meme.
    """
    if not real_stats:
        return 0.0

    delta = 0.0
    pick_l = (pick or "").lower()
    home_l, away_l = home.lower(), away.lower()
    favors_home = home_l in pick_l and away_l not in pick_l
    favors_away = away_l in pick_l and home_l not in pick_l

    if favors_home or favors_away:
        wr_home = _form_win_rate(real_stats.get("form_home") or "")
        wr_away = _form_win_rate(real_stats.get("form_away") or "")
        if wr_home is not None and wr_away is not None:
            form_gap = wr_home - wr_away  # positif si domicile en meilleure forme
            delta += form_gap * 8 if favors_home else -form_gap * 8

        h2h = real_stats.get("h2h")
        if h2h and h2h.get("matches_found", 0) >= 3:
            total = h2h["home_wins"] + h2h["draws"] + h2h["away_wins"]
            if total > 0:
                h2h_home_rate = h2h["home_wins"] / total
                h2h_away_rate = h2h["away_wins"] / total
                gap = h2h_home_rate - h2h_away_rate
                delta += gap * 6 if favors_home else -gap * 6

    return max(-6.0, min(6.0, delta))


# ─── Calcul probabilités ─────────────────────────────────────────────────────

def _implied_probs(outcomes: List[Dict]) -> Dict[str, float]:
    raw = {o["name"]: 1.0 / float(o["price"]) for o in outcomes if o.get("price")}
    total = sum(raw.values())
    if total == 0:
        return {}
    return {k: v / total for k, v in raw.items()}


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, float(value)))


def _stability_score(consensus_probs: Dict[Tuple[str, Optional[float]], List[float]],
                     pick_key: Tuple[str, Optional[float]]) -> float:
    """Mesure la stabilité inter-bookmakers de la probabilité retenue."""
    values = consensus_probs.get(pick_key, [])
    if not values:
        return 0.0
    if len(values) == 1:
        return 50.0
    stdev = statistics.pstdev(values)
    # 0% d'écart -> 100 ; 10 points ou plus -> 0.
    return _clamp(100.0 - (stdev * 100.0 * 10.0))


def _wp_score(probability: float, stability: float, edge: float,
              num_books: int, synthetic: bool = False) -> float:
    """Score WNPulse v8 séparant probabilité, stabilité et value.

    Ce score n'est PAS une probabilité de victoire. Il sert à classer les
    picks. La probabilité brute reste exposée séparément dans model_probability.
    """
    prob_score = _clamp(probability * 100.0)
    edge_score = _clamp(50.0 + edge * 5.0)  # 0% edge=50, +10%=100
    book_score = _clamp(50.0 + max(0, num_books - 1) * 12.5)
    score = (prob_score * 0.55) + (stability * 0.20) + (edge_score * 0.15) + (book_score * 0.10)
    if synthetic:
        score -= 7.0  # estimation IA : moins de certitude qu'un marché réellement coté
    return round(_clamp(score), 1)


def _dc_outcome_code(name,home,away):
    """Canonicalize only explicit equivalent labels; never infer an unknown side."""
    import re
    clean=lambda value:re.sub(r'\s+',' ',str(value or '').strip()).casefold()
    value=clean(name)
    codes={'1x':'1X','x1':'1X','x2':'X2','2x':'X2','12':'12','21':'12',
        '1/x':'1X','x/1':'1X','x/2':'X2','2/x':'X2','1/2':'12','2/1':'12'}
    if value in codes:return codes[value]
    for code,left,right in [('1X',home,'Draw'),('X2','Draw',away),('12',home,away),
        ('1X','Home','Draw'),('X2','Draw','Away'),('12','Home','Away')]:
        if not left or not right:continue
        for separator in (' or ',' / ','/',' ou '):
            if value in (clean(str(left)+separator+str(right)),clean(str(right)+separator+str(left))):return code
    return None


# Equivalent full-time lines only. Periods, corners and cards are NOT goals.
_MARKET_ALIASES={'alternate_totals':'totals','alternate_spreads':'spreads',
    'alternate_team_totals':'team_totals'}
_SUPPORTED_QUOTED_MARKETS=('h2h','totals','spreads','btts','draw_no_bet',
    'double_chance','team_totals','h2h_h1','totals_h1','totals_h2')


def _canonical_market_key(key):
    return _MARKET_ALIASES.get(key,key)


def _quoted_market_candidates(market_key, bookmakers, home, away, sport_key=None):
    """Compare identical lines only. Overlapping DC outcomes use same-book 1X2 or all three DC quotes.
    Never normalize overlapping outcomes to sum to one.

    DNB probabilities are conditional on no draw. EV includes the refund mass
    only when this bookmaker also supplies a complete 1X2 reference.
    """
    import math
    market_key=_canonical_market_key(market_key)
    if market_key not in _SUPPORTED_QUOTED_MARKETS:return []
    groups = {}
    for book in bookmakers:
        book_id = str(book.get("key") or book.get("title") or "").casefold()
        h2h = {}
        for market in book.get("markets", []) or []:
            if market.get("key") == "h2h":
                quotes = {o.get("name"): _hybrid_number(o.get("price"))
                          for o in market.get("outcomes", []) or []}
                if set(quotes) == {home, away, "Draw"} and all(v and v > 1 for v in quotes.values()):
                    margin = sum(1/v for v in quotes.values())
                    h2h = {k: (1/v)/margin for k, v in quotes.items()}
                    break
        for market in book.get("markets", []) or []:
            if _canonical_market_key(market.get("key")) != market_key:
                continue
            lines = {}
            if market_key == "double_chance" and any(_dc_outcome_code(o.get("name"),home,away) is None for o in market.get("outcomes",[]) or []):
                continue
            for outcome in market.get("outcomes", []) or []:
                price = _hybrid_number(outcome.get("price"))
                point = _hybrid_number(outcome.get("point"))
                name = outcome.get("name")
                if market_key == "double_chance":name=_dc_outcome_code(name,home,away)
                description = outcome.get("description") if market_key == "team_totals" else None
                if not name or price is None or price <= 1:
                    continue
                if market_key in ("totals", "totals_h1", "totals_h2", "spreads", "team_totals") and point is None:
                    continue
                # Handicap opposing sides have opposite points but one shared line.
                line = (point if name == home else -point) if market_key == "spreads" else point
                lines.setdefault((line, description), []).append((name, point, price))
            for (line, description), quotes in lines.items():
                names = {q[0] for q in quotes}
                expected = None
                if market_key in ("totals","totals_h1","totals_h2","team_totals"):
                    expected={"Over","Under"}
                elif market_key == "btts":
                    expected={"Yes","No"}
                elif market_key in ("spreads","draw_no_bet"):
                    expected={home,away}
                if len(names) != len(quotes) or (expected is not None and names != expected):
                    continue
                if market_key == "double_chance" and (not names or not names <= {"1X", "X2", "12"}):
                    continue
                if market_key in ("h2h", "h2h_h1") and names not in ({home, away}, {home, away, "Draw"}):
                    continue
                if market_key == "team_totals" and description not in (home, away):
                    continue
                if market_key == "spreads" and abs(sum(q[1] for q in quotes)) > 1e-8:
                    continue
                margin = sum(1/q[2] for q in quotes)
                for name, point, price in quotes:
                    push = None
                    basis = "unconditional"
                    if market_key == "double_chance":
                        if h2h:
                            coverage = {"1X": (home, "Draw"), "X2": ("Draw", away), "12": (home, away)}[name]
                            probability = sum(h2h[n] for n in coverage)
                        elif names == {"1X", "X2", "12"}:
                            # Each 1X2 outcome is covered twice. This is a market
                            # estimate under proportional margin, not an independent model.
                            dc = {n: 2*(1/p)/margin for n, _, p in quotes}
                            if any(not 0 < v < 1 for v in dc.values()):
                                continue
                            probability = dc[name]
                        else:
                            continue  # incomplete quotes with no baseline: no invented probability
                    else:
                        probability = (1/price)/margin
                        if market_key == "draw_no_bet":
                            basis = "conditional_on_no_draw"
                            push = h2h.get("Draw")
                        elif point is not None and point % 1 == 0:
                            basis = "conditional_on_no_push"
                        elif point is not None and point % 1 not in (0, .5):
                            # Quarter lines involve split stakes, not a binary event.
                            continue
                    key = (name, point, description)
                    entry = groups.setdefault(key, {"probs": {}, "best": None, "push": {}, "basis": basis})
                    entry["probs"][book_id] = probability
                    if push is not None:
                        entry["push"][book_id] = push
                    if entry["best"] is None or price > entry["best"][0]:
                        entry["best"] = (price, book.get("title") or book_id)
    result = []
    for (name, point, description), entry in groups.items():
        odds, title = entry["best"]
        if not MIN_ODDS <= odds <= MAX_ODDS:
            continue
        values = list(entry["probs"].values())
        probability = statistics.median(values)
        confidence = probability * 100
        edge = (probability - 1/odds)*100
        stability = 50. if len(values) == 1 else _clamp(100-statistics.pstdev(values)*1000)
        count = len(values)
        score = _wp_score(probability, stability, edge, count)
        pick = _outcome_label_fr(market_key, name, point)
        if market_key in ('totals','team_totals','totals_h1','totals_h2') and str(sport_key or '').startswith(('basketball_','baseball_','americanfootball_')):
            pick=pick.replace(' buts',' points')
        if description:
            pick = f"{description} — {pick}"
        push = statistics.median(entry["push"].values()) if entry["push"] else None
        expected_return = probability*odds-1
        if entry["basis"] == "conditional_on_no_draw":
            expected_return = (1-push)*expected_return if push is not None else None
        elif entry["basis"] == "conditional_on_no_push":
            expected_return = None
        result.append({"market": market_key, "sport_key": sport_key, "market_label": _label_for_market(market_key),
            "pick": pick, "pick_raw": name, "pick_point": point, "team": description,
            "pick_odds": round(odds, 2), "best_bookmaker": title,
            "confidence": round(confidence, 1), "model_probability": round(confidence, 1),
            "estimated_win_probability": round(confidence, 1) if entry["basis"] == "unconditional" else None,
            "probability_basis": entry["basis"], "push_probability": round(push*100, 2) if push is not None else None,
            "probability_source": "bookmaker_consensus", "probability_validated": False,
            "stability_score": round(stability, 1), "dominance_score": 0,
            "selection_score": score, "wp_score": score,
            "label": "safe" if confidence >= SAFE_THRESHOLD else "value" if confidence >= VALUE_THRESHOLD else "risky",
            "edge": round(edge, 2), "expected_return": round(expected_return, 4) if expected_return is not None else None,
            "num_books": count, "source": "bookmaker", "synthetic": False,
            "strong_candidate": count >= MIN_BOOKMAKERS_STRONG and confidence >= SAFE_THRESHOLD})
    return result


def _analyze_market(market_key: str, bookmakers: List[Dict], home: str, away: str,
                    min_conf=None, min_edge=None) -> Optional[Dict]:
    minimum = MIN_CONFIDENCE if min_conf is None else min_conf
    candidates = [p for p in _quoted_market_candidates(market_key, bookmakers, home, away)
                  if p["confidence"] >= minimum]
    return max(candidates, key=_market_sort_key) if candidates else None


# ─── H2H probabilities ───────────────────────────────────────────────────────

def _h2h_probs(bookmakers: List[Dict], home: str, away: str) -> Optional[Dict[str, float]]:
    per_outcome: Dict[str, List[float]] = {}
    for bm in bookmakers:
        for m in bm.get("markets", []):
            if m.get("key") != "h2h":
                continue
            ip = _implied_probs(m.get("outcomes", []))
            for n, p in ip.items():
                per_outcome.setdefault(n, []).append(p)
    if not per_outcome:
        return None
    return {k: statistics.mean(v) for k, v in per_outcome.items()}


# ─── Marchés synthétiques (dérivés des cotes h2h) ────────────────────────────

def _synthetic_markets(bookmakers: List[Dict], home: str, away: str,
                        sport_key: str) -> List[Dict]:
    """Desactive volontairement les marches synthetiques.

    Ancien comportement : fabrication de probabilites/cotes Over, BTTS,
    corners, cartons, etc. a partir du seul 1X2. Ces marches pouvaient donner
    l'impression que le moteur avait observe une vraie cote alors qu'elle
    etait calculee par une formule. Une analyse WNPulse ne peut proposer qu'un
    marche reellement fourni par les bookmakers.
    """
    return []


# ─── Picks combinés


# ─── Deep reasoning ──────────────────────────────────────────────────────────

def _deep_reasoning(match: Dict, home: str, away: str,
                     probs: Dict[str, float], real_stats: Optional[Dict] = None) -> Dict:
    """Retourne uniquement des donnees reelles disponibles.

    L'ancienne version fabriquait deterministiquement forme, H2H, xG,
    absences, arbitre et meteo quand les donnees reelles manquaient. Cela
    pouvait donner l'illusion d'une analyse specifique au match alors que ces
    informations n'etaient pas observees. Cette version ne fabrique plus rien.
    """
    stats = real_stats or {}
    real_data_used = bool(stats.get("real_data_used")) and not bool(stats.get("estimated_ai"))

    h2h = stats.get("h2h") if real_data_used else None
    form_home = stats.get("form_home") if real_data_used else None
    form_away = stats.get("form_away") if real_data_used else None

    summary_parts = []
    if probs:
        top = max(probs.items(), key=lambda kv: kv[1])
        summary_parts.append(
            f"Consensus bookmaker : {top[0]} autour de {top[1] * 100:.1f}%"
        )
    if form_home or form_away:
        summary_parts.append(
            f"Forme reelle disponible : {home} {form_home or 'N/D'} / "
            f"{away} {form_away or 'N/D'}"
        )
    if h2h and h2h.get("matches_found", 0) > 0:
        summary_parts.append(
            f"H2H reel : {h2h.get('home_wins', 0)}V-"
            f"{h2h.get('draws', 0)}N-{h2h.get('away_wins', 0)}D"
        )
    if not real_data_used:
        summary_parts.append(
            "Aucune statistique externe verifiee disponible : le moteur "
            "ne les invente pas et s'appuie uniquement sur les marches reels."
        )

    return {
        "h2h_last_10": ({
            "home_wins": h2h.get("home_wins", 0),
            "draws": h2h.get("draws", 0),
            "away_wins": h2h.get("away_wins", 0),
        } if h2h else None),
        "form_last_5": {"home": form_home, "away": form_away},
        "xg": stats.get("xg") if real_data_used else None,
        "home_record": stats.get("home_record") if real_data_used else None,
        "away_record": stats.get("away_record") if real_data_used else None,
        "key_absences": stats.get("key_absences") if real_data_used else None,
        "referee_yellows_avg": stats.get("referee_yellows_avg") if real_data_used else None,
        "weather": stats.get("weather") if real_data_used else None,
        "summary": " ".join(summary_parts),
        "estimated_ai": not real_data_used,
        "real_data_used": real_data_used,
    }


# ─── Analyseur principal ──────────────────────────────────────────────────────

def _is_live_match(match: Dict) -> bool:
    ct = match.get("commence_time", "")
    if not ct:
        return False
    try:
        dt = datetime.fromisoformat(ct.replace("Z", "+00:00"))
        now = datetime.now(timezone.utc)
        return dt <= now <= dt + timedelta(hours=4)
    except Exception:
        return False


def _is_finished_match(match: Dict) -> bool:
    ct = match.get("commence_time", "")
    if not ct:
        return False
    try:
        dt = datetime.fromisoformat(ct.replace("Z", "+00:00"))
        now = datetime.now(timezone.utc)
        return (now - dt) > timedelta(hours=4)
    except Exception:
        return False


def _market_sort_key(x: Dict) -> Tuple[float, float, float, float]:
    return (
        float(x.get("selection_score", x.get("confidence", 0))),
        float(x.get("confidence", 0)),
        float(x.get("edge", 0)),
        float(x.get("pick_odds", 0) or 0),
    )


def _recommendation_family(item):
    key = item.get("market")
    # Different goal lines or periods are not independent alternatives.
    if key in ("totals", "totals_h1", "totals_h2"):
        return "total_goals"
    if key in ("h2h", "double_chance", "draw_no_bet", "spreads"):
        return "match_result"
    return key


def _qualified_alternative(item):
    probability = _absolute_win_probability(item)
    odds = _hybrid_number(item.get("pick_odds"))
    return bool(item.get("source") == "bookmaker" and not item.get("synthetic")
        and not item.get("analysis_only") and not item.get("is_combo")
        and item.get("selection_available") is not False
        and item.get("quote_status") != "stale"
        and item.get("best_bookmaker") and int(item.get("num_books") or 0) >= MIN_BOOKMAKERS_STRONG
        and odds is not None and MIN_ODDS <= odds <= MAX_ODDS
        and probability is not None and probability >= MIN_CONFIDENCE)


def _top_recommendations(market_results: List[Dict], limit: int = 3) -> List[Dict]:
    """Preserve the primary and expose at most two separately evidenced families."""
    if not market_results or limit <= 0:
        return []
    primary = _choose_primary(market_results)
    if primary is None:
        return []
    out = [dict(primary)]
    families = {_recommendation_family(primary)}
    remaining = [item for item in market_results if _qualified_alternative(item)]
    while len(out) < min(limit, MAX_PICKS_PER_MATCH):
        pool = [item for item in remaining if _recommendation_family(item) not in families
                and all(not _are_contradictory(item.get("pick", ""), other.get("pick", "")) for other in out)]
        if not pool:
            break
        chosen = _choose_primary(pool)
        out.append(dict(chosen))
        families.add(_recommendation_family(chosen))
    for i, item in enumerate(out):
        item["rank"] = i + 1
        item["is_primary_candidate"] = i == 0
        item["selection_unit"] = "individual_not_accumulator"
    return out


def _build_combined_pick(market_results: List[Dict]) -> Optional[Dict]:
    # Same-event odds and joint probabilities cannot be obtained by multiplying
    # single markets. Only provider-priced bet-builder quotes may enable this.
    return None


def analyze_match(match: Dict, real_stats_map: Optional[Dict] = None) -> Dict:
    """Analyse un match sans inventer de pronostic.

    - Tous les marches reels disponibles sont analyses.
    - Les marches synthetiques ne sont jamais proposes comme picks.
    - Plusieurs recommandations sont retournees avec probabilite consensus.
    - Le meilleur pick simple reste le pick principal.
    - Un combine peut etre fourni comme suggestion secondaire uniquement.
    """
    bookmakers = _filtered_bookmakers(match)
    home = match.get("home_team", "")
    away = match.get("away_team", "")
    sport_key = match.get("sport_key", "") or ""
    real_stats = lookup_real_stats(real_stats_map, home, away) if real_stats_map else None

    empty = {
        "match_id": match.get("id"),
        "sport_key": sport_key,
        "sport_title": match.get("sport_title"),
        "home_team": home,
        "away_team": away,
        "commence_time": match.get("commence_time"),
        "pick": None,
        "pick_odds": None,
        "confidence": 0,
        "model_probability": 0,
        "estimated_win_probability": 0,
        "label": "unknown",
        "implied_probs": {},
        "edge": 0,
        "num_books": 0,
        "markets": [],
        "recommendations": [],
        "market": "h2h",
        "market_label": "Vainqueur (1X2)",
        "is_combo": False,
        "combo_suggestion": None,
        "official_track_eligible": False,
        "is_live": _is_live_match(match),
        "is_finished": _is_finished_match(match),
        "bookmakers_used": [],
        "best_bookmaker": None,
        "reasoning": None,
    }

    if not bookmakers:
        return empty

    market_keys = set()
    for bm in bookmakers:
        for m in bm.get("markets", []):
            if m.get("key"):
                market_keys.add(_canonical_market_key(m["key"]))

    market_results = []
    for mk in _SUPPORTED_QUOTED_MARKETS:
        if mk not in market_keys:
            continue
        market_results.extend(_quoted_market_candidates(mk, bookmakers, home, away, sport_key=sport_key))

    # IMPORTANT : _synthetic_markets n'est volontairement plus ajoute a
    # market_results. Une cote derivee d'une formule maison ne constitue pas
    # une cote de marche et ne doit pas etre presentee comme un vrai pari.
    if not market_results:
        return empty

    # Ajustement par les donnees REELLES uniquement. Les statistiques marquees
    # estimated_ai sont ignorees pour ne pas reintroduire de donnees inventees.
    real_data_used = bool(real_stats and real_stats.get("real_data_used") and not real_stats.get("estimated_ai"))
    if real_data_used:
        for r in market_results:
            delta = _real_stats_confidence_delta(real_stats, r.get("pick", ""), home, away)
            if delta:
                r["confidence"] = round(_clamp(r["confidence"] + delta), 1)
                r["real_stats_adjustment"] = round(delta, 1)
                r["label"] = (
                    "safe" if r["confidence"] >= SAFE_THRESHOLD
                    else ("value" if r["confidence"] >= VALUE_THRESHOLD else "risky")
                )

    market_results.sort(key=_market_sort_key, reverse=True)
    recommendations = _top_recommendations(market_results, limit=3)
    best = recommendations[0]

    # Combine optionnel : jamais de remplacement du pick principal.
    combo = _build_combined_pick(market_results)

    implied = {}
    probs = _h2h_probs(bookmakers, home, away)
    if probs:
        implied = {k: round(v * 100, 1) for k, v in probs.items()}

    # Eligibility Track Record : regles strictes, determinees AVANT resultat.
    official_track_eligible = bool(
        best.get("source") == "bookmaker"
        and not best.get("synthetic", False)
        and not best.get("is_combo", False)
        and best.get("confidence", 0) >= SAFE_THRESHOLD
        and best.get("edge", 0) >= 2.0
        and best.get("num_books", 0) >= 5
        and 1.20 <= (best.get("pick_odds") or 0) <= 2.20
        and not _is_live_match(match)
        and not _is_finished_match(match)
    )

    result = {
        "match_id": match.get("id"),
        "sport_key": sport_key,
        "sport_title": match.get("sport_title"),
        "home_team": home,
        "away_team": away,
        "commence_time": match.get("commence_time"),
        "pick": best["pick"],
        "pick_raw": best.get("pick_raw"),
        "pick_point": best.get("pick_point"),
        "team": best.get("team"),
        "pick_odds": best["pick_odds"],
        "confidence": best["confidence"],
        "model_probability": best.get("model_probability", best["confidence"]),
        "estimated_win_probability": best.get("estimated_win_probability", best.get("model_probability", best["confidence"])),
        "stability_score": best.get("stability_score", 0),
        "dominance_score": best.get("dominance_score", 0),
        "wp_score": best.get("wp_score", best["confidence"]),
        "selection_score": best.get("selection_score", best["confidence"]),
        "model_version": MODEL_VERSION,
        "label": best["label"],
        "implied_probs": implied,
        "edge": best.get("edge", 0),
        "num_books": best.get("num_books", 0),
        "market": best["market"],
        "market_label": best["market_label"],
        "is_combo": False,
        "markets": market_results,
        "recommendations": recommendations,
        "combo_suggestion": combo,
        "official_track_eligible": official_track_eligible,
        "analysis_integrity": {
            "real_bookmaker_markets_only": True,
            "synthetic_markets_excluded": True,
            "fabricated_stats_excluded": True,
            "real_external_stats_used": real_data_used,
        },
        "is_live": _is_live_match(match),
        "is_finished": _is_finished_match(match),
        "bookmakers_used": [
            {"key": bm.get("key"), "title": bm.get("title")}
            for bm in bookmakers
        ],
        "best_bookmaker": best.get("best_bookmaker"),
        "expected_return": best.get("expected_return"),
        "probability_basis": best.get("probability_basis", "unconditional"),
        "probability_source": "bookmaker_consensus",
        "probability_validated": False,
        "push_probability": best.get("push_probability"),
        "reasoning": _deep_reasoning(
            match, home, away,
            {k: v / 100 for k, v in implied.items()},
            real_stats=real_stats if real_data_used else None,
        ) if implied else None,
    }
    return result


def analyze_all(matches: List[Dict], real_stats_map: Optional[Dict] = None) -> List[Dict]:
    import logging
    predictions=[]
    for match in matches:
        try:
            predictions.append(analyze_match(match,real_stats_map=real_stats_map))
        except Exception as exc:
            # One bad event must not empty the entire prediction cache.
            row=match if isinstance(match,dict) else {}
            logging.getLogger('winpulse.prediction').warning('Event analysis deferred id=%s type=%s',row.get('id'),type(exc).__name__)
            predictions.append({
                'match_id':row.get('id'),'sport_key':row.get('sport_key'),
                'sport_title':row.get('sport_title'),'home_team':row.get('home_team'),
                'away_team':row.get('away_team'),'commence_time':row.get('commence_time'),
                'pick':None,'pick_odds':None,'confidence':None,'markets':[],
                'recommendations':[],'has_prediction':False,'analysis_status':'unavailable',
                'unavailable_reason':'event_analysis_failed','official_track_eligible':False})
    return predictions


def find_value_bets(matches: List[Dict], min_edge: float = 3.0, limit: int = 30) -> List[Dict]:
    """
    Detecte les VRAIS value bets : picks ou l'edge (probabilite consensus
    moins probabilite implicite de la meilleure cote) est POSITIF et
    significatif. Contrairement a /predictions/top qui classe par confiance,
    ici seul un edge >= min_edge qualifie un pick — un pick a 90% de
    confiance mais edge negatif n'est PAS un value bet, juste un favori net
    dont la cote ne compense pas le risque.
    """
    out = []
    for m in matches:
        analyzed = analyze_match(m)
        for mk in analyzed.get("markets", []):
            # Exclusion stricte des marches estimes (source="estime_ia") : leur
            # cote est fabriquee a partir du modele lui-meme, donc leur edge
            # ne reflete jamais une vraie opportunite de marche — seuls les
            # marches "bookmaker" (cote reelle) peuvent etre un vrai value bet.
            if mk.get("source") != "bookmaker":
                continue
            edge = mk.get("edge", 0)
            if edge < min_edge:
                continue
            if not mk.get("pick_odds"):
                continue
            implied_prob = round(100 / mk["pick_odds"], 1)
            our_prob = round(implied_prob + edge, 1)
            out.append({
                "sport_title": analyzed.get("sport_title"),
                "home_team": analyzed.get("home_team"),
                "away_team": analyzed.get("away_team"),
                "commence_time": analyzed.get("commence_time"),
                "market_label": mk.get("market_label"),
                "pick": mk.get("pick"),
                "pick_odds": mk["pick_odds"],
                "our_prob": our_prob,
                "implied_prob": implied_prob,
                "edge": round(edge, 1),
            })
    out.sort(key=lambda b: b["edge"], reverse=True)
    return out[:limit]


def top_predictions(matches: List[Dict], limit: int = 10,
                      real_stats_map: Optional[Dict] = None) -> List[Dict]:
    """Retourne les meilleurs picks simples, sans repetiton artificielle.

    Chaque match garde un seul pick principal. Les alternatives restent dans
    ``analyze_match(...)["recommendations"]``.
    """
    preds = analyze_all(matches, real_stats_map=real_stats_map)
    valid = [
        p for p in preds
        if p.get("pick")
        and p.get("confidence", 0) >= MIN_CONFIDENCE
        and p.get("pick_odds", 0) >= MIN_ODDS
        and not p.get("is_combo", False)
    ]
    valid.sort(
        key=lambda p: (
            p.get("selection_score", p.get("confidence", 0)),
            p.get("edge", 0),
            p.get("pick_odds", 0),
        ),
        reverse=True,
    )
    return valid[:limit]


# ─── Helpers combos ──────────────────────────────────────────────────────────

def _is_today(commence_time: str) -> bool:
    if not commence_time:
        return False
    try:
        ct = datetime.fromisoformat(commence_time.replace("Z", "+00:00"))
        now_utc = datetime.now(timezone.utc)
        local_now = now_utc + timedelta(hours=1)
        local_ct = ct + timedelta(hours=1)
        return local_now.date() == local_ct.date()
    except Exception:
        return False


def _is_upcoming(commence_time: str) -> bool:
    if not commence_time:
        return False
    try:
        ct = datetime.fromisoformat(commence_time.replace("Z", "+00:00"))
        return ct > datetime.now(timezone.utc)
    except Exception:
        return False


def _stats(legs: List[Dict]) -> Dict:
    if not legs:
        return {"legs": [], "total_odds": 0, "avg_confidence": 0,
                "combined_probability": 0}
    total_odds = 1.0
    combined_prob = 1.0
    correlation_penalty = 0.0
    seen_matches = set()
    seen_markets = set()
    for p in legs:
        total_odds *= (p.get("pick_odds") or 1)
        combined_prob *= ((p.get("model_probability", p.get("confidence", 0)) or 0) / 100)
        mid = p.get("match_id")
        market = p.get("market")
        if mid in seen_matches:
            correlation_penalty += 0.15
        if market in seen_markets:
            correlation_penalty += 0.05
        if mid:
            seen_matches.add(mid)
        if market:
            seen_markets.add(market)
    combined_prob *= max(0.35, 1.0 - min(correlation_penalty, 0.50))
    return {
        "legs": legs,
        "total_odds": round(total_odds, 2),
        "avg_confidence": round(
            statistics.mean([p.get("confidence", 0) for p in legs]), 1),
        "combined_probability": round(combined_prob * 100, 1),
        "correlation_penalty": round(correlation_penalty, 2),
        "model_version": MODEL_VERSION,
    }


def _flatten_market_picks(matches: List[Dict], analyses=None) -> List[Dict]:
    picks = []
    for m in matches:
        if not _is_upcoming(m.get("commence_time", "")):
            continue
        analyzed = analyze_match(m) if analyses is None else analyses.get(str(m.get("id")), {})
        for mk in analyzed.get("markets", []):
            if mk.get("source") != "bookmaker" or mk.get("synthetic", False) or mk.get("is_combo", False):
                continue
            if not mk.get("pick_odds"):
                continue
            if mk.get("pick_odds", 0) < 1.0:
                continue
            if mk.get("confidence", 0) < MIN_CONFIDENCE:
                continue
            picks.append({
                "match_id": analyzed["match_id"],
                "sport_key": analyzed["sport_key"],
                "sport_title": analyzed["sport_title"],
                "home_team": analyzed["home_team"],
                "away_team": analyzed["away_team"],
                "commence_time": analyzed["commence_time"],
                "pick": mk["pick"],
                "pick_odds": mk["pick_odds"],
                "confidence": mk["confidence"],
                "model_probability": mk.get("model_probability", mk["confidence"]),
                "stability_score": mk.get("stability_score", 0),
                "wp_score": mk.get("wp_score", mk["confidence"]),
                "source": mk.get("source", "bookmaker"),
                "label": mk["label"],
                "edge": mk.get("edge", 0),
                "market": mk["market"],
                "market_label": mk["market_label"],
                "is_live": False,
                "best_bookmaker": analyzed.get("best_bookmaker", "1xBet"),
            })
    return picks


def _pick_diversified_multi(pool: List[Dict], legs: int) -> List[Dict]:
    selected, used_matches = [], set()
    for p in pool:
        mid = p.get("match_id")
        if mid in used_matches:
            continue
        contradicts = False
        for existing in selected:
            if _are_contradictory(p.get("pick", ""), existing.get("pick", "")):
                contradicts = True
                break
        if contradicts:
            continue
        selected.append(p)
        used_matches.add(mid)
        if len(selected) >= legs:
            break
    return selected


# ─── Combos principaux ────────────────────────────────────────────────────────

def build_combo(matches: List[Dict], legs: int = 3,
                min_confidence: float = None) -> Dict:
    min_confidence = MIN_CONFIDENCE if min_confidence is None else min_confidence
    picks = [p for p in _flatten_market_picks(matches)
             if p["confidence"] >= min_confidence]
    picks.sort(key=lambda p: p["confidence"], reverse=True)
    selected = _pick_diversified_multi(picks, legs)
    return {**_stats(selected),
            "generated_at": datetime.now(timezone.utc).isoformat()}


def build_multi_combos(matches: List[Dict], *, analyses=None) -> Dict:
    all_picks = _flatten_market_picks(matches,analyses)

    safe_pool = sorted(
        [p for p in all_picks if p["confidence"] >= 72],
        key=lambda p: p["confidence"], reverse=True
    )
    safe_legs = _pick_diversified_multi(safe_pool, 2)

    bal_pool = sorted(
        [p for p in all_picks if 62 <= p["confidence"] <= 80],
        key=lambda p: (p["confidence"] * 0.5 + (p["pick_odds"] or 1) * 7
                       + max(0, p["edge"]) * 3),
        reverse=True
    )
    bal_legs = _pick_diversified_multi(bal_pool, 3)

    jack_pool = sorted(
        [p for p in all_picks
         if p["confidence"] >= MIN_CONFIDENCE and (p.get("pick_odds") or 0) >= 1.4],
        key=lambda p: ((p.get("pick_odds") or 1) * (p["confidence"] / 100)),
        reverse=True
    )
    jack_legs = _pick_diversified_multi(jack_pool, 4)

    now = datetime.now(timezone.utc).isoformat()
    return {
        "safe": {
            **_stats(safe_legs),
            "tier": "safe", "label": "Sécurité",
            "tagline": "Le combiné le plus probable",
            "description": "2 picks haute confiance — idéal pour sécuriser la journée.",
            "free_today": True,
            "generated_at": now,
        },
        "balanced": {
            **_stats(bal_legs),
            "tier": "balanced", "label": "Équilibre",
            "tagline": "Le meilleur rapport risque/gain",
            "description": "3 picks alliant confiance solide et valeur.",
            "free_today": False,
            "generated_at": now,
        },
        "jackpot": {
            **_stats(jack_legs),
            "tier": "jackpot", "label": "Jackpot",
            "tagline": "Le combiné qui paye gros",
            "description": "4 picks optimisés pour le gain maximal avec edge positif.",
            "free_today": False,
            "generated_at": now,
        },
    }


# ─── Super Combos Généraux (tous sports mélangés) ─────────────────────────────

def build_super_combos(matches: List[Dict], *, analyses=None) -> Dict:
    all_picks = _flatten_market_picks(matches,analyses)
    if not all_picks:
        now = datetime.now(timezone.utc).isoformat()
        return {
            "super_safe": {"legs": [], "total_odds": 0, "avg_confidence": 0,
                           "combined_probability": 0, "generated_at": now},
            "super_balanced": {"legs": [], "total_odds": 0, "avg_confidence": 0,
                               "combined_probability": 0, "generated_at": now},
            "super_jackpot": {"legs": [], "total_odds": 0, "avg_confidence": 0,
                              "combined_probability": 0, "generated_at": now},
        }

    by_sport: Dict[str, List[Dict]] = {}
    for p in all_picks:
        sk = (p.get("sport_key") or "other").split("_")[0]
        by_sport.setdefault(sk, []).append(p)

    best_per_sport = []
    for sport, picks in by_sport.items():
        picks.sort(key=lambda x: x["confidence"] + max(0, x.get("edge", 0)) * 0.8,
                   reverse=True)
        if picks:
            best_per_sport.append(picks[0])

    super_safe_pool = sorted(
        [p for p in best_per_sport if p["confidence"] >= 72],
        key=lambda p: p["confidence"], reverse=True
    )
    super_safe_legs = _pick_diversified_multi(super_safe_pool, 2)

    super_bal_pool = sorted(
        [p for p in best_per_sport if p["confidence"] >= 65],
        key=lambda p: p["confidence"] + (p.get("pick_odds", 1) or 1) * 5,
        reverse=True
    )
    super_bal_legs = _pick_diversified_multi(super_bal_pool, 3)

    super_jack_pool = sorted(
        all_picks,
        key=lambda p: (p.get("pick_odds", 1) or 1) * (p["confidence"] / 100),
        reverse=True
    )
    super_jack_legs = _pick_diversified_multi(super_jack_pool, 4)

    now = datetime.now(timezone.utc).isoformat()

    def _sport_list(legs):
        sports = list({p.get("sport_title", "Sport") for p in legs})
        return ", ".join(sports)

    return {
        "super_safe": {
            **_stats(super_safe_legs),
            "tier": "super_safe",
            "label": "👑 Super Combo Sécurité",
            "tagline": "La crème de la crème — Tous sports",
            "description": (f"Les 2 meilleurs picks tous sports confondus. "
                            f"Sports couverts : {_sport_list(super_safe_legs)}. "
                            f"Indépendance statistique maximale."),
            "sports": _sport_list(super_safe_legs),
            "free_today": False,
            "generated_at": now,
        },
        "super_balanced": {
            **_stats(super_bal_legs),
            "tier": "super_balanced",
            "label": "🔥 Super Combo Équilibre",
            "tagline": "La sélection IA premium — Tous sports",
            "description": (f"3 picks diversifiés sur plusieurs sports. "
                            f"Sports : {_sport_list(super_bal_legs)}."),
            "sports": _sport_list(super_bal_legs),
            "free_today": False,
            "generated_at": now,
        },
        "super_jackpot": {
            **_stats(super_jack_legs),
            "tier": "super_jackpot",
            "label": "💎 Super Jackpot IA",
            "tagline": "Pour les audacieux — Tous sports mélangés",
            "description": (f"4 picks valeur cachée tous sports. "
                            f"Sports : {_sport_list(super_jack_legs)}. "
                            f"Mise recommandée : petite mise, grand potentiel."),
            "sports": _sport_list(super_jack_legs),
            "free_today": False,
            "generated_at": now,
        },
    }


# ─── Combos par sport et par tier ────────────────────────────────────────────

def build_ultra_safe_combo(matches: List[Dict], min_legs: int = 2, max_legs: int = 3, *, analyses=None) -> Dict:
    """
    Niveau Ultra-Safe : combine 2 a 3 MATCHS DIFFERENTS (pas 2 marches du
    meme match), avec un vrai objectif de cote combinee (>= 1.5), pas
    seulement la confiance la plus haute. Avant, le tri par pure confiance
    pouvait selectionner des favoris a cote 1.02-1.08, donnant un combine
    a cote ridicule (~1.10) ou souvent vide si le seuil de confiance etait
    trop strict alors que des dizaines de matchs se jouaient.

    Regles :
    - Seuil de confiance avec repli progressif (80% -> 75% -> 70% minimum
      absolu) — suffisamment eleve pour rester "surs", mais pas au point
      d'exclure presque tous les picks disponibles
    - Parmi les picks au-dessus du seuil, priorise ceux dont la cote est
      la plus proche d'un objectif individuel (pour atteindre ~1.5-3.5 de
      cote totale sur l'ensemble du combine), au lieu de prendre les 2-3
      cotes les plus faibles par pure confiance
    - Exclut les picks "combo" (2 marches fusionnes dans un match) — on
      veut des favoris nets individuels, pas des probabilites jointes
    - Un seul pick par match, diversifie sur plusieurs matchs
    - Rappel de risque toujours inclus : aucun pari sportif n'est garanti,
      quel que soit le niveau de confiance affiche.
    """
    MIN_TOTAL_ODDS = 1.5
    TARGET_TOTAL_ODDS = 2.5  # objectif "audacieux" mais raisonnable

    all_picks = _flatten_market_picks(matches,analyses)
    single_picks = [p for p in all_picks if p.get("market") != "combo"]

    legs: List[Dict] = []
    used_threshold = None

    for threshold in [80, 75, 70]:
        pool = [p for p in single_picks if p["confidence"] >= threshold]
        if len(pool) < min_legs:
            continue

        # Vise une cote individuelle moyenne qui, une fois combinee sur
        # max_legs picks, approche TARGET_TOTAL_ODDS (racine n-ieme)
        target_per_leg = TARGET_TOTAL_ODDS ** (1.0 / max_legs)

        def _score(p):
            odds = p.get("pick_odds") or 1
            proximity = 1.0 / (1.0 + abs(odds - target_per_leg))
            return proximity * (0.4 + p["confidence"] / 200)

        ordered = sorted(pool, key=_score, reverse=True)
        candidate_legs = _pick_diversified_multi(ordered, max_legs)

        if len(candidate_legs) < min_legs:
            continue

        total_odds = 1.0
        for leg in candidate_legs:
            total_odds *= leg.get("pick_odds") or 1

        # Si la cote totale n'atteint pas le minimum avec max_legs picks,
        # tente d'ajouter un leg de plus (jusqu'a max_legs+1, plafonne a 4)
        # en choisissant parmi les picks restants celui qui rapproche le
        # plus la cote totale de MIN_TOTAL_ODDS sans creer de contradiction.
        if total_odds < MIN_TOTAL_ODDS and len(candidate_legs) < min(max_legs + 1, 4):
            used_match_ids = {l["match_id"] for l in candidate_legs}
            remaining = [p for p in ordered if p["match_id"] not in used_match_ids]
            for extra in remaining:
                if any(_are_contradictory(extra["pick"], l["pick"]) for l in candidate_legs):
                    continue
                candidate_legs.append(extra)
                total_odds *= extra.get("pick_odds") or 1
                break

        if total_odds >= MIN_TOTAL_ODDS:
            legs = candidate_legs
            used_threshold = threshold
            break
        elif not legs:
            # Garde le meilleur essai trouve meme si sous le seuil de cote,
            # au cas ou aucun seuil de confiance ne permette d'atteindre 1.5
            legs = candidate_legs
            used_threshold = threshold

    now = datetime.now(timezone.utc).isoformat()

    if len(legs) < min_legs:
        return {
            **_stats([]),
            "tier": "ultra_safe",
            "label": "🛡️ Ultra-Safe",
            "tagline": "Pas assez de matchs fiables disponibles aujourd'hui",
            "description": (
                "Aucun combine Ultra-Safe genere pour le moment : pas assez "
                "de picks fiables disponibles sur les matchs actuels. "
                "Reviens plus tard ou consulte les autres niveaux."
            ),
            "confidence_threshold_used": None,
            "generated_at": now,
        }

    final_odds = 1.0
    for leg in legs:
        final_odds *= leg.get("pick_odds") or 1
    odds_note = (
        "objectif de cote atteint" if final_odds >= MIN_TOTAL_ODDS
        else "cote limitee par le nombre de favoris nets disponibles aujourd'hui"
    )

    return {
        **_stats(legs),
        "tier": "ultra_safe",
        "label": "🛡️ Ultra-Safe",
        "tagline": f"{len(legs)} matchs, cote {round(final_odds, 2)} ({odds_note})",
        "description": (
            f"Combine de {len(legs)} matchs differents, favoris fiables "
            f"(confiance {used_threshold}%+) selectionnes pour viser une "
            f"cote combinee interessante plutot que les picks les plus surs "
            f"mais les moins payants. IMPORTANT : meme un favori net peut "
            f"perdre — aucun pari sportif n'est garanti a 100%. Ce niveau "
            f"reduit le risque, il ne l'elimine pas."
        ),
        "confidence_threshold_used": used_threshold,
        "generated_at": now,
    }


TODAY_TIER_TARGETS = [
    ("sure", "Sûr", "Cotes 1.5 → 3", 1.5, 3.0, 2, 65,
     "Petite cote, forte probabilité."),
    ("booster", "Booster", "Cotes 3 → 8", 3.0, 8.0, 3, 60,
     "Bon rapport risque/gain."),
    ("extra", "Extra", "Cotes 8 → 20", 8.0, 20.0, 4, 60,
     "Combiné signature WinPulse."),
    ("jackpot", "Jackpot", "Cotes 20 → 100+", 20.0, 200.0, 5, 60,
     "Pour les chasseurs de gros gains."),
]

SPORT_FAMILIES = [
    ("all", "Tous sports"),
    ("soccer", "⚽ Football"),
    ("basketball", "🏀 Basketball"),
    ("tennis", "🎾 Tennis"),
    ("icehockey", "🏒 Hockey"),
    ("americanfootball", "🏈 Football américain"),
    ("baseball", "⚾ Baseball"),
    ("volleyball", "🏐 Volleyball"),
]


def _pick_for_target_odds(pool: List[Dict], legs: int,
                           min_odds: float, max_odds: float) -> List[Dict]:
    if not pool:
        return []
    target_total = (min_odds * max_odds) ** 0.5
    target_per_leg = target_total ** (1.0 / legs)

    def _score(p):
        odds = p.get("pick_odds") or 1
        proximity = 1.0 / (1.0 + abs(odds - target_per_leg))
        return proximity * (0.35 + p.get("confidence", 0) / 200)

    ordered = sorted(pool, key=_score, reverse=True)
    selected: List[Dict] = []
    used_matches: set = set()
    running = 1.0

    for p in ordered:
        if p["match_id"] in used_matches:
            continue
        if len(selected) >= legs:
            break
        contradicts = False
        for ex in selected:
            if _are_contradictory(p.get("pick", ""), ex.get("pick", "")):
                contradicts = True
                break
        if contradicts:
            continue
        new_total = running * (p.get("pick_odds") or 1)
        if new_total > max_odds * 1.30 and len(selected) >= max(2, legs - 1):
            continue
        selected.append(p)
        used_matches.add(p["match_id"])
        running = new_total

    return selected


def build_today_combos_by_sport(matches: List[Dict]) -> Dict:
    today_matches = [m for m in matches if _is_today(m.get("commence_time", ""))]
    all_picks_today = _flatten_market_picks(today_matches)

    # Ultra-Safe est calcule sur les MEMES matchs du jour que le reste de
    # cet onglet — pas sur une fenetre de 7 jours comme avant.
    ultra_safe = build_ultra_safe_combo(today_matches)

    per_family = {}
    for family_key, family_label in SPORT_FAMILIES:
        if family_key == "all":
            family_picks = all_picks_today
        else:
            family_picks = [
                p for p in all_picks_today
                if (p.get("sport_key", "") or "").startswith(family_key)
            ]

        tiers = {}
        for tkey, tlabel, ttag, tmin, tmax, tlegs, tconf, tdesc in TODAY_TIER_TARGETS:
            pool = [p for p in family_picks if p["confidence"] >= tconf]
            legs = _pick_for_target_odds(pool, tlegs, tmin, tmax)
            stats = _stats(legs)
            tiers[tkey] = {
                **stats,
                "tier": tkey,
                "label": tlabel,
                "tagline": ttag,
                "target_odds_min": tmin,
                "target_odds_max": tmax,
                "description": tdesc,
                "free_today": (tkey == "sure"),
            }

        per_family[family_key] = {
            "family_key": family_key,
            "family_label": family_label,
            "matches_today": sum(
                1 for m in today_matches
                if family_key == "all"
                or (m.get("sport_key") or "").startswith(family_key)
            ),
            "tiers": tiers,
        }

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_matches_today": len(today_matches),
        "ultra_safe": ultra_safe,
        "families": per_family,
    }

# Today-only selector. Public match predictions and other combo endpoints are unchanged.
TODAY_SELECTION_VERSION = "today-quality-3-verified-markets"
TODAY_QUALITY_PROFILES = (
    ("sure", "Safe", 3, 3, 70, 45, 2, 7, 0.40),
    ("booster", "Équilibré", 4, 6, 64, 35, 2, 9, 0.18),
    ("jackpot", "Jackpot", 5, 8, 60, 25, 1, 11, 0.07),
)


def _today_number(value, default=None):
    import math
    try:
        value = float(value)
        return value if math.isfinite(value) else default
    except (TypeError, ValueError):
        return default


def _today_quotes(match, market):
    """Actual same-market quotes, never attribute another market's bookmaker."""
    quotes = {}
    for book in match.get("bookmakers", []) or []:
        key = str(book.get("key") or book.get("title") or "").strip()
        if not key:
            continue
        for raw_market in book.get("markets", []) or []:
            if raw_market.get("key") != market.get("market"):
                continue
            for outcome in raw_market.get("outcomes", []) or []:
                if outcome.get("name") != market.get("pick_raw"):
                    continue
                if _today_number(outcome.get("point")) != _today_number(market.get("pick_point")):
                    continue
                if outcome.get("description") != market.get("team"):
                    continue
                if market.get("quote_freshness_verified"):
                    stamp = _hybrid_dt(outcome.get("_quote_updated_at",raw_market.get("last_update") or book.get("last_update")))
                    if not stamp or not 0 <= (datetime.now(timezone.utc)-stamp).total_seconds() <= 5400:
                        continue
                price = _today_number(outcome.get("price"))
                if price and price > 1:
                    previous = quotes.get(key)
                    if not previous or price > previous["odds"]:
                        quotes[key] = {"odds":price, "title":book.get("title") or key,
                                       "last_update":outcome.get("_quote_updated_at") if "_quote_updated_at" in outcome else (raw_market.get("last_update") or book.get("last_update"))}
    return quotes


def _today_pool(matches, analyses=None):
    candidates = []
    for match in matches:
        if not _is_upcoming(match.get("commence_time", "")) or match.get("completed") or match.get("is_finished"):
            continue
        identity = str(match.get("id") or match.get("match_id") or "")
        analysis = analyses.get(identity) if analyses is not None else None
        if analyses is not None and not analysis:
            continue
        if not analysis:
            analysis = analyze_match(match)
        for market in analysis.get("markets", []) or []:
            if market.get("selection_available") is False or market.get("analysis_only") or market.get("quote_status") == "stale":
                continue
            if market.get("source") != "bookmaker" or market.get("synthetic") or market.get("is_combo"):
                continue
            probability = _absolute_win_probability(market)
            confidence = _today_number(market.get("confidence"))
            stability = _today_number(market.get("stability_score"))
            books = _today_number(market.get("num_books"))
            odds = _today_number(market.get("pick_odds"))
            if any(v is None for v in (probability, confidence, stability, books, odds)):
                continue
            if not (0 < probability < 100 and 0 <= confidence <= 100 and 0 <= stability <= 100 and odds > 1 and books >= 1):
                continue
            quotes = _today_quotes(match, market)
            if not quotes or (market.get("quote_freshness_verified") and len(quotes)<3):
                continue
            quality = round(probability*.50 + stability*.30 + min(100,books*25)*.20, 2)
            candidates.append({**market, **{k:match.get(k) for k in (
                "sport_key","sport_title","home_team","away_team","commence_time","country")},
                "match_id":str(match.get("id") or match.get("match_id") or ""),
                "quality_score":quality, "estimated_win_probability":probability, "confidence":confidence,
                "stability_score":stability, "num_books":int(books), "pick_odds":odds, "_quotes":quotes})
    return [p for p in candidates if p["match_id"]]


def _today_common_books(legs):
    if not legs:
        return set()
    return set.intersection(*(set(p["_quotes"]) for p in legs))


def _today_joint(legs):
    # Uncalibrated independence approximation, NOT an empirical success rate.
    import math
    return math.prod(p["estimated_win_probability"]/100 for p in legs)


def _today_team_overlap(a, b):
    teams_a = {str(a.get(k) or "").strip().casefold() for k in ("home_team","away_team")} - {""}
    teams_b = {str(b.get(k) or "").strip().casefold() for k in ("home_team","away_team")} - {""}
    return bool(teams_a & teams_b)


def _today_objective(legs, previous):
    mean = statistics.mean(p["quality_score"] for p in legs)
    leagues = [p.get("sport_key") for p in legs]
    concentration = len(legs)-len(set(leagues))
    shared = sum(str(p["match_id"]) in previous for p in legs)
    # Soft concentration/overlap preferences are heuristics, not correlation estimates.
    return mean - 1.5*concentration - 2*shared


def _today_select(pool, profile, previous, forbidden=()):
    key,label,preferred,maximum,min_conf,min_stability,min_books,gap,min_joint = profile
    eligible = [p for p in pool if p["estimated_win_probability"]>=min_conf and p["stability_score"]>=min_stability and p["num_books"]>=min_books]
    eligible.sort(key=lambda p:(-p["quality_score"],-p["estimated_win_probability"],p["match_id"],p["market"],p["pick"]))
    # Bound search by distinct fixtures, retaining up to two genuine market alternatives each.
    per_match = {}
    for p in eligible:
        if p["match_id"] not in per_match and len(per_match)>=28:
            continue
        bucket = per_match.setdefault(p["match_id"],[])
        if len(bucket)<2:
            bucket.append(p)
    candidates = [p for bucket in per_match.values() for p in bucket]
    seeds = []
    for i,a in enumerate(candidates):
        for b in candidates[i+1:]:
            pair = [a,b]
            if a["match_id"]==b["match_id"] or _today_team_overlap(a,b) or not _today_common_books(pair):
                continue
            if _today_joint(pair)<min_joint or abs(a["quality_score"]-b["quality_score"])>gap:
                continue
            seeds.append(pair)
    seeds.sort(key=lambda legs:_today_objective(legs,previous),reverse=True)
    choices = []
    for seed in seeds[:24]:
        selected = list(seed)
        for candidate in candidates:
            if len(selected)>=maximum:
                break
            if any(candidate["match_id"]==p["match_id"] or _today_team_overlap(candidate,p) for p in selected):
                continue
            # Never lower criteria to fill a requested count. Beyond the nominal
            # length only candidates nearly as strong as the original pair qualify.
            allowed_gap = gap if len(selected)<preferred else 2
            if candidate["quality_score"] < statistics.mean(p["quality_score"] for p in seed)-allowed_gap:
                continue
            extended = selected+[candidate]
            if not _today_common_books(extended) or _today_joint(extended)<min_joint:
                continue
            selected = extended
        choices.append(selected)
    choices = [legs for legs in choices if tuple(sorted((p["match_id"],p["market"],p["pick"],str(p.get("pick_point"))) for p in legs)) not in forbidden]
    if not choices:
        return [],len(eligible)
    choices.sort(key=lambda legs:(_today_objective(legs,previous), min(len(legs),preferred)),reverse=True)
    return choices[0],len(eligible)


def _today_ticket(legs, profile, candidate_count):
    import math
    key,label,preferred,maximum,*_ = profile
    if not legs:
        return {"tier":key,"label":label,"legs":[],"leg_count":0,"total_odds":0,
                "avg_confidence":None,"combined_probability":None,"status":"preparing",
                "shortened":True,"preferred_legs":preferred,"maximum_legs":maximum,
                "candidate_count":candidate_count,"selection_version":TODAY_SELECTION_VERSION}
    common = _today_common_books(legs)
    bookmaker = max(sorted(common),key=lambda book:math.prod(p["_quotes"][book]["odds"] for p in legs))
    output = []
    for leg in sorted(legs,key=lambda p:(p["commence_time"],p["match_id"])):
        quote = leg["_quotes"][bookmaker]
        output.append({**{k:v for k,v in leg.items() if not k.startswith("_")},
                       "pick_odds":quote["odds"],"best_bookmaker":quote["title"],
                       "bookmaker_key":bookmaker,"quote_updated_at":quote["last_update"],
                       "edge":round(leg["estimated_win_probability"]-100/quote["odds"],2),
                       "selection_reason":{"confidence":leg["confidence"],"stability":leg["stability_score"],
                                           "bookmakers":leg["num_books"],"quality":leg["quality_score"]}})
    return {"tier":key,"label":label,"legs":output,"leg_count":len(output),
            "total_odds":round(math.prod(p["pick_odds"] for p in output),2),
            "avg_confidence":round(statistics.mean(p["confidence"] for p in output),1),
            "combined_probability":None,"independence_estimate":round(_today_joint(legs)*100,1),
            "probability_validated":False,"bookmaker":output[0]["best_bookmaker"],
            "bookmaker_key":bookmaker,"status":"ready","shortened":len(output)<preferred,
            "preferred_legs":preferred,"maximum_legs":maximum,"candidate_count":candidate_count,
            "selection_version":TODAY_SELECTION_VERSION}


# Retained solely as a benchmark, not used to choose new public tickets.
_legacy_build_today_combos_by_sport = build_today_combos_by_sport


def build_today_combos_by_sport(matches: List[Dict], _selection_date=None, analyses=None) -> Dict:
    local_now = datetime.now(timezone.utc).astimezone(timezone(timedelta(hours=1)))
    selected_day = _selection_date or local_now.date()
    def local_match_day(match):
        try:
            start = datetime.fromisoformat(str(match.get("commence_time", "")).replace("Z", "+00:00"))
            if start.tzinfo is None:
                start = start.replace(tzinfo=timezone.utc)
            return start.astimezone(local_now.tzinfo).date()
        except (ValueError, TypeError):
            return None
    upcoming_days = [(m, local_match_day(m)) for m in matches if
        not m.get("completed") and not m.get("is_finished") and _is_upcoming(m.get("commence_time", ""))]
    today_matches = [m for m, day in upcoming_days if day == selected_day]
    next_fixture_dates = {}
    for match, day in upcoming_days:
        if not day or day <= selected_day:
            continue
        for family_key, _ in SPORT_FAMILIES:
            if family_key == "all" or str(match.get("sport_key") or "").startswith(family_key):
                next_fixture_dates[family_key] = min(day, next_fixture_dates.get(family_key, day))

    picks = _today_pool(today_matches) if analyses is None else _today_pool(today_matches, analyses)
    families = {}
    for family_key,family_label in SPORT_FAMILIES:
        pool = picks if family_key=="all" else [p for p in picks if str(p.get("sport_key") or "").startswith(family_key)]
        tiers,previous,ticket_sets = {},set(),set()
        for profile in TODAY_QUALITY_PROFILES:
            legs,count = _today_select(pool,profile,previous,ticket_sets)
            signature = tuple(sorted((p["match_id"],p["market"],p["pick"],str(p.get("pick_point"))) for p in legs))
            duplicate = signature in ticket_sets and bool(legs)
            # Don't advertise the exact same combination as another product.
            tier = _today_ticket([] if duplicate else legs,profile,count)
            if duplicate:
                tier["unavailable_reason"] = "duplicate"
            else:
                ticket_sets.add(signature)
                previous.update(p["match_id"] for p in legs)
            tiers[profile[0]] = tier
        for tier in tiers.values():
            tier["shared_matches"] = [p["match_id"] for p in tier["legs"] if sum(any(q["match_id"]==p["match_id"] for q in other["legs"]) for other in tiers.values())>1]
        count = sum(family_key=="all" or str(m.get("sport_key") or "").startswith(family_key) for m in today_matches)
        family_ready = any(len(t["legs"]) >= 2 for t in tiers.values())
        families[family_key] = {"family_key":family_key,"family_label":family_label,"matches_today":count,
            "availability_reason":"ready" if family_ready else "quality_or_common_bookmaker" if pool else "no_eligible_markets" if count else "no_upcoming_fixtures",
            "next_fixture_date":next_fixture_dates[family_key].isoformat() if family_key in next_fixture_dates else None,
            "tiers":tiers}
    ready = any(len(t.get("legs", [])) >= 2 for f in families.values() for t in f["tiers"].values())
    if _selection_date is None and not ready:
        tomorrow = build_today_combos_by_sport(matches, local_now.date() + timedelta(days=1), analyses=analyses)
        if tomorrow["availability_reason"] == "ready" or (not today_matches and tomorrow["total_matches_today"]):
            tomorrow["transition_reason"] = "no_qualified_ticket_remaining_today"
            return tomorrow
    return {"selection_date":selected_day.isoformat(),
            "day_offset":(selected_day-local_now.date()).days,
            "availability_reason":"ready" if ready else "quality_or_common_bookmaker" if picks else "no_eligible_markets" if today_matches else "no_upcoming_fixtures",
            "generated_at":datetime.now(timezone.utc).isoformat(),"total_matches_today":len(today_matches),
            "selection_version":TODAY_SELECTION_VERSION,"families":families}

# Experimental football model: never replaces the public selection.
def _shadow_analysis(match, stats_map=None):
    import math
    def number(value):
        try:
            value = float(value)
            return value if math.isfinite(value) else None
        except (ValueError, TypeError):
            return None
    result = {"version": "shadow-football-0.1", "mode": "shadow",
              "status": "market_only", "candidates": [], "calibrated": False}
    if not str(match.get("sport_key", "")).startswith("soccer"):
        result["reason"] = "sport_model_not_available"
        return result
    stats = lookup_real_stats(stats_map or {}, match.get("home_team", ""), match.get("away_team", "")) or {}
    cutoff = match.get("commence_time")
    try:
        kickoff = datetime.fromisoformat(cutoff.replace("Z", "+00:00"))
        kickoff = kickoff.replace(tzinfo=timezone.utc) if kickoff.tzinfo is None else kickoff
        now = datetime.now(timezone.utc)
        as_of = min(now, kickoff)
    except (ValueError, TypeError, AttributeError):
        result["reason"] = "invalid_kickoff"
        return result
    def history(rows):
        valid = []
        seen = set()
        for row in rows or []:
            try:
                played = datetime.fromisoformat(row["date"].replace("Z", "+00:00"))
                played = played.replace(tzinfo=timezone.utc) if played.tzinfo is None else played
                gf, ga = number(row.get("goals_for")), number(row.get("goals_against"))
                identity = row.get("id") or (row["date"], gf, ga)
                if played < as_of and 0 <= (as_of-played).days <= 365 and gf is not None and ga is not None and 0 <= gf <= 30 and 0 <= ga <= 30 and identity not in seen:
                    valid.append((played, gf, ga)); seen.add(identity)
            except (ValueError, TypeError, KeyError):
                continue
        return sorted(valid, reverse=True)[:10]
    home = history(stats.get("history_home"))
    away = history(stats.get("history_away"))
    result["sample"] = {"home": len(home), "away": len(away)}
    if len(home) < 5 or len(away) < 5:
        result["reason"] = "insufficient_observed_history"
        return result
    def rates(rows):
        weights = [math.exp(-math.log(2)*(as_of-r[0]).days/90) for r in rows]
        # Explicit weak prior to limit small-sample extremes, not a learned league baseline.
        return tuple((sum(w*r[i] for w,r in zip(weights,rows))+3*1.3)/(sum(weights)+3) for i in (1,2))
    hf, ha = rates(home); af, aa = rates(away)
    lh, la = max(.15,min(5,(hf+aa)/2)), max(.15,min(5,(af+ha)/2))
    ph = [math.exp(-lh)*lh**i/math.factorial(i) for i in range(21)]
    pa = [math.exp(-la)*la**i/math.factorial(i) for i in range(21)]
    grid = [(h,a,ph[h]*pa[a]) for h in range(21) for a in range(21)]
    mass = sum(v for _,_,v in grid)
    def probability(key, name, point):
        if key == "h2h":
            predicate = (lambda h,a:h>a) if name==match.get("home_team") else (lambda h,a:a>h) if name==match.get("away_team") else (lambda h,a:h==a) if name.lower()=="draw" else None
        elif key == "totals" and point is not None and point % 1 == .5:
            predicate = (lambda h,a:h+a>point) if name.lower()=="over" else (lambda h,a:h+a<point) if name.lower()=="under" else None
        elif key == "btts":
            predicate = (lambda h,a:h>0 and a>0) if name.lower()=="yes" else (lambda h,a:h==0 or a==0) if name.lower()=="no" else None
        else:
            predicate = None
        return sum(v for h,a,v in grid if predicate(h,a))/mass if predicate else None
    groups = {}
    for book in match.get("bookmakers", []) or []:
        book_id = book.get("key") or book.get("title")
        if not book_id:
            continue
        for market in book.get("markets", []) or []:
            key = market.get("key")
            if key not in ("h2h", "totals", "btts"):
                continue
            lines = {}
            for outcome in market.get("outcomes", []) or []:
                name = str(outcome.get("name", "")); odds = number(outcome.get("price"))
                point = number(outcome.get("point")) if key=="totals" else None
                if odds is not None and odds>1 and name:
                    lines.setdefault(point, {})[name]=(odds,outcome)
            for point, outcomes in lines.items():
                names = set(outcomes)
                expected = {match.get("home_team"),match.get("away_team"),"Draw"} if key=="h2h" else {"Over","Under"} if key=="totals" else {"Yes","No"}
                if names != expected:
                    continue
                margin = sum(1/v[0] for v in outcomes.values())
                for name,(odds,_) in outcomes.items():
                    p = probability(key,name,point)
                    if p is None:
                        continue
                    entry = groups.setdefault((key,point,name), {"probs":{},"odds":0,"bookmaker":None,"sport_probability":p})
                    entry["probs"][book_id]=(1/odds)/margin
                    if odds>entry["odds"]:
                        entry["odds"]=odds;entry["bookmaker"]=book.get("title") or book_id
    # Weight is deliberately conservative and experimental; validate before promotion.
    weight = .25 * min(1, min(len(home),len(away))/10)
    for (key,point,name),entry in groups.items():
        market_p = statistics.median(entry["probs"].values())
        p = weight*entry["sport_probability"]+(1-weight)*market_p
        result["candidates"].append({"market":key,"point":point,"pick":name,
            "odds":entry["odds"],"bookmaker":entry["bookmaker"],"num_books":len(entry["probs"]),
            "market_probability":round(100*market_p,2),"sport_probability":round(100*entry["sport_probability"],2),
            "experimental_probability":round(100*p,2),"expected_return":round(p*entry["odds"]-1,4)})
    result["candidates"].sort(key=lambda c:c["expected_return"],reverse=True)
    result.update(status="experimental" if groups else "market_only", reason="observed_history" if groups else "no_supported_quoted_market",
                  expected_goals={"home":round(lh,3),"away":round(la,3)},sport_weight=weight,
                  generated_at=now.isoformat(),as_of=as_of.isoformat())
    return result


_public_analyze_match = analyze_match


def analyze_match(match: Dict, real_stats_map: Optional[Dict] = None) -> Dict:
    # Keep public historical behaviour until prospective validation of the new model.
    match=_prediction_match_view(match)
    real_stats_map = dict(real_stats_map or {})
    real_stats_map.setdefault("__hybrid_models__", _RUNTIME_FOOTBALL_MODELS)
    home, away = match.get("home_team", ""), match.get("away_team", "")
    observed = lookup_real_stats(real_stats_map or {}, home, away)
    public_stats = {}
    if observed:
        key = "".join(c.lower() for c in home if c.isalnum()) + "|" + "".join(c.lower() for c in away if c.isalnum())
        public_stats[key] = {k:v for k,v in observed.items() if k not in ("real_data_used", "history_home", "history_away")}
    result = _public_analyze_match(match, real_stats_map=public_stats)
    result["engine_revision"] = "market-integrity-2026-10-30"
    result["analysis_status"] = "available" if result.get("pick") else "unavailable"
    result["unavailable_reason"] = None if result.get("pick") else (
        "no_bookmaker_quotes" if not match.get("bookmakers") else "no_eligible_quoted_selection")
    try:
        result["shadow_analysis"] = _shadow_analysis(match,real_stats_map)
    except Exception:
        # Experimental analysis must never take down the public feed.
        result["shadow_analysis"] = {"mode":"shadow","status":"error","reason":"experimental_analysis_failed","candidates":[]}
    return _public_hybrid_and_risk(match, result, real_stats_map or {})

# Personalized construction reuses today's quality gates without limiting the feed.
PERSONAL_COMBO_VERSION = "personal-quality-4-verified-markets"


def _personal_window(period, zone_name="Africa/Porto-Novo", now=None):
    from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
    try:
        zone = ZoneInfo(zone_name)
    except (ZoneInfoNotFoundError, ValueError, TypeError):
        raise ValueError("Invalid timezone")
    now = now or datetime.now(timezone.utc)
    local = now.astimezone(zone)
    midnight = local.replace(hour=0,minute=0,second=0,microsecond=0)
    if period=="today":
        start,end = local,midnight+timedelta(days=1)
    elif period=="tomorrow":
        start,end = midnight+timedelta(days=1),midnight+timedelta(days=2)
    elif period=="48h":
        return now.astimezone(timezone.utc),now.astimezone(timezone.utc)+timedelta(hours=48)
    elif period=="weekend":
        shift = -1 if local.weekday()==6 else (5-local.weekday())%7
        saturday = midnight+timedelta(days=shift)
        start,end = max(local,saturday),saturday+timedelta(days=2)
    else:
        raise ValueError("Invalid period")
    return start.astimezone(timezone.utc),end.astimezone(timezone.utc)


def _personal_match_time(match):
    if not isinstance(match.get("commence_time"),str) or "T" not in match["commence_time"]:
        return None
    try:
        value = datetime.fromisoformat(str(match.get("commence_time") or "").replace("Z","+00:00"))
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    except (TypeError,ValueError):
        return None


def personal_combo_options(matches, now=None):
    now = now or datetime.now(timezone.utc)
    sports,leagues,books = {},{},{}
    for match in matches:
        start = _personal_match_time(match)
        if not start or start<=now or match.get("completed") or match.get("is_finished"):
            continue
        key = str(match.get("sport_key") or "")
        sport = key.split("_",1)[0]
        if key and sport:
            sports[sport] = {"key":sport,"label":sport}
            leagues[key] = {"key":key,"sport":sport,"label":match.get("sport_title") or key}
        for book in match.get("bookmakers",[]) or []:
            identity = str(book.get("key") or book.get("title") or "").strip()
            if identity:
                books[identity] = {"key":identity,"label":book.get("title") or identity}
    return {"sports":sorted(sports.values(),key=lambda x:x["key"]),
            "leagues":sorted(leagues.values(),key=lambda x:x["label"]),
            "bookmakers":sorted(books.values(),key=lambda x:x["label"])}


def personal_filtered_matches(matches, preferences, now):
    zone_name = preferences.get("timezone") or "Africa/Porto-Novo"
    period = preferences.get("period","today")
    start,end = _personal_window(period,zone_name,now)
    sports = set(preferences.get("sports") or [])
    leagues = set(preferences.get("leagues") or [])
    excluded = {str(v) for v in preferences.get("excluded_match_ids") or []}
    selected_matches = []
    for match in matches:
        if not isinstance(match,dict) or match.get("is_live") or match.get("synthetic") or match.get("is_mock"):
            continue
        stamp = _personal_match_time(match)
        key = str(match.get("sport_key") or "")
        identity = str(match.get("id") or match.get("match_id") or "")
        if not identity or not stamp or not start<=stamp<end or stamp<=now or identity in excluded:
            continue
        if sports and key.split("_",1)[0] not in sports or leagues and key not in leagues:
            continue
        if match.get("is_finished") or match.get("completed"):
            continue
        selected_matches.append({**match,"commence_time":stamp.astimezone(timezone.utc).isoformat()})
    return selected_matches, start, end


def combo_market_views(matches, analyses, history, now):
    from stats_service import enrichment_sport, entity_name
    by_team = {}
    for row in history or []:
        if row.get("conflicting"):
            continue
        for side in ("home","away"):
            team = row.get(side+"_key")
            if team:
                by_team.setdefault((row.get("sport"),team),[]).append({**row,"venue":side})
    views = {}
    for match in matches:
        identity = str(match.get("id") or match.get("match_id"))
        prediction = analyses.get(identity) or {}
        model = prediction.get("multi_market") or {}
        sport = enrichment_sport(match)
        if by_team and sport in ("basketball","hockey","baseball","american_football","tennis","volleyball"):
            insights = {"status":"ready","metric_family":sport}
            for side in ("home","away"):
                key = entity_name(match.get(side+"_team"),sport)
                rows = by_team.get((sport,key),[])
                insights[side] = {"recent":[r for r in rows if sport=="tennis" or r.get("sport_key")==match.get("sport_key")][:10]}
            try:
                model = observed_score_market_analysis(match,insights,prediction,now) or model
            except (TypeError,KeyError,ValueError,ArithmeticError):
                pass  # Keep the existing model even if additional history is unusable.
        if prediction or model:
            views[identity] = {**prediction, "multi_market":model}
    return views


def combo_market_rows(prediction):
    """Same lines as the detail board. Never transfer odds across contracts."""
    model = prediction.get("multi_market") or {}
    seen = set()
    projections = [] if model.get("limited_sample") or model.get("status") == "form_analysis_only" else model.get("analysis")
    for rows in (projections, model.get("choices"), prediction.get("recommendations"), prediction.get("markets")):
        for row in rows or []:
            if (not isinstance(row, dict) or not row.get("market") or not row.get("pick")
                    or row.get("synthetic") or row.get("is_combo") or row.get("locked")):
                continue
            key = (row["market"], row.get("pick_raw") or row["pick"], row.get("pick_point"), row.get("team"))
            if key in seen:
                continue
            probability = _absolute_win_probability(row)
            quoted = (not row.get("analysis_only") and row.get("selection_available") is not False
                      and row.get("quote_status") != "stale" and (_today_number(row.get("pick_odds")) or 0) > 1)
            if (probability is None or row.get("quote_status") == "stale") and not quoted:
                continue
            seen.add(key)
            yield {**row, "estimated_win_probability":probability, "analysis_only":not quoted,
                   "pick_odds":row.get("pick_odds") if quoted else None}


def _personal_projections(matches, views, profile, now):
    candidates = []
    for match in matches:
        identity = str(match.get("id") or match.get("match_id"))
        for row in combo_market_rows(views.get(identity, {})):
            source = row.get("probability_source")
            if source not in ("dixon_coles_pilot","recent_form_pilot","observed_score_scenarios_pilot","observed_tennis_form_pilot","observed_volleyball_form_pilot"):
                continue
            if source != "dixon_coles_pilot" and (_today_number(row.get("evidence_team_games")) or 0) < 6:
                continue
            probability = _today_number(row.get("estimated_win_probability"))
            if (not row.get("market") or not row.get("pick") or row.get("synthetic") or row.get("is_combo")
                    or probability is None or not profile[4] <= probability < 100):
                continue
            candidates.append({**{k:match.get(k) for k in ("sport_key","sport_title","home_team","away_team","commence_time")},
                "match_id":identity,"market":row["market"],"market_label":row.get("market_label") or row["market"],
                "pick":row["pick"],"pick_point":row.get("pick_point"),"team":row.get("team"),
                "estimated_win_probability":probability,"probability_source":source,
                "analysis_only":True,"probability_validated":False,"pick_odds":None,"selection_available":False})
    chosen = []
    for row in sorted(candidates,key=lambda x:(-x["estimated_win_probability"],x["commence_time"],x["match_id"])):
        if any(other["match_id"]==row["match_id"] or _today_team_overlap(other,row) for other in chosen):
            continue
        if len(chosen)>=profile[3] or _today_joint(chosen+[row]) < profile[8]:
            break
        chosen.append(row)
    return chosen


def build_personalized_combos(matches, preferences, now=None, *, predictions=None, history=None):
    now = now or datetime.now(timezone.utc)
    profiles = {"safe":TODAY_QUALITY_PROFILES[0],"balanced":TODAY_QUALITY_PROFILES[1],"bold":TODAY_QUALITY_PROFILES[2]}
    profile_key = preferences.get("profile","balanced")
    if profile_key not in profiles:
        raise ValueError("Invalid profile")
    wanted = preferences.get("max_legs",4)
    if isinstance(wanted,bool) or not isinstance(wanted,int) or not 2<=wanted<=8:
        raise ValueError("Invalid match count")
    zone_name = preferences.get("timezone") or "Africa/Porto-Novo"
    bookmaker = preferences.get("bookmaker") or "auto"
    selected_matches, start, end = personal_filtered_matches(matches, preferences, now)
    analyses = {str(p["match_id"]):p for p in (predictions or []) if p.get("match_id")}
    missing = [m for m in selected_matches if str(m.get("id") or m.get("match_id")) not in analyses]
    # A missing snapshot must not turn a bookmaker-only estimate into a pick.
    if missing and predictions is None:
        analyses.update({str(p["match_id"]):p for p in verified_predictions(missing, {}, history) if p.get("match_id")})
    views = combo_market_views(selected_matches, analyses, history, now)
    # Quoted recommendations can appear only in choices. Keep full contract
    # metadata from the priced markets. An estimate alone cannot supply odds.
    quoted = {}
    for identity, view in views.items():
        by_line = {}
        for collection in (view.get("markets"), view.get("recommendations"), view["multi_market"].get("choices"), view["multi_market"].get("analysis")):
            for row in collection or []:
                if not row.get("market") or not row.get("pick") or row.get("source") != "bookmaker" or row.get("analysis_only") or row.get("selection_available") is False or row.get("quote_status") == "stale":
                    continue
                key = (row["market"], row.get("pick_raw") or row["pick"], row.get("pick_point"), row.get("team"))
                by_line.setdefault(key, row)
        quoted[identity] = {"markets":list(by_line.values())}
    pool = _today_pool(selected_matches, quoted)
    if bookmaker!="auto":
        pool = [{**p,"_quotes":{bookmaker:p["_quotes"][bookmaker]}} for p in pool if bookmaker in p["_quotes"]]
    original = profiles[profile_key]
    maximum = min(wanted,original[3])
    profile = (original[0],original[1],min(original[2],maximum),maximum,*original[4:])
    legs,count = _today_select(pool,profile,set())
    principal = _today_ticket(legs,profile,count)
    signature = tuple(sorted((p["match_id"],p["market"],p["pick"],str(p.get("pick_point"))) for p in legs))
    alternatives,_ = _today_select(pool,profile,{p["match_id"] for p in legs},{signature}) if legs else ([],count)
    alternative = _today_ticket(alternatives,profile,count) if alternatives else None
    principal["shortened"] = bool(legs) and len(legs)<maximum
    if alternative:
        alternative["shortened"] = len(alternatives)<maximum
    shared = sorted({p["match_id"] for p in legs} & {p["match_id"] for p in alternatives})
    for ticket in (principal,alternative):
        if ticket is not None:
            ticket["shared_matches"] = shared
            ticket["selection_version"] = PERSONAL_COMBO_VERSION
    projections = _personal_projections(selected_matches, views, profile, now)
    expires = min([now+timedelta(minutes=5)]+[_personal_match_time(p) for p in legs+alternatives+projections if _personal_match_time(p)])
    return {"principal":principal,"alternative":alternative,"projections":projections,
            "preferences":{**preferences,"max_legs":maximum,"timezone":zone_name},
            "period_start":start.isoformat(),"period_end":end.isoformat(),
            "available_matches":len(selected_matches),"eligible_selections":count,
            "generated_at":now.isoformat(),"expires_at":expires.isoformat(),
            "selection_version":PERSONAL_COMBO_VERSION}

# Dixon-Coles + Elo + market reference, observational mode only.
# No external dependency. Training is scheduled, never performed in analyze_match.
HYBRID_VERSION = "dc-elo-market-3"
HYBRID_MIN_FIXTURES = 240
HYBRID_MIN_EVAL = 40


def _hybrid_dt(value):
    try:
        result = datetime.fromisoformat(str(value).replace("Z","+00:00"))
        return (result if result.tzinfo else result.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)
    except (TypeError,ValueError):
        return None


def _hybrid_team(value):
    import unicodedata
    normalized = "".join(c for c in unicodedata.normalize("NFKD",str(value)).casefold() if c.isalnum() and not unicodedata.combining(c))
    return _BOOTSTRAP_TEAM_ALIASES.get(normalized, normalized)


def _hybrid_number(value):
    import math
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError,ValueError):
        return None


def hybrid_training_rows(records, as_of=None):
    """One confirmed score per fixture; conflicting scores excluded, never cherry-picked."""
    import re
    as_of = as_of or datetime.now(timezone.utc)
    fixtures,conflicts = {},set()
    for record in records:
        league = str(record.get("sport_key") or "")
        # Cup/continental scores can include extra time; phase isn't available in track.
        if not league.startswith("soccer_") or any(k in league for k in ("cup","uefa","fifa","international","friendly")):
            continue
        kickoff,known = _hybrid_dt(record.get("commence_time")),_hybrid_dt(record.get("reconciled_at"))
        if not kickoff or not known or not kickoff < known <= as_of or (as_of-kickoff).days>1095:
            continue
        if record.get("result") not in ("won","lost","void") and not record.get("bootstrap_training_only"):
            continue
        score = re.fullmatch(r"\s*(\d+)\s*-\s*(\d+)\s*",str(record.get("final_score") or ""))
        if not score:
            continue
        goals = tuple(map(int,score.groups()))
        home,away = _hybrid_team(record.get("home_team") or ""),_hybrid_team(record.get("away_team") or "")
        if not home or not away or home==away or max(goals)>20:
            continue
        identity = (league,kickoff.isoformat(),home,away)
        row = fixtures.get(identity)
        if row and (row["hg"],row["ag"])!=goals:
            conflicts.add(identity);continue
        if not row:
            row = {"league":league,"id":str(record.get("match_id") or ""),"date":kickoff.isoformat(),"known_at":known.isoformat(),
                   "home":home,"away":away,"hg":goals[0],"ag":goals[1],"observations":[],"bootstrap":bool(record.get("bootstrap_training_only"))}
            fixtures[identity] = row
        if known < _hybrid_dt(row["known_at"]):
            row["known_at"] = known.isoformat()
        # Only a genuinely pre-match, non-combined 1X2 forecast is a benchmark.
        # Never relabel an already blended public forecast as the market benchmark.
        baseline_field = "market_probability" if str(record.get("probability_source") or "").startswith(("hybrid_", "dixon_coles")) else "model_probability"
        probability = _hybrid_number(record.get(baseline_field))
        published = _hybrid_dt(record.get("created_at"))
        pick = _hybrid_team(record.get("pick") or "")
        target = "home" if pick==home else "away" if pick==away else "draw" if pick in ("draw","nul","matchnul") else None
        if record.get("market")=="h2h" and not record.get("is_combo") and target and published and published<kickoff and probability and 0<probability<100:
            row["observations"].append({"target":target,"probability":probability/100,"published_at":published.isoformat()})
    rows=[]
    for identity,row in fixtures.items():
        if identity in conflicts:
            continue
        # One first-published baseline per fixture, not one trial per market/refresh.
        row["observations"].sort(key=lambda o:o["published_at"])
        row["observation"] = row.pop("observations")[0] if row["observations"] else None
        rows.append(row)
    return sorted(rows,key=lambda r:(r["date"],r["id"],r["home"]))


def _hybrid_elo(rows):
    """Feature is based only on scores confirmed before this kickoff."""
    import heapq
    ratings,counts,queue = {},{},[]
    features=[]
    for index,row in enumerate(rows):
        while queue and queue[0][0]<row["date"]:
            _,_,h,a,hg,ag = heapq.heappop(queue)
            rh,ra = ratings.get(h,1500.),ratings.get(a,1500.)
            expectation = 1/(1+10**((ra-rh-50)/400))
            delta = 20*((1 if hg>ag else 0 if hg<ag else .5)-expectation)
            ratings[h],ratings[a] = rh+delta,ra-delta
            counts[h],counts[a] = counts.get(h,0)+1,counts.get(a,0)+1
        h,a = row["home"],row["away"]
        features.append(max(-1.5,min(1.5,(ratings.get(h,1500)-ratings.get(a,1500))/400)))
        heapq.heappush(queue,(row["known_at"],index,h,a,row["hg"],row["ag"]))
    while queue:
        _,_,h,a,hg,ag = heapq.heappop(queue)
        rh,ra = ratings.get(h,1500.),ratings.get(a,1500.)
        delta = 20*((1 if hg>ag else 0 if hg<ag else .5)-1/(1+10**((ra-rh-50)/400)))
        ratings[h],ratings[a] = rh+delta,ra-delta
        counts[h],counts[a] = counts.get(h,0)+1,counts.get(a,0)+1
    return features,ratings,counts


def _hybrid_tau(h,a,lh,la,rho):
    # tau, derivative wrt lambda_home, lambda_away, rho.
    if h==0 and a==0:return 1-lh*la*rho,-la*rho,-lh*rho,-lh*la
    if h==0 and a==1:return 1+lh*rho,rho,0,lh
    if h==1 and a==0:return 1+la*rho,0,rho,la
    if h==1 and a==1:return 1-rho,0,0,-1
    return 1.,0.,0.,0.


def _hybrid_fit(rows):
    """Regularized, recency-weighted Dixon-Coles maximum-likelihood via Adam."""
    import math
    teams = sorted({r[k] for r in rows for k in ("home","away")})
    index = {team:i for i,team in enumerate(teams)};size=len(teams)
    features,ratings,counts = _hybrid_elo(rows)
    mean_goals = sum(r["hg"]+r["ag"] for r in rows)/(2*len(rows))
    # [mu, home advantage, Elo coefficient, rho, attacks..., concessions...]
    parameters=[math.log(max(.3,mean_goals)),.15,0.,0.]+[0.]*(2*size)
    first,second=[0.]*len(parameters),[0.]*len(parameters)
    latest=max(_hybrid_dt(r["known_at"]) for r in rows)
    weights=[math.exp(-math.log(2)*(latest-_hybrid_dt(r["date"])).total_seconds()/86400/180) for r in rows]
    total=sum(weights);best_loss=float('inf');best=None;initial=None
    for step in range(1,161):
        gradient=[0.]*len(parameters);loss=0.
        for row,feature,w in zip(rows,features,weights):
            hi,ai=index[row["home"]],index[row["away"]]
            lh=math.exp(max(-2.3,min(math.log(5),parameters[0]+parameters[1]+parameters[4+hi]+parameters[4+size+ai]+parameters[2]*feature)))
            la=math.exp(max(-2.3,min(math.log(5),parameters[0]+parameters[4+ai]+parameters[4+size+hi]-parameters[2]*feature)))
            tau,dh,da,dr=_hybrid_tau(row["hg"],row["ag"],lh,la,parameters[3])
            if tau<=0 or not math.isfinite(tau):raise ValueError("Invalid DC mass")
            loss+=w*(lh-row["hg"]*math.log(lh)+math.lgamma(row["hg"]+1)+la-row["ag"]*math.log(la)+math.lgamma(row["ag"]+1)-math.log(tau))/total
            gh=w*(lh-row["hg"]-dh*lh/tau)/total;ga=w*(la-row["ag"]-da*la/tau)/total
            gradient[0]+=gh+ga;gradient[1]+=gh;gradient[2]+=(gh-ga)*feature;gradient[3]-=w*dr/tau/total
            gradient[4+hi]+=gh;gradient[4+size+ai]+=gh;gradient[4+ai]+=ga;gradient[4+size+hi]+=ga
        for i in range(2,len(parameters)):
            strength=.02 if i<4 else .02/max(1,size)
            loss+=strength*parameters[i]**2;gradient[i]+=2*strength*parameters[i]
        if initial is None:initial=loss
        if loss<best_loss:best_loss=loss;best=parameters[:]
        for i,g in enumerate(gradient):
            if not math.isfinite(g):raise ValueError("Nonfinite gradient")
            first[i]=.9*first[i]+.1*g;second[i]=.999*second[i]+.001*g*g
            parameters[i]-=.025*(first[i]/(1-.9**step))/(math.sqrt(second[i]/(1-.999**step))+1e-8)
        parameters[0]=max(-1,min(1.2,parameters[0]));parameters[1]=max(-.3,min(.6,parameters[1]));parameters[2]=max(-.5,min(.5,parameters[2]));parameters[3]=max(-.15,min(.035,parameters[3]))
        for offset in (4,4+size):
            mean=statistics.mean(parameters[offset:offset+size])
            for j in range(offset,offset+size):parameters[j]=max(-1.2,min(1.2,parameters[j]-mean))
            parameters[0]+=mean
    if best is None:raise ValueError("Training failed")
    return {"teams":teams,"parameters":best,"ratings":ratings,"counts":counts,
            "trained_until":latest.isoformat(),"loss_initial":initial,"loss_final":best_loss,
            "iterations":160,"converged":False,"optimization":"bounded_adam_fixed_budget"}


def _hybrid_grid(model, home, away):
    import math
    home,away=_hybrid_team(home),_hybrid_team(away)
    teams=model["teams"]
    if home not in teams or away not in teams or min(model["counts"].get(home,0),model["counts"].get(away,0))<5:return None
    hi,ai=teams.index(home),teams.index(away);size=len(teams);p=model["parameters"]
    feature=max(-1.5,min(1.5,(model["ratings"].get(home,1500)-model["ratings"].get(away,1500))/400))
    lh=math.exp(max(-2.3,min(math.log(5),p[0]+p[1]+p[4+hi]+p[4+size+ai]+p[2]*feature)))
    la=math.exp(max(-2.3,min(math.log(5),p[0]+p[4+ai]+p[4+size+hi]-p[2]*feature)))
    ph=[math.exp(-lh)*lh**g/math.factorial(g) for g in range(25)]
    pa=[math.exp(-la)*la**g/math.factorial(g) for g in range(25)]
    grid=[(h,a,ph[h]*pa[a]*_hybrid_tau(h,a,lh,la,p[3])[0]) for h in range(25) for a in range(25)]
    mass=sum(v for _,_,v in grid)
    if mass<=0 or any(v<0 for _,_,v in grid):raise ValueError("Invalid grid")
    return [(h,a,v/mass) for h,a,v in grid],lh,la


def _hybrid_result_probability(grid,target):
    return sum(v for h,a,v in grid if (h>a if target=="home" else a>h if target=="away" else h==a))


def _hybrid_adjust(probability,temperature):
    import math
    p=max(1e-6,min(1-1e-6,probability))
    return 1/(1+math.exp(-math.log(p/(1-p))/temperature))


def _hybrid_validation(model,history,rows):
    # Goal parameters stay fixed; Elo receives only earlier confirmed results.
    import copy
    observations=[]
    for row in rows:
        past=[r for r in history if r["known_at"]<row["date"]]
        _,ratings,counts=_hybrid_elo(past)
        current={**model,"ratings":ratings,"counts":counts}
        predicted=_hybrid_grid(current,row["home"],row["away"])
        observation=row.get("observation")
        if predicted and observation:
            target=observation["target"]
            truth=1 if (row["hg"]>row["ag"] if target=="home" else row["ag"]>row["hg"] if target=="away" else row["hg"]==row["ag"]) else 0
            observations.append((observation["probability"],_hybrid_result_probability(predicted[0],target),truth,row["id"]))
    return observations


def _hybrid_metrics(observations,weight=0.,temperature=1.):
    import math
    losses,briers=[],[]
    for market,sport,truth,_ in observations:
        p=_hybrid_adjust((1-weight)*market+weight*sport,temperature)
        losses.append(-math.log(p if truth else 1-p));briers.append((p-truth)**2)
    return {"n":len(losses),"log_loss":statistics.mean(losses) if losses else None,
            "brier":statistics.mean(briers) if briers else None,"losses":losses}


def _hybrid_block_interval(observations, differences, history, repetitions=500):
    """Paired fixture comparison, resampled by UTC match day (not market)."""
    import random
    dates = {row["id"]: row["date"][:10] for row in history}
    blocks = {}
    for observation, difference in zip(observations, differences):
        day = dates.get(observation[3])
        if day is not None:
            blocks.setdefault(day, []).append(difference)
    if len(blocks) < 20:
        return None, len(blocks)
    values = list(blocks.values())
    rng = random.Random(830)
    samples = []
    for _ in range(repetitions):
        sample = [v for _ in values for v in rng.choice(values)]
        samples.append(statistics.mean(sample))
    samples.sort()
    return samples[int(.025 * (len(samples)-1))], len(blocks)


def train_hybrid_models(records,as_of=None):
    import math, json
    as_of=as_of or datetime.now(timezone.utc)
    rows=hybrid_training_rows(records,as_of)
    grouped={}
    for row in rows:grouped.setdefault(row["league"],[]).append(row)
    output={}
    for league,history in grouped.items():
        history=history[-3000:]
        report={"version":HYBRID_VERSION,"sport_key":league,"mode":"shadow","automatic_promotion":False,
                "as_of":as_of.isoformat(),"fixtures":len(history),"status":"insufficient_history","model":None,
                "dataset_sha256":hashlib.sha256(json.dumps(history,sort_keys=True).encode()).hexdigest()}
        output[league]=report
        if len(history)<HYBRID_MIN_FIXTURES:continue
        # Imported scores have no demonstrable pre-match capture timestamp.
        # Fit for a limited prospective pilot, never fabricate a backtest.
        if any(r.get("bootstrap") for r in history):
            native = [r for r in history if not r.get("bootstrap")]
            split_at = int(len(native)*.6)
            native_usable = (len(native) >= HYBRID_MIN_FIXTURES and split_at < len(native)
                and sum(r["known_at"] < native[split_at]["date"] for r in native[:split_at]) >= 120)
            if not native_usable:
                report.update(_fit_bootstrap_pilot(history, as_of))
                continue
            history = native
            report["fixtures"] = len(history)
            report["dataset_sha256"] = hashlib.sha256(json.dumps(history,sort_keys=True).encode()).hexdigest()
        teams={r[k] for r in history for k in ("home","away")}
        if not 6<=len(teams)<=80:
            report["status"]="heterogeneous_competition";continue
        a,b=int(len(history)*.6),int(len(history)*.8)
        # Keep all simultaneous fixtures on the same side of each boundary.
        while a>0 and history[a-1]["date"]==history[a]["date"]:a-=1
        while b>0 and history[b-1]["date"]==history[b]["date"]:b-=1
        if a<120 or b-a<30 or len(history)-b<30:continue
        training=[r for r in history[:a] if r["known_at"]<history[a]["date"]]
        pre_eval=[r for r in history[:b] if r["known_at"]<history[b]["date"]]
        if len(training)<120:continue
        try:
            first=_hybrid_fit(training)
            calibration=_hybrid_validation(first,history,history[a:b])
            # Calibration is selected on the middle segment only. Evaluation is untouched.
            candidates=[(0.,1.)]+[(w,t) for w in (.1,.2,.3) for t in (.9,1.,1.1)]
            chosen=min(candidates,key=lambda wt:(_hybrid_metrics(calibration,*wt)["log_loss"],wt[0],abs(wt[1]-1))) if len(calibration)>=HYBRID_MIN_EVAL else (0.,1.)
            evaluation_model=_hybrid_fit(pre_eval)
            evaluation=_hybrid_validation(evaluation_model,history,history[b:])
            baseline=_hybrid_metrics(evaluation);challenger=_hybrid_metrics(evaluation,*chosen)
            differences=[a-b for a,b in zip(baseline["losses"],challenger["losses"])]
            interval_low, evaluation_days = _hybrid_block_interval(evaluation, differences, history[b:])
            report.update(status="shadow_ready",model=_hybrid_fit(history),blend_weight=chosen[0],temperature=chosen[1],
                calibration_matches=len(calibration),evaluation_matches=len(evaluation),
                baseline={k:v for k,v in baseline.items() if k!="losses"},
                challenger={k:v for k,v in challenger.items() if k!="losses"},
                paired_logloss_gain_ci95_low=interval_low,
                interval_method="paired_UTC_day_block_bootstrap_500", evaluation_days=evaluation_days,
                improvement_candidate=bool(len(evaluation)>=HYBRID_MIN_EVAL and len(calibration)>=HYBRID_MIN_EVAL
                    and chosen[0]>0 and interval_low is not None and interval_low>0
                    and challenger["brier"]<=baseline["brier"]),
                split={"training_end":history[a]["date"],"calibration_end":history[b]["date"]})
        except Exception as exc:
            report.update(status="training_failed",error=type(exc).__name__)
    return output


def _hybrid_shadow(match,stats_map=None):
    import math
    result={"version":HYBRID_VERSION,"mode":"shadow","status":"market_only","calibrated":False,"candidates":[]}
    league=str(match.get("sport_key") or "")
    report=(stats_map or {}).get("__hybrid_models__",{}).get(league)
    if not league.startswith("soccer_"):
        result["reason"]="sport_model_not_available";return result
    if not report or not report.get("model"):
        result["reason"]="insufficient_confirmed_league_history";return result
    kickoff=_hybrid_dt(match.get("commence_time"));as_of=_hybrid_dt(report.get("as_of"));now=datetime.now(timezone.utc)
    if not kickoff or not as_of or not as_of<now<kickoff or (now-as_of).days>7:
        result["reason"]="stale_or_inapplicable_model";return result
    prediction=_hybrid_grid(report["model"],match.get("home_team"),match.get("away_team"))
    if not prediction:
        result["reason"]="team_history_insufficient";return result
    grid,lh,la=prediction
    groups={}
    for book in match.get("bookmakers",[]) or []:
        book_id=str(book.get("key") or book.get("title") or "")
        if not book_id:continue
        h2h_reference={}
        for raw_market in book.get("markets",[]) or []:
            if raw_market.get("key")=="h2h":
                h2h_reference={str(o.get("name")):_hybrid_number(o.get("price")) for o in raw_market.get("outcomes",[]) or []}
                if set(h2h_reference)=={match.get("home_team"),match.get("away_team"),"Draw"} and all(p and p>1 for p in h2h_reference.values()):
                    overround=sum(1/p for p in h2h_reference.values())
                    h2h_reference={k:(1/p)/overround for k,p in h2h_reference.items()}
                else:h2h_reference={}
                break
        for market in book.get("markets",[]) or []:
            key=market.get("key")
            if key not in ("h2h","totals","btts","double_chance","draw_no_bet"):continue
            lines={}
            for outcome in market.get("outcomes",[]) or []:
                point=_hybrid_number(outcome.get("point")) if key=="totals" else None
                price=_hybrid_number(outcome.get("price"));name=str(outcome.get("name") or "")
                if price and price>1 and name:lines.setdefault(point,{})[name]=price
            expected={match.get("home_team"),match.get("away_team"),"Draw"} if key=="h2h" else {"Over","Under"} if key=="totals" else {"1X","X2","12"} if key=="double_chance" else {match.get("home_team"),match.get("away_team")} if key=="draw_no_bet" else {"Yes","No"}
            for point,quotes in lines.items():
                if set(quotes)!=expected or key=="totals" and (point is None or point%1!=.5):continue
                margin=sum(1/price for price in quotes.values())
                for name,price in quotes.items():
                    push=0.
                    reference=(1/price)/margin
                    if key=="double_chance":
                        # These outcomes overlap: summing inverse odds and normalizing
                        # to one would be wrong. Use this bookmaker's 1X2 reference.
                        if not h2h_reference:continue
                        covered={"1X":[match.get("home_team"),"Draw"],"X2":["Draw",match.get("away_team")],"12":[match.get("home_team"),match.get("away_team")]}[name]
                        reference=sum(h2h_reference[n] for n in covered)
                        targets=["home" if n==match.get("home_team") else "away" if n==match.get("away_team") else "draw" for n in covered]
                        probability=sum(_hybrid_result_probability(grid,t) for t in targets)
                    elif key=="draw_no_bet":
                        push=_hybrid_result_probability(grid,"draw")
                        probability=_hybrid_result_probability(grid,"home" if name==match.get("home_team") else "away")/(1-push)
                    elif key=="h2h":
                        target="home" if name==match.get("home_team") else "away" if name==match.get("away_team") else "draw"
                        probability=_hybrid_result_probability(grid,target)
                    elif key=="totals":probability=sum(v for h,a,v in grid if (h+a>point if name=="Over" else h+a<point))
                    else:probability=sum(v for h,a,v in grid if (h>0 and a>0 if name=="Yes" else h==0 or a==0))
                    entry=groups.setdefault((key,point,name),{"probs":{},"sport":probability,"push":push,"odds":0,"bookmaker":None})
                    entry["probs"][book_id]=reference
                    if price>entry["odds"]:entry.update(odds=price,bookmaker=book.get("title") or book_id)
    for (key,point,name),entry in groups.items():
        market=statistics.median(entry["probs"].values())
        # The learned blend/temperature has only been calibrated on 1X2.
        weight=report.get("blend_weight",0) if key=="h2h" else .2
        probability=_hybrid_adjust((1-weight)*market+weight*entry["sport"],report.get("temperature",1) if key=="h2h" else 1)
        result["candidates"].append({"market":key,"point":point,"pick":name,"odds":entry["odds"],"bookmaker":entry["bookmaker"],
            "num_books":len(entry["probs"]),"market_probability":round(market*100,2),"sport_probability":round(entry["sport"]*100,2),
            "experimental_probability":round(probability*100,2),
            "push_probability":round(entry["push"]*100,2),
            "probability_basis":"conditional_on_no_draw" if key=="draw_no_bet" else "unconditional",
            "expected_return":round((1-entry["push"])*(probability*entry["odds"]-1),4),
            "sport_weight":weight,"calibration_available":key=="h2h" and report.get("calibration_matches",0)>=HYBRID_MIN_EVAL})
    result["candidates"].sort(key=lambda p:p["expected_return"],reverse=True)
    result.update(status="experimental" if groups else "market_only",reason="trained_dc_elo" if groups else "no_supported_quoted_market",
        trained_as_of=as_of.isoformat(),generated_at=now.isoformat(),as_of=now.isoformat(),
        expected_goals={"home":round(lh,3),"away":round(la,3)},
        training_fixtures=report.get("fixtures"),evaluation=report.get("challenger"),baseline=report.get("baseline"),
        improvement_candidate=report.get("improvement_candidate",False),automatic_promotion=False)
    return result


# Resolve the existing wrapper's shadow hook without modifying the public engine.
_legacy_poisson_shadow_analysis = _shadow_analysis
_shadow_analysis = _hybrid_shadow



# Independent observational models. Public analyze_all/analyze_match are untouched.
# Reports distinguish retrospective score-only tests from prospective market tests.
OBSERVED_MODEL_VERSION = "observed-sports-1"


def _observed_scope(row):
    key=str(row.get("sport_key") or "")
    if row.get("sport")=="football":return key
    if row.get("sport")=="basketball":return key
    if row.get("sport")=="tennis":
        return "tennis_wta" if "wta" in key else "tennis_atp" if "atp" in key else key
    return None


def _observed_rows(records,as_of):
    # A historical file supplies outcomes, not an authenticated publication log.
    # Retrospective evaluation assumes availability the following UTC day, and
    # explicitly labels this assumption. Live tests use real capture timestamps.
    from stats_service import entity_name
    unique={};conflicts=set()
    for raw in records:
        if raw.get("conflicting"):continue
        date=_hybrid_dt(raw.get("date"));observed=_hybrid_dt(raw.get("score_observed_at") or raw.get("first_observed_at"))
        sport=raw.get("sport");scope=_observed_scope(raw)
        if not date or not observed or date>=as_of or observed>as_of or (as_of-date).days>1095 or not scope:continue
        h,a=entity_name(raw.get("home_team"),sport),entity_name(raw.get("away_team"),sport)
        hg,ag=_hybrid_number(raw.get("score_home")),_hybrid_number(raw.get("score_away"))
        if not h or not a or h==a or hg is None or ag is None or min(hg,ag)<0 or hg!=int(hg) or ag!=int(ag):continue
        if sport=="football" and max(hg,ag)>20:continue
        if sport in ("basketball","tennis") and hg==ag:continue
        identity=(scope,date.date().isoformat(),h,a)
        if identity in unique and (unique[identity]["hg"],unique[identity]["ag"])!=(hg,ag):conflicts.add(identity);continue
        availability=(date.replace(hour=0,minute=0,second=0,microsecond=0)+timedelta(days=1))
        unique[identity]={"id":str(raw.get("_id")),"league":scope,"sport":sport,"date":date.isoformat(),"known_at":availability.isoformat(),"home":h,"away":a,"hg":int(hg),"ag":int(ag),"surface":raw.get("surface"),"observation":None}
    return sorted((v for k,v in unique.items() if k not in conflicts),key=lambda r:(r["date"],r["id"]))


def _observed_elo_replay(rows,k=20.,home_advantage=0.,surface=None):
    import heapq,math
    ratings={};counts={};surface_ratings={};surface_counts={};queue=[];predictions=[]
    def apply(row):
        h,a=row['home'],row['away'];rh,ra=ratings.get(h,1500.),ratings.get(a,1500.)
        expected=1/(1+10**((ra-rh-home_advantage)/400));outcome=float(row['hg']>row['ag'])
        delta=k*(outcome-expected);ratings[h]=rh+delta;ratings[a]=ra-delta;counts[h]=counts.get(h,0)+1;counts[a]=counts.get(a,0)+1
        if row.get('surface'):
            table=surface_ratings.setdefault(row['surface'],{});cnt=surface_counts.setdefault(row['surface'],{});sh,sa=table.get(h,1500.),table.get(a,1500.)
            d=k*(outcome-1/(1+10**((sa-sh)/400)));table[h]=sh+d;table[a]=sa-d;cnt[h]=cnt.get(h,0)+1;cnt[a]=cnt.get(a,0)+1
    for i,row in enumerate(rows):
        while queue and queue[0][0]<row['date']:apply(heapq.heappop(queue)[2])
        h,a=row['home'],row['away'];diff=ratings.get(h,1500.)-ratings.get(a,1500.)
        court=row.get('surface')
        if surface and court:
            table=surface_ratings.get(court,{}) ;cnt=surface_counts.get(court,{})
            weight=min(cnt.get(h,0),cnt.get(a,0))/(min(cnt.get(h,0),cnt.get(a,0))+20)
            diff=(1-weight)*diff+weight*(table.get(h,1500.)-table.get(a,1500.))
        p=1/(1+10**(-(diff+home_advantage)/400))
        predictions.append((max(1e-6,min(1-1e-6,p)),int(row['hg']>row['ag']),min(counts.get(h,0),counts.get(a,0))))
        heapq.heappush(queue,(row['known_at'],i,row))
    while queue:apply(heapq.heappop(queue)[2])
    return predictions,{"ratings":ratings,"counts":counts,"surface_ratings":surface_ratings,"surface_counts":surface_counts,"k":k,"home_advantage":home_advantage}


def _observed_binary_score(values):
    import math
    values=[(p,y) for p,y,n in values if n>=5]
    return {"n":len(values),"brier":statistics.mean((p-y)**2 for p,y in values) if values else None,
            "log_loss":statistics.mean(-math.log(p if y else 1-p) for p,y in values) if values else None}


def train_observed_models(records,as_of=None):
    import math,json
    as_of=as_of or datetime.now(timezone.utc);rows=_observed_rows(records,as_of);grouped={}
    for row in rows:grouped.setdefault(row['league'],[]).append(row)
    reports={}
    for league,history in grouped.items():
        history=history[-1800:];sport=history[0]['sport'];cut=int(len(history)*.7)
        while cut>0 and cut<len(history) and history[cut-1]['date'][:10]==history[cut]['date'][:10]:cut-=1
        report={"version":OBSERVED_MODEL_VERSION,"sport_key":league,"sport":sport,"as_of":as_of.isoformat(),"fixtures":len(history),"mode":"shadow","automatic_promotion":False,"status":"insufficient_history","model":None,"availability_assumption":"score_available_next_UTC_day_for_retrospective_only","dataset_sha256":hashlib.sha256(json.dumps(history,sort_keys=True).encode()).hexdigest(),"market_benchmark_available":False}
        reports[league]=report
        if len(history)<120 or cut<60 or len(history)-cut<30:continue
        train=history[:cut];evaluation=history[cut:];boundary=evaluation[0]['date']
        train=[r for r in train if r['known_at']<boundary]
        try:
            if sport=='football':
                if not 6<=len({r[k] for r in train for k in ('home','away')})<=80:continue
                model=_hybrid_fit(train);values=[]
                for row in evaluation:
                    past=[r for r in history if r['known_at']<row['date']];_,ratings,counts=_hybrid_elo(past)
                    prediction=_hybrid_grid({**model,'ratings':ratings,'counts':counts},row['home'],row['away'])
                    if not prediction:continue
                    grid=prediction[0];probs=[_hybrid_result_probability(grid,t) for t in ('home','draw','away')];truth=0 if row['hg']>row['ag'] else 1 if row['hg']==row['ag'] else 2
                    values.append((-math.log(max(1e-9,probs[truth])),sum((p-int(i==truth))**2 for i,p in enumerate(probs))))
                metric={'n':len(values),'log_loss':statistics.mean(v[0] for v in values) if values else None,'brier':statistics.mean(v[1] for v in values) if values else None,'classes':3}
                fitted=_hybrid_fit(history);model_type='dixon_coles_elo'
            else:
                # Tune only before the untouched final 30%; no future scores in
                # a feature, including simultaneous fixtures and delayed results.
                middle=int(len(train)*.7);choices=[]
                for k in (10.,20.,40.):
                    for adv in ((0.,) if sport=='tennis' else (0.,50.,80.)):
                        predictions,_=_observed_elo_replay(train,k,adv,surface=sport=='tennis');score=_observed_binary_score(predictions[middle:])
                        if score['n']>=15:choices.append((score['log_loss'],k,adv))
                _,k,adv=min(choices) if choices else (0,20.,0. if sport=='tennis' else 50.)
                predictions,fitted=_observed_elo_replay(history,k,adv,surface=sport=='tennis');metric={**_observed_binary_score(predictions[cut:]),'classes':2};model_type='surface_elo' if sport=='tennis' else 'basketball_elo'
            report.update(status='shadow_ready',model=fitted,model_type=model_type,retrospective=metric,split_date=boundary,calibrated=False)
        except Exception as exc:report.update(status='training_failed',error_type=type(exc).__name__)
    return reports


def observed_model_forecast(match,registry,now=None):
    import math
    from stats_service import entity_name,enrichment_sport
    now=now or datetime.now(timezone.utc);kickoff=_hybrid_dt(match.get('commence_time'));sport=enrichment_sport(match);scope=_observed_scope({**match,'sport':sport})
    report=registry.get(scope,{})
    if not kickoff or not now<kickoff or report.get('status')!='shadow_ready' or not report.get('model'):return None
    trained=_hybrid_dt(report.get('as_of'))
    if not trained or trained>now or (now-trained).days>7:return None
    h,a=entity_name(match.get('home_team'),sport),entity_name(match.get('away_team'),sport);model=report['model'];sport_probs=None
    if sport=='football':
        prediction=_hybrid_grid(model,h,a)
        if prediction:sport_probs={match['home_team']:_hybrid_result_probability(prediction[0],'home'),'Draw':_hybrid_result_probability(prediction[0],'draw'),match['away_team']:_hybrid_result_probability(prediction[0],'away')}
    elif sport in ('tennis','basketball') and min(model['counts'].get(h,0),model['counts'].get(a,0))>=5:
        diff=model['ratings'][h]-model['ratings'][a];surface=match.get('surface')
        if sport=='tennis' and surface in ('hard','clay','grass','indoor_hard'):
            table=model.get('surface_ratings',{}).get(surface,{}) ;cnt=model.get('surface_counts',{}).get(surface,{})
            weight=min(cnt.get(h,0),cnt.get(a,0))/(min(cnt.get(h,0),cnt.get(a,0))+20);diff=(1-weight)*diff+weight*(table.get(h,1500)-table.get(a,1500))
        p=1/(1+10**(-(diff+model.get('home_advantage',0))/400));sport_probs={match['home_team']:p,match['away_team']:1-p}
    if not sport_probs:return None
    refs={name:[] for name in sport_probs};seen_books=set()
    for book in match.get('bookmakers',[]) or []:
        book_id=str(book.get('key') or book.get('title') or '').strip().lower()
        if not book_id or book_id in seen_books:continue
        for market in book.get('markets',[]) or []:
            if market.get('key')!='h2h':continue
            prices={o.get('name'):_hybrid_number(o.get('price')) for o in market.get('outcomes',[]) if isinstance(o,dict)}
            if set(prices)!=set(sport_probs) or not all(p and p>1 for p in prices.values()):continue
            total=sum(1/p for p in prices.values())
            for name,price in prices.items():refs[name].append((1/price)/total)
            seen_books.add(book_id)
            break
    if not all(refs.values()):return None
    market={k:statistics.median(v) for k,v in refs.items()};total=sum(market.values());market={k:v/total for k,v in market.items()}
    return {'version':OBSERVED_MODEL_VERSION,'model_key':scope,'model_type':report['model_type'],'trained_as_of':report['as_of'],'captured_at':now.isoformat(),'commence_time':match['commence_time'],'match_id':str(match.get('id') or match.get('match_id')),'sport_key':match.get('sport_key'),'sport':sport,'home_team':match['home_team'],'away_team':match['away_team'],'sport_probabilities':sport_probs,'market_probabilities':market,'mode':'shadow','automatic_promotion':False,'calibrated':False}




# Public activation is a bounded pilot, not a claim of established superiority.
# Missing/stale models always retain the existing market selections and fixtures.
PUBLIC_HYBRID_REVISION = "probability-first-2026-11-06"

# Explicit same-club aliases only. No fuzzy matching across clubs or teams.
_BOOTSTRAP_ALIAS_GROUPS = {
    'Arsenal': ['Arsenal FC'], 'Aston Villa': ['Aston Villa FC'],
    'Bournemouth': ['AFC Bournemouth'], 'Brentford': ['Brentford FC'],
    'Brighton and Hove Albion': ['Brighton & Hove Albion', 'Brighton & Hove Albion FC', 'Brighton'],
    'Burnley': ['Burnley FC'], 'Chelsea': ['Chelsea FC'], 'Crystal Palace': ['Crystal Palace FC'],
    'Everton': ['Everton FC'], 'Fulham': ['Fulham FC'], 'Leeds United': ['Leeds United FC'],
    'Liverpool': ['Liverpool FC'], 'Manchester City': ['Manchester City FC', 'Man City'],
    'Manchester United': ['Manchester United FC', 'Man United'],
    'Newcastle United': ['Newcastle United FC'], 'Nottingham Forest': ['Nottingham Forest FC'],
    'Sunderland': ['Sunderland AFC'], 'Tottenham Hotspur': ['Tottenham Hotspur FC', 'Tottenham'],
    'West Ham United': ['West Ham United FC'], 'Wolverhampton Wanderers': ['Wolverhampton Wanderers FC', 'Wolves'],
    'Southampton': ['Southampton FC'], 'Leicester City': ['Leicester City FC'],
    'Coventry City': ['Coventry City FC'], 'Hull City': ['Hull City AFC'],
    'Ipswich Town': ['Ipswich Town FC'], 'Luton Town': ['Luton Town FC'],
    'Lille': ['Lille OSC', 'LOSC Lille'], 'Rennes': ['Stade Rennais FC 1901', 'Stade Rennais FC', 'Stade Rennais'],
    'Marseille': ['Olympique de Marseille', 'Olympique Marseille'], 'Lyon': ['Olympique Lyonnais'],
    'Lens': ['Racing Club de Lens', 'RC Lens'], 'Paris Saint Germain': ['Paris Saint-Germain FC', 'Paris Saint-Germain', 'PSG'],
    'Strasbourg': ['RC Strasbourg Alsace', 'Racing Strasbourg'], 'Toulouse': ['Toulouse FC'],
    'Nantes': ['FC Nantes'], 'Brest': ['Stade Brestois 29', 'Stade Brestois'],
    'Monaco': ['AS Monaco FC', 'AS Monaco'], 'Nice': ['OGC Nice'],
    'Auxerre': ['AJ Auxerre'], 'Angers': ['Angers SCO'], 'Le Havre': ['Le Havre AC'],
    'Metz': ['FC Metz'], 'Lorient': ['FC Lorient'], 'Saint Etienne': ['AS Saint-Etienne'],
    'Reims': ['Stade de Reims'], 'Montpellier': ['Montpellier HSC'], 'Paris FC': [],
    'Bayern Munich': ['FC Bayern München', 'Bayern München', 'Bayern Munchen'],
    'Borussia Dortmund': ['BV Borussia 09 Dortmund', 'BVB Dortmund'],
    'Bayer Leverkusen': ['Bayer 04 Leverkusen'], 'RB Leipzig': ['RasenBallsport Leipzig'],
    'Eintracht Frankfurt': [], 'Freiburg': ['SC Freiburg'], 'Stuttgart': ['VfB Stuttgart'],
    'Hoffenheim': ['TSG 1899 Hoffenheim', 'TSG Hoffenheim'], 'Wolfsburg': ['VfL Wolfsburg'],
    'Mainz': ['1. FSV Mainz 05', 'FSV Mainz 05', 'Mainz 05'], 'Augsburg': ['FC Augsburg'],
    'Werder Bremen': ['SV Werder Bremen'], 'Union Berlin': ['1. FC Union Berlin', 'FC Union Berlin'],
    'Borussia Monchengladbach': ['Borussia Mönchengladbach', 'Borussia M.Gladbach'],
    'Hamburger SV': ['Hamburg'], 'FC Koln': ['1. FC Köln', 'FC Köln', 'Cologne'],
    'Heidenheim': ['1. FC Heidenheim 1846', '1. FC Heidenheim', 'FC Heidenheim'],
    'St Pauli': ['FC St. Pauli', 'St. Pauli'], 'Bochum': ['VfL Bochum 1848', 'VfL Bochum'],
    'Holstein Kiel': ['KSV Holstein Kiel'], 'Darmstadt': ['SV Darmstadt 98'],
    'Real Madrid': ['Real Madrid CF'], 'Barcelona': ['FC Barcelona'],
    'Atletico Madrid': ['Club Atlético de Madrid', 'Atlético Madrid', 'Atlético de Madrid'],
    'Athletic Bilbao': ['Athletic Club', 'Athletic Club Bilbao'],
    'Real Betis': ['Real Betis Balompié'], 'Villarreal': ['Villarreal CF'],
    'Valencia': ['Valencia CF'], 'Sevilla': ['Sevilla FC'], 'Getafe': ['Getafe CF'],
    'Girona': ['Girona FC'], 'Espanyol': ['RCD Espanyol'], 'Mallorca': ['RCD Mallorca'],
    'Celta Vigo': ['RC Celta de Vigo', 'Celta de Vigo'], 'Osasuna': ['CA Osasuna'],
    'Alaves': ['Deportivo Alavés'], 'Elche': ['Elche CF'], 'Levante': ['Levante UD'],
    'Real Oviedo': [], 'Las Palmas': ['UD Las Palmas'], 'Leganes': ['CD Leganés'],
    'Real Valladolid': ['Real Valladolid CF'], 'Granada': ['Granada CF'],
    'Almeria': ['UD Almería'], 'Cadiz': ['Cádiz CF'],
    'Inter Milan': ['FC Internazionale Milano', 'Internazionale', 'Inter'],
    'AC Milan': ['AC Milan', 'Milan'], 'AS Roma': ['AS Roma', 'Roma'],
    'Napoli': ['SSC Napoli'], 'Lazio': ['SS Lazio'], 'Juventus': ['Juventus FC'],
    'Atalanta': ['Atalanta BC'], 'Bologna': ['Bologna FC 1909', 'Bologna FC'],
    'Fiorentina': ['ACF Fiorentina'], 'Torino': ['Torino FC'], 'Genoa': ['Genoa CFC'],
    'Udinese': ['Udinese Calcio'], 'Lecce': ['US Lecce'], 'Cagliari': ['Cagliari Calcio'],
    'Parma': ['Parma Calcio 1913'], 'Como': ['Como 1907'], 'Sassuolo': ['US Sassuolo Calcio', 'US Sassuolo'],
    'Cremonese': ['US Cremonese'], 'Pisa': ['Pisa Sporting Club', 'Pisa SC'],
    'Hellas Verona': ['Hellas Verona FC', 'Verona'], 'Empoli': ['Empoli FC'],
    'Monza': ['AC Monza'], 'Venezia': ['Venezia FC'], 'Frosinone': ['Frosinone Calcio'],
    'Salernitana': ['US Salernitana 1919'],
}


def _bootstrap_alias_key(value):
    import unicodedata
    return ''.join(c for c in unicodedata.normalize('NFKD', str(value)).casefold()
                   if c.isalnum() and not unicodedata.combining(c))


_BOOTSTRAP_TEAM_ALIASES = {
    _bootstrap_alias_key(name): _bootstrap_alias_key(canonical)
    for canonical, names in _BOOTSTRAP_ALIAS_GROUPS.items() for name in [canonical]+names
}


def _fit_bootstrap_pilot(history, as_of):
    teams = {r[k] for r in history for k in ('home', 'away')}
    latest = max(_hybrid_dt(r['date']) for r in history)
    if not 6 <= len(teams) <= 80:
        return {'status': 'heterogeneous_competition', 'model': None}
    if (as_of-latest).days > 90:
        return {'status': 'stale_bootstrap_history', 'model': None, 'latest_fixture_at': latest.isoformat()}
    try:
        model = _hybrid_fit(history)
    except Exception as exc:
        return {'status': 'training_failed', 'model': None, 'error': type(exc).__name__}
    # No probabilities/odds fabricated for these source scores. No retrospective
    # accuracy is claimed, because availability at historical kickoff is unknown.
    return {'status': 'shadow_ready', 'model': model, 'model_type': 'dixon_coles_bootstrap_pilot',
            'training_origin': 'openfootball_plus_confirmed_native_scores',
            'bootstrap_fixtures': sum(bool(r.get('bootstrap')) for r in history),
            'latest_fixture_at': latest.isoformat(), 'blend_weight': .1, 'temperature': 1.,
            'calibration_matches': 0, 'evaluation_matches': 0, 'improvement_candidate': False,
            'historical_performance_proven': False, 'prospective_evaluation_required': True,
            'validation_reason': 'imported_scores_have_no_verified_historical_capture_time'}


def _risk_profile(candidate, model_disagreement=None):
    probability = _hybrid_number(candidate.get("model_probability"))
    stability = _hybrid_number(candidate.get("stability_score")) or 0.
    books = int(candidate.get("num_books") or 0)
    basis = candidate.get("probability_basis", "unconditional")
    push = _hybrid_number(candidate.get("push_probability"))
    quality = "strong" if books >= 5 and stability >= 85 else "moderate" if books >= 2 and stability >= 65 else "limited"
    if model_disagreement is not None and model_disagreement >= 15:
        quality = "limited"
    elif model_disagreement is not None and model_disagreement >= 8 and quality == "strong":
        quality = "moderate"
    loss = None
    if probability is not None and 0 <= probability <= 100:
        if basis == "unconditional":
            loss = 100-probability
        elif basis == "conditional_on_no_draw" and push is not None and 0 <= push <= 100:
            loss = (1-push/100)*(100-probability)
    if loss is None:
        label, reason = "unknown", "refund_probability_unavailable"
    elif loss <= 28 and quality != "limited":
        label, reason = "safe", "lower_estimated_loss_with_supported_data"
    elif loss <= 45:
        label, reason = "value", "moderate_estimated_loss_or_limited_data"
    else:
        label, reason = "risky", "higher_estimated_loss"
    # A short price alone cannot produce a prudent label. Quality can downgrade
    # a probable event without changing its numerical probability artificially.
    candidate.update(label=label, risk_level=label, analysis_quality=quality,
        estimated_loss_probability=round(loss, 1) if loss is not None else None,
        risk_reason=reason, risk_policy_version="loss-and-evidence-1",
        risk_is_estimated=True, quote_freshness_verified=False,
        model_market_disagreement=round(model_disagreement,1) if model_disagreement is not None else None)
    return candidate


def _public_hybrid_and_risk(match, result, stats_map):
    import copy, os
    mode = os.environ.get("WNPULSE_HYBRID_MODE", "pilot").strip().lower()
    if mode not in ("off", "pilot", "validated"):
        mode = "off"
    shadow = result.get("shadow_analysis") or {}
    report = stats_map.get("__hybrid_models__", {}).get(str(match.get("sport_key") or "")) or {}
    use_model = (mode != "off" and shadow.get("status") == "experimental"
        and report.get("version") == HYBRID_VERSION
        and report.get("status") == "shadow_ready"
        and int(report.get("fixtures") or 0) >= HYBRID_MIN_FIXTURES)
    indexed = {(c.get("market"), c.get("pick"), c.get("point")): c
               for c in shadow.get("candidates", [])}
    markets = [copy.deepcopy(m) for m in result.get("markets", [])]
    applied = 0
    for market in markets:
        source = indexed.get((market.get("market"), market.get("pick_raw"), market.get("pick_point")))
        disagreement = None
        if source:
            market_p = _hybrid_number(source.get("market_probability"))
            sport_p = _hybrid_number(source.get("sport_probability"))
            if market_p is not None and sport_p is not None:
                disagreement = abs(sport_p-market_p)
                validated = bool(report.get("improvement_candidate") and source.get("calibration_available")
                    and report.get("interval_method") == "paired_UTC_day_block_bootstrap_500")
                if use_model and (mode == "pilot" or validated):
                    # Retrospective 1X2 evidence does not validate other markets.
                    weight = float(report.get("blend_weight") or 0) if validated else .10
                    weight = max(0., min(.30 if validated else .10, weight))
                    p = (1-weight)*market_p + weight*sport_p
                    if market.get("probability_basis") == "conditional_on_no_draw":
                        market_push = _hybrid_number(market.get("push_probability"))
                        sport_push = _hybrid_number(source.get("push_probability"))
                        if market_push is not None and sport_push is not None:
                            push = (1-weight)*market_push + weight*sport_push
                            win = (1-weight)*(1-market_push/100)*market_p + weight*(1-sport_push/100)*sport_p
                            p = win/(1-push/100)
                            market["push_probability"] = push
                    if validated:
                        p = 100*_hybrid_adjust(p/100, float(report.get("temperature") or 1))
                    if weight > 0 and 0 < p < 100:
                        market.update(market_probability=market_p, sport_probability=sport_p,
                            model_probability=p, confidence=p, sport_weight=weight,
                            probability_source="hybrid_retrospective" if validated else "hybrid_pilot",
                            probability_validated=False, hybrid_applied=True,
                            hybrid_validation="retrospective_only" if validated else "experimental")
                        if market.get("probability_basis", "unconditional") == "unconditional":
                            market["estimated_win_probability"] = p
                        applied += 1
        _risk_profile(market, disagreement)
    # A 1X2 vector must sum to one even after per-outcome calibration.
    h2h = [m for m in markets if m.get("market") == "h2h"]
    names = {m.get("pick_raw") for m in h2h}
    if any(m.get("hybrid_applied") for m in h2h) and names == {match.get("home_team"), match.get("away_team"), "Draw"}:
        total = sum(m["model_probability"] for m in h2h)
        for m in h2h:
            m["model_probability"] = m["confidence"] = m["estimated_win_probability"] = 100*m["model_probability"]/total
    for market in markets:
        p = market["model_probability"]/100
        odds = float(market["pick_odds"])
        edge = 100*(p-1/odds)
        market["edge"] = round(edge, 2)
        if market.get("probability_basis", "unconditional") == "unconditional":
            market["expected_return"] = round(p*odds-1,4)
        elif market.get("probability_basis") == "conditional_on_no_draw" and market.get("push_probability") is not None:
            market["expected_return"] = round((1-market["push_probability"]/100)*(p*odds-1),4)
        _risk_profile(market, market.get("model_market_disagreement"))
        for key in ("confidence", "model_probability", "estimated_win_probability"):
            if market.get(key) is not None:
                market[key] = round(market[key],1)
        market["selection_score"] = market["wp_score"] = _wp_score(p,market.get("stability_score",0),edge,market.get("num_books",0))
    for candidate in markets:
        quote_at=_quote_timestamp_for(match,candidate)
        candidate['quote_updated_at'] = quote_at.isoformat() if quote_at else None
        age=(datetime.now(timezone.utc)-quote_at).total_seconds() if quote_at else None
        candidate['quote_status']='fresh' if age is not None and 0<=age<=21600 else 'stale' if age is not None else 'unknown'
    if markets:
        markets.sort(key=_market_sort_key, reverse=True)
        best = _choose_primary(markets)
        for key in ("pick", "pick_raw", "pick_point", "team", "pick_odds", "market", "market_label", "confidence",
                    "model_probability", "estimated_win_probability", "edge", "expected_return", "selection_score",
                    "wp_score", "num_books", "best_bookmaker", "stability_score", "probability_source",
                    "probability_validated", "probability_basis", "push_probability", "label", "risk_level",
                    "analysis_quality", "estimated_loss_probability", "risk_reason", "risk_policy_version", "quote_status", "quote_updated_at",
                    "risk_is_estimated", "quote_freshness_verified", "model_market_disagreement",
                    "market_probability", "sport_probability", "sport_weight", "hybrid_applied", "hybrid_validation"):
            result[key] = best.get(key)
        result["markets"] = markets
        result["recommendations"] = _top_recommendations(markets, limit=3)
        result["official_track_eligible"] = bool(best.get("label")=="safe" and best.get("edge",0)>=2
            and best.get("num_books",0)>=5 and 1.20<=best.get("pick_odds",0)<=2.20
            and not result.get("is_live") and not result.get("is_finished"))
    result["engine_revision"] = PUBLIC_HYBRID_REVISION
    result["public_hybrid"] = {"mode":mode,"applied_markets":applied,
        "status":"applied" if applied else "market_fallback",
        "reason":"eligible_statistical_model" if applied else "disabled_by_configuration" if mode == "off" else "retrospective_validation_not_met" if mode == "validated" and use_model else shadow.get("reason", "model_not_eligible"),
        "performance_improvement_proven":False}
    baseline = copy.deepcopy(result)
    challenger = _independent_football_markets(match, copy.deepcopy(result), stats_map)
    pair = _paired_forecast_snapshot(match, baseline, challenger)
    published = baseline if os.environ.get('WNPULSE_FOOTBALL_PROBABILITY_MODE', 'independent_pilot') == 'shadow' else challenger
    if pair:
        published['model_comparison'] = pair
    published['market_coverage']=_market_coverage(match,published)
    _describe_primary_policy(published)
    return published


# Independent football probabilities. Quotes price the selection; they do not
# determine the score distribution. Experimental until prospective validation.
_RUNTIME_FOOTBALL_MODELS = {}


def set_runtime_football_models(registry):
    global _RUNTIME_FOOTBALL_MODELS
    _RUNTIME_FOOTBALL_MODELS = dict(registry or {})


def _fresh_football_quotes(match, now):
    import copy
    books = []
    for original in match.get('bookmakers') or []:
        book = {k:v for k,v in original.items() if k!='markets'}
        markets = []
        for market in original.get('markets') or []:
            outcomes = []
            for outcome in market.get('outcomes') or []:
                at = _hybrid_dt(outcome.get('_quote_updated_at') if '_quote_updated_at' in outcome else (market.get('last_update') or original.get('last_update')))
                if at and 0 <= (now-at).total_seconds() <= 21600:
                    outcomes.append(copy.deepcopy(outcome))
            if outcomes:
                markets.append({**market, 'outcomes':outcomes})
        if markets:
            books.append({**book, 'markets':markets})
    return books


def _score_market_mass(grid, market, raw, point=None, team=None, home=None, away=None):
    point = _hybrid_number(point)
    if point is not None and abs(point*2-round(point*2)) > 1e-8:
        return None  # quarter stakes require a different settlement contract
    win = push = loss = 0.
    for h, a, probability in grid:
        margin = None
        if market == 'h2h':
            yes = h > a if raw == home else a > h if raw == away else h == a if raw == 'Draw' else None
        elif market == 'btts':
            yes = (h > 0 and a > 0) if raw == 'Yes' else not (h > 0 and a > 0) if raw == 'No' else None
        elif market == 'double_chance':
            yes = h >= a if raw == '1X' else a >= h if raw == 'X2' else h != a if raw == '12' else None
        elif market == 'draw_no_bet' and raw in (home, away):
            margin = h-a if raw == home else a-h
            yes = None
        elif market == 'spreads' and raw in (home, away) and point is not None:
            margin = (h-a if raw == home else a-h)+point
            yes = None
        elif market in ('totals', 'team_totals') and raw in ('Over', 'Under') and point is not None:
            goals = h+a if market == 'totals' else h if team == home else a if team == away else None
            if goals is None:
                return None
            margin = goals-point if raw == 'Over' else point-goals
            yes = None
        else:
            return None
        if margin is not None:
            if abs(margin) < 1e-9:
                push += probability
                continue
            yes = margin > 0
        if yes is None:
            return None
        if yes:
            win += probability
        else:
            loss += probability
    total = win+push+loss
    if total <= 0:
        return None
    return {'win': win/total, 'push': push/total, 'loss': loss/total}


def _market_evidence(candidate, report=None, model=None, match=None):
    report, model, match = report or {}, model or {}, match or {}
    counts = model.get('counts') or {}
    team_games = min(counts.get(_hybrid_team(match.get('home_team')), 0),
                     counts.get(_hybrid_team(match.get('away_team')), 0))
    latest = _hybrid_dt(report.get('latest_fixture_at'))
    lag = max(0, (datetime.now(timezone.utc)-latest).days) if latest else None
    fixtures = int(report.get('fixtures') or 0)
    independent = candidate.get('probability_source') == 'dixon_coles_pilot'
    if independent and fixtures >= 600 and team_games >= 20 and lag is not None and lag <= 14:
        evidence = 'rich'
    elif independent and fixtures >= HYBRID_MIN_FIXTURES and team_games >= 5:
        evidence = 'partial'
    else:
        evidence = 'limited'
    loss = _hybrid_number(candidate.get('estimated_loss_probability'))
    uncertainty = 'unassessed' if loss is None else 'contained' if loss <= 28 else 'intermediate' if loss <= 45 else 'high'
    candidate.update(evidence_level=evidence, uncertainty_level=uncertainty,
        evidence_fixtures=fixtures if independent else None,
        evidence_team_games=team_games if independent else None,
        latest_history_lag_days=lag if independent else None,
        display_policy_version='evidence-and-uncertainty-2')
    return candidate


def _quote_timestamp_for(match, candidate):
    stamps = []
    for book in match.get('bookmakers') or []:
        if (book.get('title') or book.get('key')) != candidate.get('best_bookmaker'):
            continue
        for market in book.get('markets') or []:
            if _canonical_market_key(market.get('key')) != candidate.get('market'):
                continue
            for outcome in market.get('outcomes') or []:
                name=_dc_outcome_code(outcome.get('name'),match.get('home_team'),match.get('away_team')) if candidate.get('market')=='double_chance' else outcome.get('name')
                if name != candidate.get('pick_raw'):
                    continue
                if outcome.get('point') != candidate.get('pick_point') or outcome.get('description') != candidate.get('team'):
                    continue
                price = _hybrid_number(outcome.get('price'))
                if price is None or abs(price-float(candidate.get('pick_odds') or 0)) > .011:
                    continue
                at = _hybrid_dt(outcome.get('_quote_updated_at') if '_quote_updated_at' in outcome else (market.get('last_update') or book.get('last_update')))
                if at:
                    stamps.append(at)
    return max(stamps) if stamps else None


def _diverse_market_choices(markets, limit=3):
    return _top_recommendations(markets, limit=limit)


def _verified_recent_score_grid(match, stats_map, now):
    """Independent recent-form challenger, never a production override."""
    import math
    stats = lookup_real_stats(stats_map or {}, match.get('home_team',''), match.get('away_team','')) or {}
    if stats.get('estimated_ai') or not stats.get('real_data_used'):
        return None
    kickoff = _hybrid_dt(match.get('commence_time'))
    if not kickoff or now >= kickoff:
        return None
    limited = bool(stats.get('history_limited_cup'))
    if limited and (stats['history_limited_cup'] != match.get('sport_key') or stats.get('history_cross_competition')
                    or not stats.get('history_fallback') or any(stats.get('history_'+side+'_competition') != match.get('sport_key') for side in ('home','away'))):
        return None
    def sample(side):
        unique = {}
        for row in stats.get('history_'+side) or []:
            if not isinstance(row, dict) or row.get('id') is None: continue
            date = _hybrid_dt(row.get('date'))
            gf, ga = _hybrid_number(row.get('goals_for')), _hybrid_number(row.get('goals_against'))
            if not date or not timedelta(0) < now-date <= timedelta(days=180): continue
            if gf is None or ga is None or not (0 <= gf <= 30 and 0 <= ga <= 30) or gf%1 or ga%1: continue
            venue = row.get('venue')
            item = (date,gf,ga,venue)
            key = str(row['id'])
            if key in unique and unique[key] != item: return None
            unique[key] = item
        rows = sorted(unique.values(),key=lambda r:r[0],reverse=True)[:12]
        if len(rows) < (5 if limited else 6) or now-rows[0][0] > timedelta(days=35): return None
        return rows
    home, away = sample('home'), sample('away')
    if not home or not away: return None
    def rates(rows, venue):
        weights=[math.exp(-math.log(2)*(now-r[0]).days/45)*(1.25 if r[3]==venue else 1.) for r in rows]
        # Shrink small samples toward a transparent weak prior.
        return [(sum(w*r[i] for w,r in zip(weights,rows))+3*1.3)/(sum(weights)+3) for i in (1,2)]
    hf,ha=rates(home,'home'); af,aa=rates(away,'away')
    lh,la=max(.15,min(5.,(hf+aa)/2)),max(.15,min(5.,(af+ha)/2))
    ph=[math.exp(-lh)*lh**i/math.factorial(i) for i in range(25)]
    pa=[math.exp(-la)*la**i/math.factorial(i) for i in range(25)]
    grid=[(h,a,x*y) for h,x in enumerate(ph) for a,y in enumerate(pa)]
    return (grid,lh,la), {'limited_sample':limited,'home_games':len(home),'away_games':len(away),
        'home_attack':round(hf,3),'home_defence_conceded':round(ha,3),
        'away_attack':round(af,3),'away_defence_conceded':round(aa,3),
        'latest_home':home[0][0].isoformat(),'latest_away':away[0][0].isoformat(),
        'home_competition':stats.get('history_home_competition'),'away_competition':stats.get('history_away_competition'),
        'cross_competition':bool(stats.get('history_cross_competition')),
        'method':'recency_weighted_verified_scores_venue_weighted_poisson',
        'probability_validated':False}


def _recent_form_eligible(candidate):
    win = _absolute_win_probability(candidate)
    sport = _hybrid_number(candidate.get('sport_probability'))
    market = _hybrid_number(candidate.get('market_probability'))
    return bool(candidate.get('selection_available') and candidate.get('quote_status') == 'fresh'
        and (candidate.get('num_books') or 0) >= 2
        and win is not None and win >= 60
        and (_hybrid_number(candidate.get('pick_odds')) or 0) >= 1.20
        and sport is not None and market is not None and abs(sport-market) <= 20)


def _football_scenario_lines(home, away, include_outcomes):
    lines = [('h2h', raw, None, None) for raw in (home,'Draw',away)] if include_outcomes else []
    lines += [('btts', 'Yes', None, None), ('btts', 'No', None, None),
             ('double_chance', '1X', None, None), ('double_chance', 'X2', None, None),
             ('double_chance', '12', None, None), ('draw_no_bet', home, None, None),
             ('draw_no_bet', away, None, None)]
    lines += [('totals', side, point, None) for point in (1.5, 2.5, 3.5) for side in ('Over', 'Under')]
    lines += [('spreads', side, point, None) for side in (home, away) for point in (-1.5, -.5, 0., .5, 1.5)]
    lines += [('team_totals', side, point, team) for team in (home, away) for point in (.5, 1.5, 2.5) for side in ('Over', 'Under')]
    return lines


def form_score_analysis(match, context, now):
    """Read-only fallback for uncovered football matches. Never enters selection or pricing."""
    from form_trial import eligible_form, score_grid
    start = _hybrid_dt(match.get("commence_time"))
    if (not start or start <= now or match.get("is_live") or match.get("is_finished")
            or match.get("completed") or not str(match.get("sport_key")).startswith("soccer_")):
        return None
    data = eligible_form(context or {}, now)
    home, away = match.get("home_team"), match.get("away_team")
    if not data or not home or not away or home == away:
        return None
    grid, home_mean, away_mean = score_grid(data["home"], data["away"])
    analysis = []
    for key, raw, point, team in _football_scenario_lines(home, away, include_outcomes=True):
        mass = _score_market_mass(grid, key, raw, point, team, home, away)
        if mass is None:
            continue
        pick = _outcome_label_fr(key, raw, point)
        analysis.append({
            "market": key, "market_label": _label_for_market(key),
            "pick": (team + " — " if team else "") + pick, "pick_raw": raw, "team": team, "pick_point": point,
            "estimated_win_probability": round(mass["win"] * 100, 2),
            "estimated_loss_probability": round(mass["loss"] * 100, 2),
            "push_probability": round(mass["push"] * 100, 2),
            "probability_basis": "unconditional", "probability_source": "recent_scores_poisson",
            "probability_validated": False, "selection_available": False, "analysis_only": True,
        })
    return {"version": "football-form-analysis-v1", "status": "form_analysis_only", "metric_family": "football",
            "expected_home_goals": round(home_mean, 2), "expected_away_goals": round(away_mean, 2),
            "outcomes_1x2": [r["estimated_win_probability"] for r in analysis if r["market"] == "h2h"],
            "analysis": analysis, "choices": [], "correlated_selections": True,
            "home_games": data["home"]["matches"], "away_games": data["away"]["matches"],
            "checked_at": data["checked_at"],
            "performance_improvement_proven": False}


def _independent_football_markets(match, result, stats_map):
    import os
    report = (stats_map or {}).get('__hybrid_models__', {}).get(str(match.get('sport_key') or '')) or {}
    # Existing native/market predictions survive every ineligibility path.
    for item in result.get('markets') or []:
        _market_evidence(item)
    _market_evidence(result)
    mode = os.environ.get('WNPULSE_FOOTBALL_PROBABILITY_MODE', 'independent_pilot')
    if mode not in ('independent_pilot', 'shadow') or os.environ.get('WNPULSE_HYBRID_MODE', 'pilot') != 'pilot':
        return result
    kickoff, trained = _hybrid_dt(match.get('commence_time')), _hybrid_dt(report.get('as_of'))
    now = datetime.now(timezone.utc)
    if not str(match.get('sport_key') or '').startswith('soccer_') or not kickoff or now >= kickoff:
        return result
    trained_ok = (report.get('model') and report.get('version') == HYBRID_VERSION
        and report.get('status') == 'shadow_ready' and int(report.get('fixtures') or 0) >= HYBRID_MIN_FIXTURES
        and trained and trained < now and (now-trained).days <= 7)
    prediction = _hybrid_grid(report['model'], match.get('home_team'), match.get('away_team')) if trained_ok else None
    recent = None
    if not prediction:
        fallback = _verified_recent_score_grid(match, stats_map, now)
        if not fallback:
            result['football_data_quality'] = {'status':'insufficient_verified_history','independent_probability_available':False}
            return result
        prediction, recent = fallback
    limited = bool(recent and recent.get('limited_sample'))
    source = 'cup_form_analysis' if limited else 'recent_form_pilot' if recent else 'dixon_coles_pilot'
    grid, expected_home, expected_away = prediction
    home, away = match.get('home_team'), match.get('away_team')
    markets = []
    # Only paired, genuinely quoted markets enter selectable recommendations.
    keys = ('h2h', 'totals', 'btts', 'draw_no_bet', 'double_chance', 'spreads', 'team_totals')
    fresh_books = [] if limited else _fresh_football_quotes(match, now)
    for key in keys:
        for candidate in _quoted_market_candidates(key, fresh_books, home, away, sport_key=match.get("sport_key")):
            mass = _score_market_mass(grid, key, candidate.get('pick_raw'), candidate.get('pick_point'),
                                      candidate.get('team'), home, away)
            if not mass:
                continue
            at = _quote_timestamp_for(match, candidate)
            fresh = bool(at and 0 <= (now-at).total_seconds() <= 21600)
            probability = mass['win']/(1-mass['push']) if mass['push'] < 1 else 0.
            odds = candidate['pick_odds']
            candidate.update(market_probability=candidate['model_probability'], sport_probability=100*probability,
                model_probability=100*probability, confidence=100*probability,
                estimated_win_probability=100*mass['win'], estimated_loss_probability=100*mass['loss'],
                probability_basis='conditional_on_no_push' if mass['push'] > 1e-8 else 'unconditional',
                push_probability=100*mass['push'], expected_return=mass['win']*(odds-1)-mass['loss'],
                probability_source=source, sport_weight=1., hybrid_applied=True,
                hybrid_validation='experimental_independent', probability_validated=False,
                quote_freshness_verified=fresh, quote_status='fresh' if fresh else 'stale', quote_updated_at=at.isoformat() if at else None,
                selection_available=fresh, source='bookmaker', synthetic=False,
                settlement_supported=True, selection_unit='individual_not_accumulator')
            candidate['edge'] = round(100*(probability-1/odds), 2)
            base_score = _wp_score(probability, candidate.get('stability_score', 0), candidate['edge'], candidate['num_books'])
            candidate['selection_score'] = candidate['wp_score'] = round(.45*base_score + .55*_clamp(50+100*candidate['expected_return']), 1)
            # Keep internal legacy labels for compatibility, present evidence separately.
            candidate['label'] = 'safe' if mass['loss'] <= .28 else 'value' if mass['loss'] <= .45 else 'risky'
            candidate['risk_level'] = candidate['label']
            candidate['risk_policy_version'] = 'full-payout-distribution-2'
            for field in ('confidence', 'model_probability', 'estimated_win_probability', 'sport_probability', 'estimated_loss_probability', 'push_probability'):
                candidate[field] = round(candidate[field], 2)
            _market_evidence(candidate, report, report.get('model'), match)
            if recent: candidate.update(evidence_level='partial', evidence_team_games=min(recent['home_games'],recent['away_games']))
            markets.append(candidate)
    # Compute useful analysis even when a bookmaker does not quote that market.
    theoretical = []
    # Compare all three outcomes even when the preliminary shortlist is empty.
    # Include the exact half/integer lines we priced outside the default grid.
    # The final comparison independently requires current, paired quotes.
    lines = _football_scenario_lines(home, away, include_outcomes=True)
    seen_lines = set(lines)
    for candidate in markets:
        contract = tuple(candidate.get(k) for k in ('market', 'pick_raw', 'pick_point', 'team'))
        if contract not in seen_lines:
            lines.append(contract)
            seen_lines.add(contract)
    for key, raw, point, team in lines:
        mass = _score_market_mass(grid, key, raw, point, team, home, away)
        if not mass:
            continue
        pick = _outcome_label_fr(key, raw, point)
        if team:
            pick = team+' — '+pick
        quoted = next((x for x in markets if x['market']==key and x['pick_raw']==raw and x.get('pick_point')==point and x.get('team')==team and x.get('selection_available')), None)
        row = {'market':key, 'market_label':_label_for_market(key), 'pick':pick, 'pick_raw':raw,
               'pick_point':point, 'team':team, 'estimated_win_probability':round(100*mass['win'],2),
               'push_probability':round(100*mass['push'],2), 'estimated_loss_probability':round(100*mass['loss'],2),
               'probability_source':source, 'probability_validated':False,
               'analysis_only':quoted is None, 'selection_available':quoted is not None,
               'pick_odds':quoted['pick_odds'] if quoted else None,
               'best_bookmaker':quoted['best_bookmaker'] if quoted else None}
        _market_evidence(row, report, report.get('model'), match)
        if recent: row.update(evidence_level='limited' if limited else 'partial', evidence_team_games=min(recent['home_games'],recent['away_games']))
        theoretical.append(row)
    # Apply the same existing evidence gates to both sources on line markets.
    for row in markets:
        if row.get('market') not in ('spreads', 'team_totals'):
            continue
        if limited or (recent and recent.get('cross_competition')) or (row.get('evidence_team_games') or 0) < 6:
            row.update(analysis_only=True, selection_available=False)
        elif not _recent_form_eligible(row):
            row.update(analysis_only=True, selection_available=False)
    qualified = {(r['market'], r['pick_raw'], r.get('pick_point'), r.get('team'))
                 for r in markets if r['selection_available']}
    for row in theoretical:
        if row['market'] in ('spreads','team_totals') and (row['market'],row['pick_raw'],row.get('pick_point'),row.get('team')) not in qualified:
            row.update(analysis_only=True, selection_available=False)
    quoted_fresh = [m for m in markets if m['selection_available']]
    if recent:
        # Publish only supported, sufficiently evidenced recent-form candidates.
        # A high estimated probability alone is not a qualification.
        quoted_fresh = [m for m in quoted_fresh if _recent_form_eligible(m)]
        # Domestic rates from different divisions are not directly comparable.
        # Expose those calculations as analysis, not as a new official pick.
        if recent.get('cross_competition') and recent.get('home_competition') != recent.get('away_competition'):
            quoted_fresh = []
    diverse = _diverse_market_choices(quoted_fresh)
    result['multi_market'] = {'version':'independent-football-1', 'status':'independent_pilot',
        'expected_home_goals':round(expected_home,2), 'expected_away_goals':round(expected_away,2),
        'model_fixtures':report.get('fixtures'), 'trained_at':report.get('as_of'),
        'latest_fixture_at':report.get('latest_fixture_at'),
        'performance_improvement_proven':False, 'choices':diverse, 'analysis':theoretical,
        'quoted_families':len(diverse), 'estimated_families':len({x['market'] for x in theoretical}),
        'correlated_selections':True, 'quote_collection':match.get('multi_market_quote_status')}
    # Match outcomes and handicaps share a single score distribution.
    if not limited and not (recent and recent.get('cross_competition')):
        result['multi_market']['outcomes_1x2'] = [
            round(100*_score_market_mass(grid, 'h2h', name, None, None, home, away)['win'], 2)
            for name in (home, 'Draw', away)]
    if recent:
        result['multi_market'].update(limited_sample=limited, status='recent_form_pilot', trained_at=now.isoformat(),
            recent_evidence=recent, model_fixtures=recent['home_games']+recent['away_games'],
            latest_fixture_at=max(recent['latest_home'],recent['latest_away']))
        # Keep unqualified calculations visible only as analysis, never shareable alternatives.
        eligible_keys={(m['market'],m['pick_raw'],m.get('pick_point'),m.get('team')) for m in quoted_fresh}
        for row in theoretical:
            key=(row['market'],row['pick_raw'],row.get('pick_point'),row.get('team'))
            if key not in eligible_keys:
                row.update(analysis_only=True,selection_available=False)

    if diverse:
        best = diverse[0]
        for key, value in best.items():
            result[key] = value
        result['markets'] = sorted(quoted_fresh if recent else markets, key=_market_sort_key, reverse=True)
        result['recommendations'] = diverse
        result['public_hybrid'] = {'mode':'independent_pilot', 'status':'applied',
            'applied_markets':len(markets), 'reason':'sports_score_distribution', 'performance_improvement_proven':False}
        result['official_track_eligible'] = False  # experimental picks are not certified results
        result['reasoning'] = {**(result.get('reasoning') or {}),
            'prediction_method':'independent_score_distribution',
            'summary':f"Modèle de scores sportif : {expected_home:.2f} buts attendus pour {home}, {expected_away:.2f} pour {away}. La cote sert à comparer le prix proposé ; les probabilités proviennent des scores historiques.",
            'sports_history_fixtures':report.get('fixtures'),
            'sports_history_latest':report.get('latest_fixture_at')}
    else:
        result['multi_market']['status'] = 'analysis_without_qualified_quotes' if recent else 'analysis_without_fresh_quotes'
    result['engine_revision'] = 'independent-probability-first-2026-11-06'
    return result



# Paired prospective observation: one frozen choice per arm, never a promotion.
MODEL_COMPARISON_VERSION = 'paired-football-probability-floor120-20261106'


def _paired_forecast_snapshot(match, baseline, challenger):
    import copy
    now = datetime.now(timezone.utc)
    kickoff = _hybrid_dt(match.get('commence_time'))
    model = challenger.get('multi_market') or {}
    if (not kickoff or kickoff <= now or not match.get('id')
        or model.get('status') not in ('independent_pilot','recent_form_pilot') or not model.get('choices')
        or baseline.get('is_live') or baseline.get('is_finished')):
        return None
    fields = ('market', 'pick', 'pick_raw', 'pick_point', 'team', 'pick_odds',
        'best_bookmaker', 'estimated_win_probability', 'estimated_loss_probability',
        'push_probability', 'confidence', 'probability_basis', 'probability_source',
        'market_probability', 'quote_updated_at')
    def freeze(candidate):
        odds = _hybrid_number(candidate.get('pick_odds'))
        if not candidate.get('pick') or not candidate.get('market') or not odds or odds <= 1:
            return None
        quote_at=_quote_timestamp_for(match,candidate)
        if not quote_at or not 0 <= (now-quote_at).total_seconds() <= 21600:
            return None
        snapshot={key:copy.deepcopy(candidate.get(key)) for key in fields}
        snapshot['quote_updated_at']=quote_at.isoformat()
        return snapshot
    left, right = freeze(baseline), freeze(model['choices'][0])
    if not left or not right:
        return None
    return {'version':'paired-football-recent-form-20261212' if model.get('status') == 'recent_form_pilot' else MODEL_COMPARISON_VERSION, 'captured_at':now.isoformat(),
        'baseline':left, 'challenger':right,
        'baseline_definition':'existing_public_hybrid_before_independent_override',
        'challenger_definition':'independent_score_distribution',
        'training_as_of':model.get('trained_at'), 'recent_evidence':model.get('recent_evidence'), 'performance_improvement_proven':False,
        'automatic_promotion':False}


def settle_comparison_candidate(candidate, home_score, away_score, home, away):
    """Exact score settlement for binary and push markets; no quarter lines."""
    import math
    if (isinstance(home_score,bool) or isinstance(away_score,bool)
        or not isinstance(home_score,int) or not isinstance(away_score,int)
        or min(home_score,away_score)<0):
        return None
    odds = _hybrid_number(candidate.get('pick_odds'))
    if not odds or odds <= 1:
        return None
    mass = _score_market_mass([(home_score,away_score,1.)], candidate.get('market'),
        candidate.get('pick_raw'), candidate.get('pick_point'), candidate.get('team'), home, away)
    if mass is None:
        return None
    outcome = 'won' if mass['win'] else 'void' if mass['push'] else 'lost'
    out = {'result':outcome, 'unit_return':odds if outcome=='won' else 1. if outcome=='void' else 0.}
    probability = _hybrid_number(candidate.get('estimated_win_probability'))
    loss = _hybrid_number(candidate.get('estimated_loss_probability'))
    push = _hybrid_number(candidate.get('push_probability'))
    if probability is not None and 0 <= probability <= 100:
        if push is None and candidate.get('probability_basis') in (None,'unconditional'):
            push=0.
        if push is not None and loss is None:loss=100-probability-push
        if push is not None and loss is not None and min(probability,push,loss)>=0 and abs(probability+push+loss-100)<.15:
            vector=[probability/100,push/100,loss/100];index={'won':0,'void':1,'lost':2}[outcome]
            out['brier']=sum((p-int(i==index))**2 for i,p in enumerate(vector))
            out['log_loss']=-math.log(max(1e-9,vector[index]))
    return out



def _market_coverage(match,prediction):
    received={_canonical_market_key(m.get('key')) for b in match.get('bookmakers') or []
        for m in b.get('markets') or [] if m.get('key')}
    analyzed={m.get('market') for m in prediction.get('markets') or [] if m.get('market')}
    supported=set(_SUPPORTED_QUOTED_MARKETS)
    return {'version':'market-coverage-20261105',
        'received':sorted(received),'analyzed':sorted(analyzed),
        'not_received':sorted(supported-received),
        'received_without_eligible_candidate':sorted((received & supported)-analyzed),
        'unsupported_received':sorted(received-supported),
        'selected_market':prediction.get('market'),
        'selection_policy':'football_balanced_evidence_no_market_quota',
        'complete_provider_coverage_guaranteed':False}


def _prediction_match_view(match):
    if not isinstance(match,dict):return {}
    row=dict(match);books=[]
    source=match.get('bookmakers')
    for book in source if isinstance(source,(list,tuple)) else []:
        if not isinstance(book,dict):continue
        markets=[];raw=book.get('markets')
        for market in raw if isinstance(raw,(list,tuple)) else []:
            if not isinstance(market,dict):continue
            outcomes=market.get('outcomes')
            markets.append({**market,'outcomes':[o for o in outcomes if isinstance(o,dict)] if isinstance(outcomes,(list,tuple)) else []})
        books.append({**book,'markets':markets})
    row['bookmakers']=books
    return row



PRIMARY_POLICY_VERSION='football-evidence-probability-v3'


def _primary_config():
    import os
    odds=_hybrid_number(os.environ.get('WNPULSE_PRIMARY_PREFERRED_MIN_ODDS','1.20'))
    probability=_hybrid_number(os.environ.get('WNPULSE_PRIMARY_PREFERRED_MIN_WIN_PERCENT','60'))
    return (max(MIN_ODDS,min(2.,odds if odds is not None else 1.20)),
            max(50.,min(90.,probability if probability is not None else 60.)))


def _absolute_win_probability(candidate):
    # Winning is different from avoiding a loss or winning conditional on refund.
    raw=_hybrid_number(candidate.get('estimated_win_probability'))
    if raw is not None and 0<=raw<=100:return raw
    probability=_hybrid_number(candidate.get('model_probability',candidate.get('confidence')))
    if probability is None or not 0<=probability<=100:return None
    basis=candidate.get('probability_basis') or 'unconditional'
    if basis=='unconditional':return probability
    refund=_hybrid_number(candidate.get('push_probability'))
    if refund is not None and 0<=refund<=100:return probability*(1-refund/100)
    return None


def _choose_primary(candidates):
    if not candidates:return None
    eligible=[c for c in candidates if not c.get('synthetic') and not c.get('analysis_only')
        and c.get('selection_available') is not False
        and (_hybrid_number(c.get('pick_odds')) or 0)>1]
    if not eligible:return max(candidates,key=_market_sort_key)
    # Reject an explicitly stale offer if any non-stale offer exists. A missing
    # timestamp is not silently reclassified as verified fresh.
    fresh=[c for c in eligible if c.get('quote_status')!='stale']
    eligible=fresh or eligible
    measured=[c for c in eligible if _absolute_win_probability(c) is not None]
    if not measured:return max(eligible,key=_market_sort_key)
    floor,min_probability=_primary_config()
    preferred=[c for c in measured if float(c['pick_odds'])>=floor and _absolute_win_probability(c)>=min_probability]
    pool=preferred or measured
    # For football, compare meaningful prices within an evidence floor rather
    # than automatically rewarding very broad goal lines. Keep fallback when
    # no qualified alternative exists; do not manufacture diversity.
    football = bool(preferred and any(str(c.get('sport_key') or '').startswith('soccer_') for c in pool))
    if football:
        def standard(c):
            point = _hybrid_number(c.get('pick_point'))
            return not (c.get('market') == 'totals' and point is not None and (point < 1.5 or point > 4.5))
        qualified = [c for c in preferred if standard(c) and int(c.get('num_books') or 0) >= 2
                     and _absolute_win_probability(c) >= max(min_probability, 70.)
                     and c.get('quote_status') != 'stale']
        if qualified:
            pool = qualified
        # Do not let a higher price threshold remove a better supported outcome
        # that already cleared the publication floor.
    best_probability=max(_absolute_win_probability(c) for c in pool)
    # Within five points for football and two elsewhere, compare supporting evidence and
    # price value. This is a ranking tolerance, not a confidence interval.
    close=[c for c in pool if _absolute_win_probability(c)>=best_probability-(5. if football else 2.)]
    def quality_rank(c):
        return {'strong':2,'moderate':1,'limited':0}.get(c.get('analysis_quality'),
            2 if int(c.get('num_books') or 0)>=5 else 1 if int(c.get('num_books') or 0)>=2 else 0)
    def stability_rank(c):
        return _hybrid_number(c.get('stability_score')) or 0.
    def evidence(c):
        quality, stability = quality_rank(c), stability_rank(c)
        expected=_hybrid_number(c.get('expected_return'))
        if football:
            # Price already passed the publication checks. Prefer the better
            # supported hit probability over the largest expected payout.
            return (int(c.get('num_books') or 0)>=2, quality, _absolute_win_probability(c),
                    stability, min(int(c.get('num_books') or 0),5),
                    expected if expected is not None else -999., _market_sort_key(c))
        return (quality,min(int(c.get('num_books') or 0),5),stability,
            _absolute_win_probability(c),expected if expected is not None else -999.,_market_sort_key(c))
    best=max(close,key=evidence)
    if football and best.get("market")=="totals":
        # When returns are close, prefer a more likely non-total with at
        # least as much evidence. Never give a probability bonus by market.
        reference = _hybrid_number(best.get("expected_return"))
        alternatives = [c for c in close if c.get("market") in
            {"double_chance","h2h","btts","spreads","team_totals","draw_no_bet"}
            and _absolute_win_probability(c) >= _absolute_win_probability(best)
            and quality_rank(c) >= quality_rank(best) and stability_rank(c) >= stability_rank(best)
            and int(c.get("num_books") or 0) >= int(best.get("num_books") or 0)
            and (reference is None or (_hybrid_number(c.get("expected_return")) is not None
                                      and float(c["expected_return"]) >= reference-.02))]
        if alternatives:
            best=max(alternatives,key=lambda c:(_absolute_win_probability(c),evidence(c)))
    return best


def _primary_order(candidates):
    ordered=sorted(candidates,key=_market_sort_key,reverse=True)
    chosen=_choose_primary(ordered)
    if chosen is None:return ordered
    return [chosen]+[c for c in ordered if c is not chosen]


def _describe_primary_policy(result):
    floor,min_probability=_primary_config()
    probability=_absolute_win_probability(result)
    odds=_hybrid_number(result.get('pick_odds'))
    result['selection_policy_version']=PRIMARY_POLICY_VERSION
    result['primary_selection']={'policy':PRIMARY_POLICY_VERSION,
        'objective':'estimated_win_probability_with_football_market_and_price_quality',
        'preferred_min_odds':floor,'preferred_min_win_percent':min_probability,
        'estimated_win_probability':round(probability,2) if probability is not None else None,
        'quote_status':result.get('quote_status','unknown'),
        'preferred_conditions_met':bool(probability is not None and probability>=min_probability and odds is not None and odds>=floor and result.get('quote_status')!='stale'),
        'fallback_used':bool(result.get('pick') and not (probability is not None and probability>=min_probability and odds is not None and odds>=floor and result.get('quote_status')!='stale')),
        'probability_is_estimated':True,'guaranteed_win':False}
    return result


# Independent recent-score scenario model for non-football team sports.
# Analysis only until prospective evaluation; no change to official selection.
def _team_context(sport, samples, now):
    """Second view, independent of price. Keep the published model unchanged."""
    if sport not in ("basketball", "hockey", "american_football"):
        return None
    profiles = {}
    half_life = 42 if sport == "american_football" else 21
    for side in ("home", "away"):
        rows = list(samples[side].values())
        if len(rows) < 6 or min((now-r[2]).days for r in rows) > half_life:
            return None
        weights = [2 ** (-(now-r[2]).total_seconds()/(86400*half_life)) *
                   (1.25 if r[3] == side else 1.) for r in rows]
        if sum(weights)**2 / sum(w*w for w in weights) < 4:
            return None
        own, against = [{score:sum(w for w,r in zip(weights,rows) if r[idx]==score)/sum(weights)
                         for score in {r[idx] for r in rows}} for idx in (0,1)]
        profiles[side] = (own,against,len(rows),sum(r[3]==side for r in rows))

    def mix(a,b):
        return {k:(a.get(k,0)+b.get(k,0))/2 for k in a.keys()|b.keys()}
    h,a = profiles["home"],profiles["away"]
    home,away = mix(h[0],a[1]),mix(a[0],h[1])
    grid = [(x,y,p*q) for x,p in home.items() for y,q in away.items() if x!=y or sport=="american_football"]
    if not grid:
        return None
    total = sum(v for x,y,v in grid)
    def quantile(index, fraction):
        cumulative = 0
        for row in sorted(grid, key=index):
            cumulative += row[2]
            if cumulative >= fraction*total:
                return index(row)
    ranges = {}
    for key,fn in (("total",lambda t:t[0]+t[1]),("margin",lambda t:t[0]-t[1])):
        ranges[key] = [quantile(fn, q) for q in (.25, .50, .75)]
    return {"home_games": h[2], "away_games": a[2], "home_venue":h[3], "away_venue":a[3],
            "half_life_days": half_life, "ranges":ranges,
            "home_mean":round(sum(x*v for x,y,v in grid)/total,1),
            "away_mean":round(sum(y*v for x,y,v in grid)/total,1)}


def observed_score_market_analysis(match, insights, prediction, now=None):
    from collections import Counter
    from stats_service import enrichment_sport
    now = now or datetime.now(timezone.utc)
    sport = enrichment_sport(match)
    kickoff = _hybrid_dt(match.get("commence_time"))
    if sport not in ("basketball","hockey","american_football","baseball","tennis","volleyball") or not kickoff or now >= kickoff:
        return None
    if not isinstance(insights,dict) or insights.get("status") != "ready" or insights.get("metric_family") != sport:
        return None
    samples = {}
    def sample(side):
        found={}
        for row in (insights.get(side) or {}).get("recent") or []:
            date=_hybrid_dt(row.get("date"))
            observed=_hybrid_dt(row.get("score_observed_at") or row.get("first_observed_at"))
            if not date or not observed or date >= now or observed > now or now-date>timedelta(days=180) or row.get("conflicting") or (sport!="tennis" and row.get("sport_key")!=match.get("sport_key")) or (sport=="tennis" and _observed_scope({"sport":"tennis","sport_key":row.get("sport_key")})!=_observed_scope({"sport":"tennis","sport_key":match.get("sport_key")})):
                continue
            h,a=_hybrid_number(row.get("score_home")),_hybrid_number(row.get("score_away"))
            maximum={"basketball":250,"hockey":30,"american_football":100,"baseball":40,"tennis":3,"volleyball":3}[sport]
            if sport=="tennis" and (h==a or (match.get("surface") in ("hard","clay","grass","indoor_hard") and row.get("surface")!=match.get("surface"))):continue
            if h is None or a is None or min(h,a)<0 or max(h,a)>maximum or h%1 or a%1 or row.get("venue") not in ("home","away"):
                continue
            if sport=="volleyball" and (max(h,a)!=3 or h==a):continue
            key=str(row.get("id") or row.get("_id") or "")
            if not key:continue
            own,other=(int(h),int(a)) if row["venue"]=="home" else (int(a),int(h))
            found[key]=(own,other)
            samples.setdefault(side,{})[key]=(own,other,date,row["venue"])
        return list(found.values())
    home_rows,away_rows=sample("home"),sample("away")
    if min(len(home_rows),len(away_rows))<6:return None
    if sport in ("tennis","volleyball"):
        # Only match winner: mixed best-of-three/five set histories do not establish games handicaps.
        h_rate=(sum(a>b for a,b in home_rows)+2)/(len(home_rows)+4)
        a_rate=(sum(a>b for a,b in away_rows)+2)/(len(away_rows)+4)
        home_p=(h_rate+1-a_rate)/2
        home,away=match.get("home_team"),match.get("away_team")
        analysis=[]
        for team,p in ((home,home_p),(away,1-home_p)):
            q=next((row for row in _quoted_market_candidates("h2h",_filtered_bookmakers(match),home,away,sport_key=match.get("sport_key")) if row.get("pick_raw")==team),None)
            at=_quote_timestamp_for(match,q) if q else None
            if not at or not 0<=(now-at).total_seconds()<=21600:q=None
            analysis.append({**(q or {}),"market":"h2h","market_label":_label_for_market("h2h"),"pick":team,"pick_raw":team,"estimated_win_probability":round(p*100,2),"estimated_loss_probability":round((1-p)*100,2),"push_probability":0,"probability_source":f"observed_{sport}_form_pilot","probability_validated":False,"analysis_only":True,"selection_available":bool(q),"pick_odds":q.get("pick_odds") if q else None,"best_bookmaker":q.get("best_bookmaker") if q else None,"quote_status":"fresh" if q else "unknown","evidence_team_games":min(len(home_rows),len(away_rows))})
        return {"version":"team-score-scenarios-20261214","status":"independent_pilot","metric_family":sport,"model_fixtures":len(home_rows)+len(away_rows),"choices":prediction.get("recommendations") or [],"analysis":sorted(analysis,key=lambda r:-r["estimated_win_probability"]),"performance_improvement_proven":False}
    # Empirical distributions of scoring and opposing defensive allowance. Each
    # historical team contributes equal distribution weight, independently of quotes.
    def mixture(scored,allowed):
        result={}
        for values in (scored,allowed):
            for score,count in Counter(values).items():result[score]=result.get(score,0)+.5*count/len(values)
        return result
    hp=mixture([r[0] for r in home_rows],[r[1] for r in away_rows])
    ap=mixture([r[0] for r in away_rows],[r[1] for r in home_rows])
    grid=[(h,a,ph*pa) for h,ph in hp.items() for a,pa in ap.items() if sport=="american_football" or h!=a]
    mass=sum(v for _,_,v in grid)
    if mass<=0:return None
    grid=[(h,a,v/mass) for h,a,v in grid]
    home,away=match.get("home_team"),match.get("away_team")
    expected_home=sum(h*v for h,a,v in grid);expected_away=sum(a*v for h,a,v in grid)
    choices={}
    for market in ("h2h","totals","spreads","team_totals"):
        for q in _quoted_market_candidates(market,_filtered_bookmakers(match),home,away,sport_key=match.get("sport_key")):
            key=(market,q.get("pick_raw"),q.get("pick_point"),q.get("team"))
            at=_quote_timestamp_for(match,q)
            if at and 0 <= (now-at).total_seconds() <= 21600 and q.get("best_bookmaker") and q.get("pick_odds",0)>1:
                choices[key]={**q,"quote_status":"fresh","quote_updated_at":at.isoformat()}
    context = _team_context(sport, samples, now)
    lines=set(choices)
    # Only full-game score markets; theoretical lines have no synthetic price.
    lines.update(("h2h",team,None,None) for team in (home,away))
    if sport=="american_football":lines.add(("h2h","Draw",None,None))
    step={"basketball":5,"hockey":1,"american_football":3,"baseball":1}[sport]
    def totals(center):
        base=int(center)
        return [max(.5,base+step*j+.5) for j in (-2,-1,0,1,2)]
    for point in totals(expected_home+expected_away):
        lines.update(("totals",side,point,None) for side in ("Over","Under"))
    for team,center in ((home,expected_home),(away,expected_away)):
        for point in totals(center):
            lines.update(("team_totals",side,point,team) for side in ("Over","Under"))
        for k in (-2,-1,0,1,2):
            lines.add(("spreads",team,step*k+.5,None))
    if context:
        # Pair both sides of each half-point handicap. No invented odds.
        lines.update(("spreads",away if raw == home else home,-point,None)
                     for market,raw,point,_ in list(lines)
                     if market=="spreads" and point is not None and abs(point)%1 == .5)
        for margin in range(-2,3):
            point = .5 + margin * step - context["ranges"]["margin"][1]
            lines.update([("spreads",home,point,None),("spreads",away,-point,None)])
        for center,team in ((sum([context["home_mean"],context["away_mean"]]),None),
                            (context["home_mean"],home),(context["away_mean"],away)):
            market = "team_totals" if team else "totals"
            for point in (int(center)-.5,int(center)+.5,int(center)+1.5):
                if point > 0:
                    lines.update((market,side,point,team) for side in ("Over","Under"))
    analysis=[]
    for market,raw,point,team in sorted(lines,key=str):
        m=_score_market_mass(grid,market,raw,point,team,home,away)
        if m is None:continue
        q=choices.get((market,raw,point,team))
        # NFL moneyline draw/refund rules differ; do not imply an exact verified
        # binary contract when the final-score model allows ties.
        if sport=="american_football" and market=="h2h":q=None
        row=dict(q or {})
        pick=(q or {}).get("pick") or _outcome_label_fr(market,raw,point)
        if team and not q:pick=team+" — "+pick
        if market in ("totals","team_totals") and sport in ("basketball","american_football","baseball"):
            pick = pick.removesuffix(" buts") + " points" if pick.endswith(" buts") else pick
        row.update(market=market,market_label=_label_for_market(market),pick=pick,pick_raw=raw,pick_point=point,team=team,
            estimated_win_probability=round(100*m["win"],2),estimated_loss_probability=round(100*m["loss"],2),push_probability=round(100*m["push"],2),
            sport_probability=round(100*m["win"],2),probability_source="observed_score_scenarios_pilot",probability_validated=False,
            analysis_only=True,selection_available=bool(q),pick_odds=q.get("pick_odds") if q else None,best_bookmaker=q.get("best_bookmaker") if q else None,
            quote_status="fresh" if q else "unknown",evidence_level="partial",evidence_team_games=min(len(home_rows),len(away_rows)))
        analysis.append(row)
    ranked=prediction.get("recommendations") or []
    return {"version":"team-score-scenarios-20261214","status":"independent_pilot","metric_family":sport,
        "team_context":context, "expected_home_goals":round(expected_home,2),"expected_away_goals":round(expected_away,2),
        "model_fixtures":len(home_rows)+len(away_rows),"performance_improvement_proven":False,
        "choices":ranked,"analysis":sorted(analysis,key=lambda x:-x["estimated_win_probability"])}


def real_event(match):
    """Exclude legacy simulated IDs and combat events from every new batch."""
    import re
    return (isinstance(match,dict) and bool(match.get("id"))
            and not str(match.get("sport_key")).lower().startswith("mma")
            and not re.fullmatch(r"[a-f0-9]{16}",str(match["id"])))


def verified_predictions(matches, real_stats_map, history):
    """Reuse one batch of pre-match observations for publication and tickets."""
    from ranking_evaluation import multisport_trial
    import logging
    now = datetime.now(timezone.utc)
    baseline = analyze_all(matches, real_stats_map)
    views = combo_market_views(matches, {str(p["match_id"]):p for p in baseline}, history, now)
    for match, pred in zip(matches, baseline):
        view = views.get(str(match.get("id")), pred)
        model = dict(view.get("multi_market") or {})
        trial = None
        try:
            trial = multisport_trial(_prediction_match_view(match), view, now) if real_event(match) else None
            candidates = (trial or {}).get("ranked", [])
            for row in candidates:
                win, push = row["estimated_win_probability"], row["push_probability"]
                edge = win - row["market_probability"]
                row.update(model_probability=win, confidence=win, edge=round(edge,2),
                           expected_return=round((win*row["pick_odds"]+push)/100-1,4),
                           wp_score=win, selection_score=win, probability_validated=False)
                _risk_profile(row, abs(edge))
                row.update(estimated_loss_probability=round(100-win-push,2),quote_freshness_verified=True)
            picks = _top_recommendations(candidates)
        except (ValueError,TypeError,KeyError,ArithmeticError) as exc:
            logging.getLogger(__name__).warning("Selection deferred %s: %s",match.get("id"),type(exc).__name__)
            picks = []
        # Do not carry over a consensus pick, explanation or odds after abstention.
        keep = ("match_id","sport_key","sport_title","home_team","away_team","commence_time",
                "is_live","is_finished","shadow_analysis","bookmakers_used","analysis_integrity")
        base = {k:pred.get(k) for k in keep}
        pred.clear()
        pred.update(base, model_version=MODEL_VERSION, is_combo=False, pick=None, pick_odds=None,
                    confidence=0, label="unknown", has_prediction=bool(picks), markets=picks,
                    recommendations=picks, official_track_eligible=bool(picks),
                    analysis_status="available" if picks else "unavailable",
                    unavailable_reason=None if picks else "insufficient_verified_evidence")
        if trial and str(match.get("sport_key") or "").startswith("soccer_"):
            pred["market_coverage"] = {
                "received": trial["received"], "analyzed": trial["compared_markets"],
                "quoted_lines": trial["quoted_lines"], "compared_lines": trial["compared_lines"],
                "selected_market": picks[0]["market"] if picks else None,
            }
        if not picks and not (pred.get("is_live") or pred.get("is_finished")):
            if not model or model.get("limited_sample") or (model.get("recent_evidence") or {}).get("cross_competition"):
                pred["unavailable_reason"] = "insufficient_history"
            elif trial and not trial.get("quoted_lines"):
                pred["unavailable_reason"] = "awaiting_quotes"
            elif trial and trial.get("compared_lines"):
                pred["unavailable_reason"] = "no_eligible_selection"
                pred["selection_check"] = {"compared":trial["compared_lines"], "blocker":trial.get("blocker")}
        if model:
            pred["multi_market"] = {**model,"choices":picks,
                "analysis":[{**r,"analysis_only":True} for r in model.get("analysis") or []]}
        if picks:
            pred.update(picks[0], sport_probability=picks[0]["estimated_win_probability"])
            pred["reasoning"] = {
                "prediction_method":pred["probability_source"],
                "summary":(f'{pred["pick"]} · estimation interne {pred["confidence"]:.1f} %, '
                           f'marché hors marge {pred["market_probability"]:.1f} % '
                           f'({pred["num_books"]} opérateurs).'),
            }
            _describe_primary_policy(pred)
    return baseline


def builder_probabilities(prediction):
    """Provide comparable model estimates only, with missing lines left empty."""
    model = prediction.get("multi_market") or {}
    if model.get("limited_sample") or (model.get("recent_evidence") or {}).get("cross_competition"):
        return {"probs":{}, "expectations":{}}
    probs, expectations = {}, {}
    outcomes = model.get("outcomes_1x2")
    if isinstance(outcomes,list) and len(outcomes)==3 and all(
            isinstance(v,(int,float)) and 0<=v<=100 for v in outcomes) and abs(sum(outcomes)-100)<.05:
        probs.update(zip(("home_win","draw","away_win"), outcomes))
    for row in model.get("analysis") or []:
        if row.get("synthetic") or (_hybrid_number(row.get("evidence_team_games")) or 0) < 6:
            continue
        win = _hybrid_number(row.get("estimated_win_probability"))
        if win is None or not 0 <= win <= 100:
            continue
        market, raw, point = row.get("market"), row.get("pick_raw"), row.get("pick_point")
        if market == "h2h" and raw:
            key = {prediction.get("home_team"):"home_win", prediction.get("away_team"):"away_win","Draw":"draw"}.get(raw)
            if key:
                probs[key] = win
        elif market=="totals" and raw=="Over" and point in (1.5,2.5):
            expectations["over_1_5_pct" if point==1.5 else "over_2_5_pct"] = win
        elif market=="btts" and raw=="Yes":
            expectations["btts_yes_pct"] = win
        elif market=="team_totals" and raw=="Under" and point==.5 and row.get("team"):
            for side,opponent in (("home","away"),("away","home")):
                if row["team"] == prediction.get(opponent+"_team"):
                    expectations[f"clean_sheet_{side}_pct"] = win
    return {"probs":probs,"expectations":expectations}

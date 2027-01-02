"""Pre-match estimates and their promotion into the first-pick ledger. Never synthesize prices."""
import logging
import unicodedata
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from statistics import median


def timestamp(raw):
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def upcoming(match, now):
    start = timestamp(match.get("commence_time"))
    return (start and start > now and not any(match.get(k) for k in
            ("completed", "is_live", "is_finished", "archived", "cancelled", "postponed")))


def best_outcome(match, values, source, analysis=()):
    if not values or len(values) not in (2, 3) or any(
            type(n) not in (int, float) or not 0 <= n <= 100 for n in values
    ) or abs(sum(values)-100) > .02:
        return None
    # Compare a fixed set of meaningful scenarios. Do not maximize over
    # arbitrary alternative handicaps, near-certain team totals or push lines.
    sides = ("home", "draw", "away") if len(values) == 3 else ("home", "away")
    options = [(n, "h2h", side, None, None, False) for side, n in zip(sides, values)]
    if str(match.get("sport_key")).startswith("soccer_") and len(values) == 3:
        home, draw, away = values
        options.extend([(home + draw, "double_chance", "1X", None, None, False),
                        (away + draw, "double_chance", "X2", None, None, False)])
        teams = {match.get("home_team"): "home", match.get("away_team"): "away"}
        for row in analysis:
            key, side = row.get("market"), row.get("pick_raw")
            point, price = row.get("pick_point"), row.get("pick_odds")
            if row.get("synthetic") or row.get("suspended") or row.get("quote_status") == "stale":
                continue
            n = row.get("estimated_win_probability")
            if type(n) not in (float, int) or not 0 < n < 100 or row.get("push_probability") != 0:
                continue
            # A quote is a feasibility check, never a bonus for higher payouts.
            supported = bool(row.get("selection_available") and type(price) in (float, int)
                             and 1.20 <= price < 1000 and abs(n - 100 / price) <= 15)
            team = None
            if key == "h2h" and supported and side in teams:
                side = teams[side]
            elif key == "totals" and side in ("Over", "Under"):
                # Missing quotes are not evidence of availability. Allow standard
                # model lines with history, excluding known token prices.
                model_line = price is None and (row.get("evidence_team_games") or 0) >= 6
                if point != 2.5 and not ((supported or model_line) and point in (1.5, 3.5)):
                    continue
            elif key in ("team_totals", "spreads"):
                if not supported or (row.get("evidence_team_games") or 0) < 6:
                    continue
                if key == "spreads":
                    if side not in teams or point not in (-1.5, 1.5):
                        continue  # +/-0.5 duplicates a win or double chance
                    side = teams[side]
                else:
                    team = teams.get(row.get("team"))
                    if not team or point not in (.5, 1.5, 2.5) or side not in ("Over", "Under"):
                        continue
            elif not ((key == "btts" and side in ("Yes", "No")) or
                      (supported and key == "double_chance" and side in ("12","1X","X2"))):
                continue
            if price is not None and not supported:
                continue
            options.append((n, key, side, point, team, supported))
    elif str(match.get("sport_key")).startswith(("basketball_", "icehockey_", "americanfootball_", "baseball_")):
        teams = {match.get("home_team"): "home", match.get("away_team"): "away"}
        for row in analysis:
            key, side = row.get("market"), row.get("pick_raw")
            point, price = row.get("pick_point"), row.get("pick_odds")
            n = row.get("estimated_win_probability")
            if (row.get("probability_source") != "observed_score_scenarios_pilot"
                    or row.get("synthetic") or row.get("quote_status") != "fresh"
                    or not row.get("selection_available") or row.get("push_probability") != 0
                    or (row.get("evidence_team_games") or 0) < 6
                    or type(point) not in (int,float) or point % 1 != .5
                    or type(price) not in (int,float) or not 1.25 <= price < 1000
                    or type(n) not in (int,float) or not 0 < n < 100 or abs(100/price-n)>15):
                continue
            team = None
            if key == "spreads" and side in teams:
                side = teams[side]
            elif key in ("team_totals","totals") and side in ("Over","Under") and point>0:
                if key=="team_totals":
                    team = teams.get(row.get("team"))
                    if not team:
                        continue
            else:
                continue
            options.append((n, key, side, point, team, True))
    # An unquoted double chance always dominates its underlying team win.
    # Compare supported markets first. For internal-only picks, use theoretical
    # odds solely to identify very broad covers, never as a bookmaker price.
    if len(values) == 3 and str(match.get("sport_key")).startswith("soccer_"):
        credible = [o for o in options if o[5] and o[0] >= 65]
        useful = [o for o in options if 65 <= o[0] <= 100 / 1.20
                  and o[1] in ("totals", "btts", "h2h")]
        if credible:
            options = credible
        elif max(o[0] for o in options) > 100 / 1.20 and useful:
            options = useful
    high = max(o[0] for o in options)
    n, key, side, point, team, _ = max((o for o in options if o[0] >= high-5),
                                        key=lambda o: (o[5], o[0]))
    if not 0 < n < 100:
        return None
    result = dict(market=key, side=side, probability=round(n, 2), source=source)
    if point is not None:
        result["point"] = point
    if team:
        result["team"] = team
    return result


def data_quality(forecast, model):
    """Describe evidence volume independently of the predicted win rate."""
    if forecast["source"] == "model":
        rows = [r for r in model.get("analysis") or [] if r.get("market") == "h2h"]
        counts = [r["evidence_team_games"] for r in rows if type(r.get("evidence_team_games")) is int]
        n = min(counts, default=0)
        if n:
            forecast["team_games"] = n
        if n >= 20 and all(r.get("evidence_level") == "rich" for r in rows):
            return "rich"
        return "partial" if n >= 6 else "limited"
    if forecast["source"] == "market" and forecast.get("sample",0) >= 3:
        return "partial"
    return "limited"


def consensus(match, now, *, allow_single=False):
    """Remove margin per complete book, keeping two- and three-way markets separate."""
    teams = [match["home_team"], match["away_team"]]
    groups = {2: {}, 3: {}}
    for book in match.get("bookmakers") or []:
        name = book.get("key")
        if not name or book.get("synthetic") or book.get("suspended"):
            continue
        for line in book.get("markets") or []:
            if line.get("key") != "h2h" or line.get("synthetic") or line.get("suspended"):
                continue
            rows = line.get("outcomes") or []
            if len(rows) not in groups:
                continue
            labels = teams if len(rows) == 2 else [teams[0], "Draw", teams[1]]
            if len(rows) == 2 and str(match.get("sport_key")).startswith("soccer_"):
                continue
            prices = {}
            for row in rows:
                t = timestamp(row.get("_quote_updated_at") or line.get("last_update") or book.get("last_update"))
                price = row.get("price")
                if (row.get("suspended") or row.get("synthetic") or not t or not timedelta(0) <= now-t <= timedelta(hours=6)
                        or type(price) not in (int, float) or not 1 < price < 1000):
                    break
                prices[row.get("name")] = 1 / price
            total = sum(prices.values())
            if set(prices) == set(labels) and .95 <= total <= 1.30:
                groups[len(rows)][name] = [prices[k]/total for k in labels]
    books = max(groups.values(), key=len)
    if not books or (len(books) < 2 and not allow_single):
        return None
    weights = [median(column) for column in zip(*books.values())]
    forecast = best_outcome(match, [100*w/sum(weights) for w in weights], "market")
    if forecast:
        forecast["sample"] = len(books)
        if len(books) == 1:
            forecast["source"] = "single"
        if len(weights) == 3 and str(match.get("sport_key")).startswith("icehockey"):
            forecast["regulation"] = True
    return forecast


def team_name(name, title):
    name = str(name or "").strip().casefold()
    if title == "Sweden - SHL":
        # The calendar and the price feed use different Swedish transliterations.
        name = "".join(c for c in unicodedata.normalize("NFD", name) if not unicodedata.combining(c))
        return {"malmo redhawks":"malmo if", "farjestads bk":"farjestad bk", "timraa ik":"timra ik",
                "orebro hk":"hc orebro", "lulea hf":"lulea hockey", "linkopings hc":"linkoping hc"}.get(name, name)
    return name


def recent_finals(data, now):
    leagues = defaultdict(list)
    seen = set()
    for row in data.values() if isinstance(data, dict) else ():
        if not isinstance(row, dict) or str(row.get("status")).lower() not in ("settled","finished","completed","ended"):
            continue
        when = timestamp(row.get("commence_time"))
        if not when or not now-timedelta(days=90) <= when < now:
            continue
        h, a = row.get("home_score"), row.get("away_score")
        if any(type(n) != int or n < 0 for n in (h, a)):
            continue
        home, away = (team_name(row.get(k), row.get("sport_title")) for k in ("home_team","away_team"))
        league = (row.get("sport"), row.get("sport_title"))
        if not all(isinstance(part, str) and part for part in league):
            continue
        identity = (league, when.date(), home, away)
        if not home or not away or home == away or identity in seen:
            continue
        seen.add(identity)
        leagues[league].append((when, home, away, h, a))
    for games in leagues.values():
        games.sort(reverse=True)
    return leagues


def form(match, leagues):
    sport = {"icehockey":"ice-hockey", "basketball":"basketball", "soccer":"football"}.get(
        str(match.get("sport_key")).split("_")[0])
    title = {"icehockey_sweden_hockey_league":"Sweden - SHL", "icehockey_nhl":"USA - NHL",
             "icehockey_khl":"Russia - KHL"}.get(match.get("sport_key"), match.get("sport_title"))
    games = leagues.get((sport, title), [])
    # Estimate non-loss in football, outright wins for completed two-way games.
    if sport != "football":
        games = [g for g in games if g[3] != g[4]]
    if len(games) < 6:
        return None
    home, away = (team_name(match[k], title) for k in ("home_team","away_team"))
    draws = sum(x == y for _, _, _, x, y in games)
    # Smooth league rate, then shrink each team's recent form toward that rate.
    baseline = (1 + sum(x > y for _, _, _, x, y in games)) / (2 + len(games) - draws)
    def record(team):
        return [(x > y if team == h else y > x) for _, h, a, x, y in games
                if team in (h, a) and x != y][:10]
    left, right = record(home), record(away)
    n = len(left) + len(right)
    p = (sum(left) + len(right) - sum(right) + 10 * baseline) / (n + 10)
    draw = (draws + 1)/(len(games) + 3) if sport == "football" else 0
    values = [100*p*(1-draw), 100*(1-p)*(1-draw)]
    if sport == "football":
        values.insert(1, 100*draw)
    forecast = best_outcome(match, values, "form" if n else "league")
    if forecast:
        forecast["sample"] = len(games)
    return forecast


def build(matches, predictions, outlook, finals, now):
    by_id = {p["match_id"]: p for p in predictions if p.get("match_id")}
    leagues = recent_finals(finals, now)
    forecasts = {}
    for match in matches:
        key = match.get("id")
        pred = by_id.get(key, {})
        if (not key or not upcoming(match, now) or pred.get("pick") or pred.get("locked")
                or pred.get("is_live") or pred.get("is_finished")
                or not match.get("home_team") or not match.get("away_team")):
            continue
        try:
            analysis = (pred.get("multi_market") or {}).get("analysis") or []
            forecast = (best_outcome(match, outlook(pred), "model", analysis)
                        or consensus(match, now) or form(match, leagues)
                        or consensus(match, now, allow_single=True))
        except (ValueError, KeyError, TypeError, AttributeError):
            logging.getLogger("winpulse.stats").warning("Invalid forecast data for %s", key)
            continue
        if forecast:
            forecast["quality"] = data_quality(forecast, pred.get("multi_market") or {})
            forecasts[key] = forecast
    return forecasts


def attach(pred, match, snapshot, now):
    forecast = snapshot.get("forecasts", {}).get(match.get("id"))
    if (forecast and not pred.get("locked") and not pred.get("pick") and not pred.get("has_prediction")
            and not pred.get("is_live") and not pred.get("is_finished") and upcoming(match, now)):
        pred.update(forecast=forecast, analysis_status="forecast")
    return pred


def official_pick(match, forecast):
    """Convert an outcome to a fully specified score contract, with no implied stake."""
    from prediction_engine import _label_for_market, _outcome_label_fr, _score_market_mass
    if not forecast or forecast.get("regulation"):
        return None  # The final score can include overtime.
    home, away = match.get("home_team"), match.get("away_team")
    if not home or not away or home==away:
        return None
    market, side = forecast["market"], forecast["side"]
    point, source = forecast.get("point"),forecast["source"]
    prob = forecast["probability"]
    if type(prob) not in (float,int) or not 0<prob<100:
        return None
    names = {"home":home,"away":away,"draw":"Draw"}
    raw, team = names.get(side,side), names.get(forecast.get("team"))
    if market in ("totals","team_totals","spreads") and (type(point) not in (float,int) or point%1!=.5):
        return None
    if not _score_market_mass([(0,0,1.)],market,raw,point,team,home,away):
        return None
    text = _outcome_label_fr(market,raw,point)
    if market=="double_chance":
        text = {"1X":home+" ou nul","X2":away+" ou nul","12":home+" ou "+away}[raw]
    if market in ("totals","team_totals") and match["sport_key"].startswith(("basketball","americanfootball","baseball")):
        text = text.replace(" buts"," points")
    if team:
        text = team+" — "+text
    quality = forecast.get("quality","limited")
    # Win probability is unchanged. An unusually broad unverified cover
    # should never acquire a reassuring label just from adding the draw.
    broad = market == "double_chance" and prob > 100 / 1.20
    # Use the same loss thresholds as the primary model. Sparse evidence caps the rating.
    label = "safe" if prob>=72 and not broad and quality in ("rich","partial") else "value" if prob>=55 else "risky"
    return dict(pick=text,pick_raw=raw,pick_point=point,team=team,market=market,
        market_label=_label_for_market(market),pick_odds=None,quote_status="unpriced",num_books=0,
        published_forecast=dict(forecast),probability_source="forecast_"+source,
        model_version="wp-forecast-v1-"+source,probability_basis="unconditional",
        estimated_win_probability=prob,estimated_loss_probability=round(100-prob,2),push_probability=0,
        model_probability=prob,confidence=prob,wp_score=prob,label=label,risk_level=label,
        risk_policy_version="forecast-loss-and-evidence-v1",evidence_level=quality,
        has_prediction=True,official_track_eligible=True,is_combo=False,
        analysis_status="available",unavailable_reason=None)


def publication_rows(matches, predictions, forecasts, now, *, warming=False):
    """Only before kickoff. Include calendar events in registry lookups even after their forecast expires."""
    by_id = {p["match_id"]:p for p in predictions}
    rows = []
    for m in matches:
        key=m["id"]
        pred=by_id.get(key)
        if pred is None:
            pred={k:m.get(k) for k in ("sport_key","sport_title","home_team","away_team","commence_time",
                                       "is_live","is_finished")}
            pred.update(match_id=key,has_prediction=False,pick=None)
        f=forecasts.get(key)
        # A cold history timeout must not freeze a weaker estimate over the model still loading.
        if (f and not warming and upcoming(m,now)
                and not any(pred.get(k) for k in ("pick","locked","is_live","is_finished","is_combo"))):
            choice=official_pick(m,f)
            if choice:
                pred={**pred,**choice}
                pred.pop("selection_check",None)
        rows.append(pred)
    return rows

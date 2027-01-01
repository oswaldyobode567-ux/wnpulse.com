"""Read-only football coverage metrics; never calls a sports provider."""
from datetime import datetime, timezone, timedelta

FAMILIES=("h2h","totals","btts","double_chance","draw_no_bet","spreads","team_totals","h2h_h1","totals_h1","totals_h2")

def timestamp(value):
    try:
        date=datetime.fromisoformat(str(value).replace("Z","+00:00"))
        return date if date.tzinfo else date.replace(tzinfo=timezone.utc)
    except (ValueError,TypeError):
        return None

def build_coverage(snapshot, lookup, recent, now=None):
    now=now or datetime.now(timezone.utc)
    groups={};seen=set()
    for p in snapshot.get("predictions") or []:
        league=p.get("sport_key") or ""; identity=p.get("match_id")
        kickoff=timestamp(p.get("commence_time"))
        if not league.startswith("soccer_") or not identity or identity in seen or not kickoff or kickoff<=now or p.get("is_live") or p.get("is_finished") or p.get("is_mock"):
            continue
        seen.add(identity)
        group=groups.setdefault(league,{"matches":0,"history_ready":0,"free_history_used":0,"independent_estimate":0,
            "fresh_quote":0,"missing_history":0,"missing_fresh_quote":0,"no_pick":0,
            "markets":{key:{"received":0,"analyzed":0,"selected":0} for key in FAMILIES}})
        group["matches"]+=1
        stats=lookup(snapshot.get("real_stats_map") or {},p.get("home_team",""),p.get("away_team","")) or {}
        ready=bool(not stats.get("estimated_ai") and stats.get("real_data_used") and all(recent(stats.get("history_"+side),now) for side in ("home","away")))
        group["history_ready"]+=int(ready);group["missing_history"]+=int(not ready)
        group["free_history_used"]+=int(ready and bool(stats.get("history_fallback")))
        model=p.get("multi_market") or {}
        group["independent_estimate"]+=int(bool(model.get("analysis")) and model.get("expected_home_goals") is not None)
        coverage=p.get("market_coverage") or {}
        # The published shortlist can be empty despite fresh comparable quotes.
        fresh=coverage.get("quoted_lines", 0)>0 if "quoted_lines" in coverage else any(q.get("quote_status")=="fresh" and q.get("selection_available") is not False and timestamp(q.get("quote_updated_at")) and timedelta(0)<=now-timestamp(q.get("quote_updated_at"))<=timedelta(hours=6) for q in (p.get("markets") or []))
        group["fresh_quote"]+=int(fresh);group["missing_fresh_quote"]+=int(not fresh)
        group["no_pick"]+=int(not p.get("pick"))
        for key,counts in group["markets"].items():
            counts["received"]+=int(key in (coverage.get("received") or []))
            counts["analyzed"]+=int(key in (coverage.get("analyzed") or []))
            counts["selected"]+=int((p.get("market") or coverage.get("selected_market"))==key and bool(p.get("pick")))
    totals={key:sum(row[key] for row in groups.values()) for key in ("matches","history_ready","free_history_used","independent_estimate","fresh_quote","missing_history","missing_fresh_quote","no_pick")}
    return {"scope":"upcoming_football_snapshot","competitions":groups,"totals":totals,"checked_at":now.isoformat(),
        "source_cache_updated_at":snapshot.get("source_cache_updated_at")}

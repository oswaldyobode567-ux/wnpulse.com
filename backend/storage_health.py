"""Small, read-only MongoDB storage inventory. Never log document contents."""
import asyncio
import logging

log = logging.getLogger("uvicorn.error")
_MB = 1_000_000
_TABLES = (
    "scores_cache", "predictions_history", "stats_cache", "odds_cache", "real_stats_cache",
    "decision_snapshots", "prediction_shadow_history", "official_prediction_registry",
    "independent_market_forecasts", "observed_forecasts", "model_comparison_forecasts",
    "entity_media", "share_artwork", "enrichment_state", "football_fixture_statistics",
    "montante_selection_observations", "system_meta", "observed_results", "scores_archive",
    "football_context", "media_health", "value_bet_archive", "today_combo_history",
)


async def inventory(db, phase):
    try:
        stats = await asyncio.wait_for(db.command("dbStats", scale=1), timeout=6)
        log.info("Storage audit %s documents_MB=%.2f index_MB=%.2f", phase,
                 stats["dataSize"] / _MB, stats["indexSize"] / _MB)
    except Exception as exc:
        log.warning("Storage audit %s totals unavailable (%s)", phase, type(exc).__name__)
    sizes = {}
    for name in _TABLES:
        try:
            info = await asyncio.wait_for(db.command("collStats", name, scale=1), timeout=5)
            sizes[name] = (info["size"], info["count"])
        except Exception as exc:
            if name == "scores_cache":
                log.warning("Storage audit collection stats unavailable (%s)", type(exc).__name__)
        await asyncio.sleep(.08)
    largest = sorted(sizes, key=lambda n: sizes[n][0], reverse=True)[:12]
    log.info("Storage audit %s collections=%d MB/count %s", phase, len(sizes),
             " ".join(f"{n}={sizes[n][0]/_MB:.2f}/{sizes[n][1]}" for n in largest))


async def report_storage(db, phase):
    try:
        await asyncio.wait_for(inventory(db, phase), timeout=35)
    except Exception as exc:
        log.warning("Storage audit postponed (%s)", type(exc).__name__)

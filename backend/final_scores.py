"""Public final scores, independent of picks, role, statistics and settlements."""
import asyncio
import re
import unicodedata
from datetime import datetime, timedelta, timezone

from request_capacity import PublicReads

_recent = PublicReads(capacity=2, concurrency=1)
_fields = {key: 1 for key in ("event_id", "home_team", "away_team", "sport_key",
                              "sport_title", "commence_time", "scores", "completed")}


def search_key(value):
    text = "".join(c for c in unicodedata.normalize("NFKD", str(value or "")).casefold() if c.isalnum())
    # Transliteration aliases apply only to search, never to settlement or team IDs.
    return re.sub(r"[ei]tt?ifa[qk]", "ettifaq", text)


def prepare(rows, now, parse_date, score_pair, normalize_sport):
    by_id, conflicted = {}, set()
    for row in rows:
        key = str(row.get("event_id") or row.get("id") or "")
        start = parse_date(row.get("commence_time"))
        if (not key or row.get("completed") is not True or not start or
                not now - timedelta(days=30) <= start <= now or
                not row.get("home_team") or not row.get("away_team")):
            continue
        scores = row.get("scores")
        if not isinstance(scores, list) or len(scores) != 2 or not all(isinstance(s, dict) for s in scores):
            continue
        home, away = score_pair(row)
        if home is None or away is None:
            continue
        item = {k: row.get(k) for k in ("home_team", "away_team", "sport_key")}
        item.update(match_id=key, sport=normalize_sport(row), league=row.get("sport_title") or "",
                    commence_time=start.astimezone(timezone.utc).isoformat(), final_score=f"{home}-{away}")
        old = by_id.get(key)
        if old and any(old[k] != item[k] for k in ("home_team", "away_team", "final_score")):
            conflicted.add(key)
        by_id[key] = item
    unique, conflicts = {}, set()
    for key, row in by_id.items():
        if key in conflicted:
            continue
        fixture = tuple(row[k] for k in ("sport_key", "commence_time", "home_team", "away_team"))
        if fixture in unique and unique[fixture]["final_score"] != row["final_score"]:
            conflicts.add(fixture)
        unique[fixture] = row
    finals = sorted((r for k, r in unique.items() if k not in conflicts),
                    key=lambda r: r["commence_time"], reverse=True)
    return [(row, tuple(search_key(row[k]) for k in ("home_team", "away_team", "league")))
            for row in finals]


async def find_finals(db, query, sport, parse_date, score_pair, normalize_sport):
    needle = search_key(query[:100])
    if len(needle) < 3:
        return []

    async def load():
        now = datetime.now(timezone.utc)
        async def archive():
            cursor = db.scores_archive.find({"completed": True,
                "commence_time": {"$gte": (now-timedelta(days=30)).isoformat()}}, _fields)
            return await cursor.sort("commence_time", -1).limit(12000).to_list(length=12000)

        async def live():
            cache = await db.scores_cache.find_one({"_id": "live_scores"}, {"data": 1})
            return (cache or {}).get("data") or []

        sources = await asyncio.gather(asyncio.wait_for(archive(), 5), asyncio.wait_for(live(), 3),
                                       return_exceptions=True)
        if all(isinstance(s, BaseException) for s in sources):
            raise sources[0]
        rows = [r for source in sources if isinstance(source, list) for r in source if isinstance(r, dict)]
        return await asyncio.to_thread(prepare, rows, now, parse_date, score_pair, normalize_sport)

    items = await _recent.get("finals", 90, load, stale_seconds=90)
    return [row for row, keys in items if sport in ("all", row["sport"])
            and (any(needle in k for k in keys) or needle == keys[0] + keys[1])][:10]


def coverage(rows, snapshot):
    """Compare final scores with the published journal without exposing any forecast."""
    if not snapshot or not rows:
        return []
    ids = {row["match_id"] for row in rows}
    states = {"won", "lost", "pending", "void"}
    def by_id(records):
        return {r["match_id"]: r["result"] for r in records
                if r.get("match_id") in ids and r.get("result") in states}
    official, published = by_id(snapshot[1]), by_id(snapshot[2])
    return [(key, official.get(key, "missing"), published.get(key, "ungraded"))
            for key in sorted(ids) if published.get(key) != "won"]

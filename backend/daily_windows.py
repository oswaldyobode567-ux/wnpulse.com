"""Private rolling kickoff windows and immutable, independently rechecked proposals."""
from collections import defaultdict
import hashlib
from math import prod

import daily_review
import daily_selection as daily
from match_forecast import timestamp, upcoming


def key(ticket):
    # A price or operator move is not a new sporting selection.
    identities = sorted(daily_review.identity(leg) for leg in ticket["legs"])
    return hashlib.sha256("|".join(identities).encode()).hexdigest()[:24]


def choose(passed, stats):
    """Compare exact lines at one book, using a moving hour rather than clock buckets."""
    starts = sorted({timestamp(l["commence_time"]) for legs in passed.values() for l in legs})
    tickets = {}
    while starts:
        anchor = starts[0]
        end = anchor + daily.WINDOW
        pool = {book: [leg for leg in legs if anchor <= timestamp(leg["commence_time"]) <= end]
                for book, legs in passed.items()}
        candidates, _ = daily.choose(pool, stats, reviewed=True, by_size=True)
        if not candidates:
            starts.pop(0)
            continue
        if 1 in candidates:
            # Do not consume a later match which could pair in the next window.
            first = {book: [leg for leg in legs if timestamp(leg["commence_time"]) == anchor]
                     for book, legs in pool.items()}
            candidates, _ = daily.choose(first, stats, reviewed=True, by_size=True)
        slot = anchor.astimezone(daily.ZONE).strftime("%H%M")
        ranked = sorted(candidates.values(), reverse=True,
                        key=lambda t: (t["strict"], t["probability"], t["simulation"]["p10"]))
        for order, ticket in enumerate(ranked):
            legs = sorted(ticket["legs"], key=lambda l: timestamp(l["commence_time"]))
            ticket.update(legs=legs, slot=slot, start=legs[0]["commence_time"], slot_order=order,
                          end=legs[-1]["commence_time"], proposal=key(ticket))
            tickets[slot if not order else slot + "-alt"] = ticket
        starts = [t for t in starts if t > (anchor if 1 in candidates else end)]
    return tickets, stats


def reconcile(records, state, snapshot, now, fresh):
    """Report actual changes while retaining the original terms and consensus."""
    matches = {str(m["id"]): m for m in snapshot.get("matches", [])}
    same = state.get("revision") == snapshot.get("timestamp")
    quotes = {}
    latest = {t["proposal"]: t for t in state.get("tickets", {}).values()}
    rows = []
    for record in records:
        if not record.get("slot"):
            continue  # Older all-day combinations remain in the archive only.
        ticket = dict(record, legs=[dict(leg) for leg in record["legs"]])
        rows.append(ticket)
        reasons = []
        current = []
        revised = []
        candidate = latest.get(ticket["proposal"])
        book = ticket["book"]
        if fresh and same and candidate:
            book = candidate["book"]
            ticket["current_operator"] = candidate["operator"]
        if ticket["result"] != "pending":
            reasons.append("settled")
        if timestamp(ticket["start"]) <= now:
            reasons.append("started")
        if not fresh or not same or snapshot.get("warming_history"):
            reasons.append("checking")
        for leg in ticket["legs"]:
            mid = str(leg["match_id"])
            match = matches.get(mid)
            if not match:
                reasons.append("missing")
                continue
            if (any(match.get(k) != leg[k] for k in ("sport_key","home_team","away_team"))
                    or timestamp(match["commence_time"]) != timestamp(leg["commence_time"])):
                reasons.append("rescheduled")
                continue
            if not upcoming(match, now):
                reasons.append("unavailable")
                continue
            squad = daily.squad_status(match, state.get("docs", {}).get(mid), now)
            leg["current_squad"] = squad
            if squad == "reported":
                reasons.append("squad")
            if mid not in quotes:
                quotes[mid] = daily.prices(match, now)
            books = quotes[mid].get(tuple(leg["contract"]), {})
            quote = books.get(book)
            if len(books) < 2 or not quote:
                reasons.append("quotes")
            else:
                leg["current_odds"] = quote[0]
                current.append(quote[0])
            identity = daily_review.identity(leg)
            if fresh and same and not snapshot.get("warming_history"):
                if identity not in state.get("accepted", set()):
                    reasons.append(state.get("decisions", {}).get(identity, "review"))
                else:
                    approved = state["approved_books"].get((identity, book))
                    if not approved:
                        reasons.append("operator")
                    else:
                        revised.append(approved)
        if len(current) == len(ticket["legs"]):
            ticket["current_odds"] = round(prod(current), 4)
        if len(revised) == len(ticket["legs"]):
            # Recheck the whole coupon, even when another option tops the new ranking.
            joint = prod(leg["review"]["estimate"] / 100 for leg in revised)
            if len(revised) > 1 and (joint < daily.MIN_JOINT or any(
                    leg["forecast"]["probability"] < daily.MIN_LEG for leg in revised)):
                reasons.append("review")
            ticket["current_probability"] = round(100 * joint, 2)
            deadlines = [timestamp(ticket["start"])]
            for leg in revised:
                deadlines.append(timestamp(leg["quoted_at"]) + daily.MAX_AGE)
            ticket["valid_until"] = min(deadlines).isoformat()
            if candidate:
                ticket["valid_until"] = candidate["valid_until"]
        if not reasons and timestamp(ticket["valid_until"]) <= now:
            reasons.append("expired")
        ticket["active"] = not reasons
        ticket["status"] = reasons[0] if reasons else "confirmed"
    return rows


def arrange(rows):
    by_slot = defaultdict(list)
    for row in rows:
        by_slot[row["slot"]].append(row)
    main, opportunities = [], []
    for slot in sorted(by_slot):
        group = sorted(by_slot[slot], key=lambda r: (r["captured_at"], r.get("slot_order", 0)))
        first = group[0]
        if first["status"] not in ("settled", "started"):
            main.append(first)
        opportunities.extend(t for t in group[1:] if t["status"] not in ("settled", "started"))
    return main, opportunities

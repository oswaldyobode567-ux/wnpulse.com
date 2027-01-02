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


def review_family(leg):
    market, side, *_ = leg["contract"]
    if market == "totals" and leg["sport_key"].startswith("soccer_"):
        return (market, side)
    return (market, None)


def review_pool(pool, records, stats_map=None, now=None):
    """Two distinct markets per fixture, retaining all bookmakers on those exact lines."""
    previous = {daily_review.identity(l) for t in records for l in t["legs"]}
    choices = defaultdict(dict)
    for legs in pool.values():
        for leg in legs:
            token = daily_review.identity(leg)
            score = (leg["forecast"]["probability"], leg["books"], leg["team_games"], token)
            choices[leg["match_id"]][token] = (review_family(leg), score, leg)
    allowed = set()
    for options in choices.values():
        # Keep one viable previous choice in contention. Reserve space for
        # new information, even if several old lines exist for a match.
        kept = previous.intersection(options)
        pinned = max(kept, key=lambda x: options[x][1], default=None)
        order = sorted(options, key=lambda x: (x == pinned, options[x][1]), reverse=True)
        top = options[order[0]][2]
        # If a high ceiling leads on an open fixture, explicitly compare the
        # strongest qualifying lower bound. Never invent or relax a quote.
        if (review_family(top) == ("totals", "Under") and top["contract"][2] in (3.5, 4.5)
                and now and stats_map):
            opposite = next((k for k in order if options[k][0] == ("totals", "Over")
                             and options[k][2]["contract"][2] in (1.5, 2.5)), None)
            if opposite:
                stats = daily_review.lookup_real_stats(stats_map, top["home_team"], top["away_team"]) or {}
                samples = daily_review.team_form(top, stats, [], now)
                if samples and daily_review.open_fixture(samples):
                    order.remove(opposite)
                    order.insert(1, opposite)
        families = set()
        for token in order:
            family = options[token][0]
            if family in families:
                continue
            allowed.add(token)
            families.add(family)
            if len(families) == 2:
                break
    return {book: [leg for leg in legs if daily_review.identity(leg) in allowed]
            for book, legs in pool.items()}


def prepare(ticket, slot, order):
    legs = sorted(ticket["legs"], key=lambda l: timestamp(l["commence_time"]))
    ticket.update(legs=legs, slot=slot, start=legs[0]["commence_time"], slot_order=order,
                  end=legs[-1]["commence_time"], proposal=key(ticket))


def extend(tickets, passed, records, stats):
    """Revisit saved singles, doubles and triples against the new pool before kickoff."""
    existing = {t["proposal"] for t in records}
    covered = [{daily_review.identity(l) for l in t["legs"]} for t in tickets.values()]
    for original in records:
        if len(original["legs"]) >= 4:
            continue
        required = frozenset(daily_review.identity(l) for l in original["legs"])
        if any(required < group for group in covered):
            continue
        earliest = min(timestamp(l["commence_time"]) for l in original["legs"])
        latest = max(timestamp(l["commence_time"]) for l in original["legs"])
        pool = {}
        for book, legs in passed.items():
            near = [l for l in legs if latest - daily.WINDOW <= timestamp(l["commence_time"]) <= earliest + daily.WINDOW]
            if len(near) > len(required) and required.issubset(daily_review.identity(l) for l in near):
                pool[book] = near
        if not pool:
            continue
        options, _ = daily.choose(pool, stats, reviewed=True, by_size=True, required=required)
        for ticket in options.values():
            prepare(ticket, original["slot"], 4)
            if ticket["proposal"] in existing:
                continue
            ticket["extends"] = original["proposal"]
            tickets["extension-" + ticket["proposal"]] = ticket
            existing.add(ticket["proposal"])
            covered.append({daily_review.identity(l) for l in ticket["legs"]})


def choose(passed, stats, records=()):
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
            prepare(ticket, slot, order)
            suffix = ("", "-alt", "-four")[order]
            tickets[slot + suffix] = ticket
        starts = [t for t in starts if t > (anchor if 1 in candidates else end)]
    extend(tickets, passed, records, stats)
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
            ticket["current_book"] = book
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
        visible = [t for t in group if t["status"] not in ("settled", "started")]
        if visible:
            main.append(visible[0])
            opportunities.extend(visible[1:])
    return main, opportunities


def selected_reviews(tickets, details):
    """Only contracts present on currently confirmed tickets, with no duplicates."""
    by_identity = {r["identity"]: r for r in details if r.get("decision") == "accepted"}
    seen = defaultdict(set)
    result = []
    for ticket in sorted(tickets, key=lambda t: not t.get("preferred")):
        if not ticket["active"]:
            continue
        for leg in ticket["legs"]:
            mid, market = leg["match_id"], review_family(leg)
            info = by_identity.get(daily_review.identity(leg))
            if not info or market in seen[mid] or len(seen[mid]) >= 2:
                continue
            seen[mid].add(market)
            result.append(dict(info, commence_time=leg["commence_time"], market=market[0],
                               proposal=ticket["proposal"]))
    return result


def prefer(tickets, state):
    """One current combination. Rank reviewed estimates, never a single or an expired offer."""
    candidates = [t for t in tickets if t["active"] and len(t["legs"]) > 1]
    if not candidates:
        return
    def score(ticket):
        book = ticket.get("current_book", ticket["book"])
        legs = [state["approved_books"][daily_review.identity(l), book] for l in ticket["legs"]]
        warnings = daily_review.ranking_risk(legs)
        p = ticket["current_probability"]
        return (p - 2*daily_review.dependence(legs) - warnings, p,
                min(l["books"] for l in legs), -timestamp(ticket["start"]).timestamp())
    max(candidates, key=score)["preferred"] = True


def display_groups(records, rows, snapshot, now):
    """Only pending pregame tickets or unfinished combinations can contain team names."""
    current = {m["id"]: m for m in snapshot.get("matches", [])}
    upcoming_rows, tracking = [], []
    counts = dict(won=0, lost=0, ungraded=0, pending=0)
    by_id = {r["proposal"]: r for r in rows}
    for t in records:
        status = t["result"]
        if status != "pending":
            counts[status if status in counts else "ungraded"] += 1
            continue
        states = t.get("leg_results") or []
        started, remaining = False, False
        for index, leg in enumerate(t["legs"]):
            match = current.get(leg["match_id"], {})
            done = bool((index < len(states) and states[index]) or match.get("completed")
                        or match.get("is_finished") or match.get("cancelled"))
            live = bool(match.get("is_live"))
            before = timestamp(leg["commence_time"]) > now
            started |= done or live or not before
            remaining |= not done and (live or before)
        row = by_id.get(t.get("proposal"))
        if not started:
            if row:
                upcoming_rows.append(row)
        elif len(t["legs"]) > 1 and remaining and "lost" not in states:
            tracking.append(dict(proposal=t.get("proposal",t.get("_id")), legs=[
                {k: leg[k] for k in ("match_id","home_team","away_team","pick","commence_time")}
                for leg in t["legs"]], leg_results=states, end=t["legs"][-1]["commence_time"]))
        else:
            counts["pending"] += 1
    return upcoming_rows, tracking, counts

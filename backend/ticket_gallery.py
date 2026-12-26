"""Owner-supplied ticket records. Never included in WinPulse model statistics."""
import asyncio
import base64
import binascii
import io
import re
from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import Depends, HTTPException, Response
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator
from pymongo.errors import DuplicateKeyError


# No year was shown on the screenshots. Each row is home, away, score,
# selection (boolean for both teams to score, otherwise market key), decimal odds.
# Monetary amounts and total odds are as displayed, not recalculated returns.
def record(key, day, odds, stake, payout, legs):
    return dict(id=key, date=day, odds=odds, count=len(legs), stake=stake,
                payout=payout, legs=legs, published=True)


ORIGINALS = [
    # Selections and final scores matched to /api/track-record?result_mode=match
    # on 26 Dec 2026. A settled selection is not confirmation of a payout.
    record("dec26", "26/12", 11.15, 50000, 557500, [
        ["Hull City", "Liverpool", "1–1", "under_3.5", 1.51],
        ["Kilmarnock", "Rangers", "1–4", "away", 1.32],
        ["Avellino", "Juve Stabia", "6–0", "home", 2.05],
        ["Tottenham Hotspur", "Bournemouth", "1–0", "under_2.5", 2.10],
        ["Leicester City", "Wimbledon", "4–1", "home", 1.30],
    ]),
    # The four rounded prices yield 5.76. The ticket itself shows 5.78.
    record("dec25", "25/12", 5.78, 50000, 289000, [
        ["UNLV Rebels", "San Diego State Aztecs", "47–25", "home", 1.77],
        ["Philadelphia Eagles", "Houston Texans", "13–17", "away", 1.36],
        ["New York Knicks", "San Antonio Spurs", "91–93", "away", 1.65],
        ["Chicago Bears", "Green Bay Packers", "21–19", "home", 1.45],
    ]),
    record("dec15", "15/12", 10.46, 50000, 523000, [
        ["Omonia Aradippou", "Omónia Nicosie", "2–2", True, 1.78],
        ["Al Ahli SC", "Al-Ettifaq", "3–1", True, 1.90],
        ["Bologne", "Palerme", "3–2", True, 1.70],
        ["Manchester City", "Bradford City", "5–0", False, 1.82],
    ]),
    record("dec13", "13/12", 10.37, 5000, 51850, [
        ["Osijek", "NK Varazdin", "2–1", True, 1.86],
        ["Slavia Prague", "Slovan Liberec", "1–2", True, 1.74],
        ["Midtjylland", "Copenhague", "3–0", False, 1.76],
        ["Real Sociedad", "Getafe", "2–0", False, 1.82],
    ]),
    record("dec12", "12/12", 10.44, 35000, 365400, [
        ["Paris SG", "Paris FC", "2–0", False, 1.55],
        ["Lecce", "Sassuolo", "0–1", False, 1.98],
        ["Manchester City", "Chelsea", "3–3", True, 2.10],
        ["Malaga", "FC Barcelone", "0–6", False, 1.62],
    ]),
    record("dec11", "11/12", 14.78, 5000, 73900, [
        ["Guingamp", "Dijon", "0–1", False, 2.10],
        ["Laval", "Dunkerque", "2–4", True, 2.00],
        ["Nancy", "Clermont", "1–1", True, 1.76],
        ["Hambourg", "Schalke 04", "1–3", True, 2.00],
    ]),
    record("dec05", "05/12", 11.62, 50000, 581000, [
        ["Union Berlin", "Hambourg", "1–2", True, 2.00],
        ["Leeds", "Ipswich", "2–1", True, 1.70],
        ["Rayo Vallecano", "Levante", "2–1", True, 1.92],
        ["Lille", "Auxerre", "1–1", True, 1.78],
    ]),
    record("undated", "", 10.93, 27500, 300575, [
        ["Slavia Prague", "Slovan Liberec", "1–2", True, 1.71],
        ["FC Midtjylland", "Copenhague", "3–0", False, 1.79],
        ["NK Osijek", "Varaždin", "2–1", True, 1.88],
        ["Real Sociedad", "Getafe", "2–0", False, 1.90],
    ]),
]
BASE = {row["id"]: row for row in ORIGINALS}


class TicketChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["publish", "hide", "feature", "unfeature", "upload", "remove"]
    version: str = Field(max_length=40)
    date: str = Field(default="", max_length=10)
    odds: Annotated[float, Field(gt=1, le=1000000, allow_inf_nan=False)] | None = None
    count: Annotated[int, Field(strict=True, ge=2, le=100)] | None = None
    image: str = Field(default="", max_length=1800000)
    checked: StrictBool = False

    @field_validator("date")
    @classmethod
    def date_only(cls, value):
        if value:
            if not re.fullmatch(r"[0-9]{2}/[0-9]{2}(/[0-9]{4})?", value):
                raise ValueError("date")
            datetime.strptime(value if len(value) == 10 else value+"/2000", "%d/%m/%Y")
        return value


def prepare_images(encoded):
    """Validate pixels, discard metadata and serve only bounded WebP encodings."""
    try:
        raw = base64.b64decode(encoded, validate=True)
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as image:
            if image.width*image.height > 12000000 or min(image.size) < 150 or getattr(image, "is_animated", False):
                raise ValueError("size")
            rgb = ImageOps.exif_transpose(image).convert("RGB")
            rgb.info.clear()
            result = {}
            for key, size in (("photo", (1350, 2100)), ("thumb", (540, 860))):
                rgb.thumbnail(size, Image.Resampling.LANCZOS)
                output = io.BytesIO()
                rgb.save(output, format="WEBP", quality=89, method=4)
                result[key] = output.getvalue()
            return result
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError, binascii.Error):
        raise HTTPException(422, "Image invalide ou trop grande.")


def install_ticket_gallery(app, db, auth, admin):
    collection = db.ticket_gallery
    fields = {"photo": 0, "thumb": 0}

    async def listing(manage=False):
        rows = {key: {**value, "version": "0", "featured": False} for key, value in BASE.items()}
        async for stored in collection.find({}, fields):
            key = stored.pop("_id")
            rows[key] = {**rows.get(key, {}), **stored, "id": key}
        ordered = sorted(rows.values(), key=lambda row: (
            row.get("featured", False), row.get("created_at", "")), reverse=True)
        items = []
        for row in ordered:
            if row.get("removed") or not (row.get("published") or manage):
                continue
            keys = ("id", "date", "count", "odds", "stake", "payout", "legs", "featured", "image_id")
            if manage:
                keys += ("published", "version")
            items.append({key: row[key] for key in keys if key in row})
        return {"items": items if manage else items[:40]}

    @app.get("/api/ticket-gallery")
    async def tickets(response: Response):
        response.headers["Cache-Control"] = "no-store"
        return await listing()

    @app.get("/api/admin/ticket-gallery")
    async def manage_tickets(payload=Depends(auth)):
        await admin(payload)
        return await listing(True)

    async def photo(ticket_id, image_id, size, manage=False):
        query = {"_id": ticket_id, "image_id": image_id}
        if not manage:
            query["published"] = True
        item = await collection.find_one(query, {size: 1})
        if not item or not item.get(size):
            raise HTTPException(404)
        return Response(content=item[size], media_type="image/webp",
                        headers={"Cache-Control": "private, no-store" if manage else "public, max-age=60"})

    @app.get("/api/ticket-gallery/{ticket_id}/{image_id}/{size}")
    async def public_image(ticket_id: str, image_id: str, size: Literal["photo","thumb"]):
        return await photo(ticket_id, image_id, size)

    @app.get("/api/admin/ticket-gallery/{ticket_id}/{image_id}/{size}")
    async def admin_image(ticket_id: str, image_id: str, size: Literal["photo","thumb"], payload=Depends(auth)):
        await admin(payload)
        return await photo(ticket_id, image_id, size, True)

    @app.post("/api/admin/ticket-gallery/{ticket_id}")
    async def save(ticket_id: str, body: TicketChange, payload=Depends(auth)):
        actor = await admin(payload)
        new = ticket_id == "new"
        if new:
            ticket_id = uuid4().hex
        stored = await collection.find_one({"_id": ticket_id}, fields)
        if not new and ((not stored and ticket_id not in BASE) or (stored or {}).get("removed")):
            raise HTTPException(404)
        current = {**BASE.get(ticket_id, {}), **(stored or {})}
        if body.version != current.get("version", "0"):
            raise HTTPException(409, "Actualise la galerie.")
        if new and body.action != "upload":
            raise HTTPException(422)
        now = datetime.now(timezone.utc).isoformat()
        update = {"version": uuid4().hex, "modified_by": actor["id"], "updated_at": now}
        if body.action == "upload":
            if not body.checked or not body.count or body.odds is None or not body.image:
                raise HTTPException(422, "Vérifie les informations du ticket.")
            if current.get("legs") and (body.odds != current["odds"] or body.count != current["count"]):
                raise HTTPException(422, "Utilise la cote et le nombre de matchs de cette fiche.")
            update.update(await asyncio.to_thread(prepare_images, body.image))
            update.update(image_id=uuid4().hex, date=body.date, odds=body.odds, count=body.count,
                          published=False, featured=False, created_at=current.get("created_at", now))
        elif body.action == "publish":
            if not body.checked or not (current.get("image_id") or current.get("legs")):
                raise HTTPException(422, "Une capture du résultat final est nécessaire.")
            update["published"] = True
        elif body.action in ("hide", "remove"):
            update.update(published=False, featured=False)
        elif body.action in ("feature", "unfeature"):
            if not current.get("published"):
                raise HTTPException(422)
            update.update(featured=body.action == "feature", published=True)
        query = {"_id": ticket_id}
        if stored:
            query["version"] = body.version
        try:
            if body.action == "remove" and ticket_id not in BASE:
                result = await collection.delete_one(query)
                changed = result.deleted_count
            else:
                changes = {"$set": update}
                if body.action == "remove":
                    changes["$unset"] = {"photo": "", "thumb": "", "image_id": ""}
                if stored:
                    result = await collection.update_one(query, changes)
                    changed = result.matched_count
                else:
                    await collection.insert_one({"_id": ticket_id, **update})
                    changed = True
        except DuplicateKeyError:
            changed = False
        if not changed:
            raise HTTPException(409, "Actualise la galerie.")
        return {"ok": True, "id": ticket_id}

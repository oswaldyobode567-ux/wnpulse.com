"""Authorization-code sign-in for WNPulse. No provider tokens are persisted."""
import registration_region
import base64
import hashlib
import logging
import os
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
import jwt
from cryptography.hazmat.primitives.serialization import load_pem_private_key
from fastapi import HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, EmailStr, Field, StrictBool, TypeAdapter, ValidationError

ORIGINS = ("https://www.wnpulse.com", "https://wnpulse.com")
CALLBACK = "https://wnpulsecom-production.up.railway.app/api/auth/social/{}/callback"
PROVIDERS = {
    "google": ("https://accounts.google.com/o/oauth2/v2/auth",
               "https://oauth2.googleapis.com/token", "https://www.googleapis.com/oauth2/v3/certs",
               ("https://accounts.google.com", "accounts.google.com")),
    "apple": ("https://appleid.apple.com/auth/authorize",
              "https://appleid.apple.com/auth/token", "https://appleid.apple.com/auth/keys",
              ("https://appleid.apple.com",)),
}


class Start(BaseModel):
    challenge: str = Field(pattern=r"^[a-f0-9]{64}$")
    signup: StrictBool
    whatsapp_number: str | None = Field(default=None, max_length=40)
    whatsapp_marketing_opt_in: StrictBool = False
    whatsapp_consent_version: str | None = Field(default=None, max_length=50)
    age_confirmed: StrictBool = False
    referral: str | None = Field(default=None, max_length=64)


class Finish(BaseModel):
    ticket: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    verifier: str = Field(pattern=r"^[a-f0-9]{64}$")


def _digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def _env(provider, field):
    return os.getenv(f"WNPULSE_{provider.upper()}_{field}", "").strip()


def _secret(provider):
    if provider == "google":
        return _env(provider, "CLIENT_SECRET")
    key = load_pem_private_key(_env(provider, "PRIVATE_KEY").replace("\\n", "\n").encode(), None)
    now = int(time.time())
    return jwt.encode({"iss": _env(provider, "TEAM_ID"), "iat": now, "exp": now + 300,
                       "aud": "https://appleid.apple.com", "sub": _env(provider, "CLIENT_ID")},
                      key, algorithm="ES256", headers={"kid": _env(provider, "KEY_ID")})


async def _exchange(provider, code, flow):
    _, token_url, keys_url, issuers = PROVIDERS[provider]
    client = _env(provider, "CLIENT_ID")
    data = {"client_id": client, "client_secret": _secret(provider), "code": code,
            "grant_type": "authorization_code", "redirect_uri": CALLBACK.format(provider)}
    if provider == "google":
        data["code_verifier"] = flow["pkce"]
    async with httpx.AsyncClient(timeout=8) as http:
        response = await http.post(token_url, data=data)
        response.raise_for_status()
        token = response.json()["id_token"]
        header = jwt.get_unverified_header(token)
        if header["alg"] != "RS256":
            raise ValueError("Unexpected signing algorithm")
        response = await http.get(keys_url)
        response.raise_for_status()
        key = next(k for k in response.json()["keys"]
                   if k.get("kid") == header["kid"] and k.get("kty") == "RSA")
    claims = jwt.decode(token, jwt.PyJWK.from_dict(key).key, algorithms=["RS256"],
                        audience=client, issuer=list(issuers),
                        options={"require": ["iss", "aud", "exp", "iat", "sub", "nonce"]})
    if (claims["nonce"] != flow["nonce"] or claims.get("azp", client) != client
            or not isinstance(claims["sub"], str) or not claims["sub"]):
        raise ValueError("Invalid identity")
    identity = {"provider": provider, "sub": claims["sub"]}
    if claims.get("email_verified") in (True, "true") and claims.get("email"):
        identity["email"] = TypeAdapter(EmailStr).validate_python(claims["email"])
        identity["name"] = str(claims.get("name") or "")[:120]
    return identity


def install_social_auth(app, db, session, limit, rate_key):
    enabled = []
    flows = db.social_flows

    @app.on_event("startup")
    async def configure():
        enabled.clear()
        for provider in PROVIDERS:
            required = ("CLIENT_SECRET",) if provider == "google" else ("TEAM_ID", "KEY_ID", "PRIVATE_KEY")
            if not all(_env(provider, field) for field in ("CLIENT_ID", *required)):
                continue
            try:
                _secret(provider)
                await flows.create_index("expires", expireAfterSeconds=0)
                await db.users.create_index("email", unique=True)
                await db.users.create_index(f"social.{provider}", unique=True, sparse=True)
                enabled.append(provider)
            except Exception:
                logging.error("Social login disabled for %s. Check configuration and indexes.", provider)

    @app.get("/api/auth/social/providers")
    async def providers(request: Request):
        return {"providers": enabled if request.headers.get("origin") in ORIGINS else []}

    @app.post("/api/auth/social/{provider}/start")
    async def start(provider: str, payload: Start, request: Request):
        origin = request.headers.get("origin")
        if provider not in enabled or origin not in ORIGINS:
            raise HTTPException(403, "social_unavailable")
        if payload.signup and not payload.age_confirmed:
            raise HTTPException(400, "social_age")
        if payload.signup and not (payload.whatsapp_number or "").strip() and registration_region.requires_whatsapp(request):
            raise HTTPException(400, registration_region.REQUIRED)
        await limit("social_start", rate_key(request), limit=30, window_seconds=900)
        state, nonce, pkce = (secrets.token_urlsafe(32) for _ in range(3))
        params = {"client_id": _env(provider, "CLIENT_ID"), "response_type": "code",
                  "redirect_uri": CALLBACK.format(provider), "state": state, "nonce": nonce}
        if provider == "google":
            digest = hashlib.sha256(pkce.encode()).digest()
            params.update(scope="openid email profile", code_challenge_method="S256",
                          code_challenge=base64.urlsafe_b64encode(digest).decode().rstrip("="))
        else:
            params.update(scope="email", response_mode="form_post")
        await flows.insert_one({**payload.model_dump(), "_id": _digest(state), "stage": "start",
                                "origin": origin, "provider": provider, "nonce": nonce, "pkce": pkce,
                                "expires": datetime.now(timezone.utc) + timedelta(minutes=10)})
        return {"url": PROVIDERS[provider][0] + "?" + urlencode(params)}

    async def callback(provider, params):
        state = str(params.get("state") or "")
        flow = await flows.find_one_and_delete({"_id": _digest(state), "stage": "start",
                                                "provider": provider, "expires": {"$gt": datetime.now(timezone.utc)}})
        origin = flow["origin"] if flow else ORIGINS[0]
        failure = RedirectResponse(origin + "/login#wp_signin=failed", status_code=303)
        if not flow or provider not in enabled or not params.get("code") or params.get("error"):
            return failure
        try:
            identity = await _exchange(provider, params["code"], flow)
        except (httpx.HTTPError, jwt.PyJWTError, ValueError, TypeError, KeyError, RuntimeError, ValidationError):
            return failure
        ticket = secrets.token_urlsafe(32)
        await flows.insert_one({"_id": _digest(ticket), "stage": "finish", "origin": origin,
                                "identity": identity, "challenge": flow["challenge"], "signup": flow["signup"],
                                "age_confirmed": flow["age_confirmed"], "referral": flow["referral"],
                                "whatsapp_number": flow.get("whatsapp_number"),
                                "whatsapp_marketing_opt_in": flow.get("whatsapp_marketing_opt_in", False),
                                "whatsapp_consent_version": flow.get("whatsapp_consent_version"),
                                "expires": datetime.now(timezone.utc) + timedelta(minutes=2)})
        return RedirectResponse(origin + "/login#wp_signin=" + ticket, status_code=303)

    @app.get("/api/auth/social/google/callback")
    async def google(request: Request):
        return await callback("google", request.query_params)

    @app.post("/api/auth/social/apple/callback")
    async def apple(request: Request):
        return await callback("apple", await request.form())

    @app.post("/api/auth/social/finish")
    async def finish(payload: Finish, request: Request):
        origin = request.headers.get("origin")
        if origin not in ORIGINS:
            raise HTTPException(403, "social_unavailable")
        await limit("social_finish", rate_key(request), limit=30, window_seconds=900)
        flow = await flows.find_one_and_delete({"_id": _digest(payload.ticket), "stage": "finish",
                                                "challenge": _digest(payload.verifier), "origin": origin,
                                                "expires": {"$gt": datetime.now(timezone.utc)}})
        if not flow or flow["identity"]["provider"] not in enabled:
            raise HTTPException(400, "social_expired")
        return await session(flow["identity"], flow, request)

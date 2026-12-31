"""Operational counters only. No raw gateway responses, credentials or customer data."""
import re
from collections import Counter
from datetime import timedelta

NETWORKS = {"SN": "free_sn", "CI": "mtn_ci", "NE": "airtel_ne"}
COUNTRIES = set(NETWORKS) | {"BJ", "TG"}


def classify(message):
    text = str(message or "").lower()
    status = re.search(r"fedapay http (\d{3})", text)
    code = status[1] if status else "unknown"
    for category, terms in (
        ("timeout", ("timeout", "timed out")),
        ("name", ("firstname", "lastname", "first name", "last name", "prenom", "prénom", "nom du client")),
        ("email", ("email", "e-mail", "courriel")),
        ("phone", ("phone", "téléphone", "numero", "numéro")),
        ("reference", ("reference", "référence", "already exists", "déjà utilisé")),
        ("network", ("payment method", "mode", "réseau", "network", "free_sn", "mtn_ci", "moyen de paiement")),
        ("amount", ("amount", "montant", "currency", "devise")),
        ("customer", ("customer", "client")),
        ("access", ("forbidden", "access", "autorisé", "unauthorized", "permission", "authentication")),
        ("callback", ("callback",)),
        ("token", ("lien de paiement", "token")),
        ("invalid_id", ("id de transaction",)),
        ("transport", ("inaccessible",)),
        ("invalid", ("invalid", "validation", "paramètre", "incorrect")),
    ):
        if any(term in text for term in terms):
            return code + "_" + category
    return code + "_other"


async def checkout_summary(db, now):
    query = {"created_at": {"$gte": (now - timedelta(hours=24)).isoformat()}, "payment_provider": "fedapay"}
    fields = {k: 1 for k in ("country", "requested_method", "payment_status", "provider_error",
              "fedapay_transaction_id", "fedapay_token_created_at", "activation_applied", "payer_name")}
    counts = Counter()
    async for row in db.subscription_requests.find(query, fields).limit(1000):
        country = row.get("country")
        if country not in COUNTRIES:
            country = "other"
        channel = "network" if row.get("requested_method") == NETWORKS.get(country, "-") else "hosted"
        if row.get("provider_error") or row.get("payment_status") == "provider_error":
            stage = "token" if row.get("fedapay_transaction_id") else "create"
            outcome = stage + "_" + classify(row.get("provider_error")) + ("_name" if row.get("payer_name") else "_no_input_name")
        elif row.get("activation_applied"):
            outcome = "activated"
        elif row.get("fedapay_token_created_at"):
            outcome = "link"
        else:
            outcome = "other"
        counts[f"{country}_{channel}_{outcome}"] += 1
    return dict(counts)


def browser_summary(signals):
    return {k: int((signals.get(group) or {}).get(k) or 0)
            for group, keys in (("counts", ("runtime_error", "render_error", "request_failure")),
                                ("routes", ("home", "catalogue", "match", "follow", "subscription", "combos", "montante", "other")))
            for k in keys if (signals.get(group) or {}).get(k)}

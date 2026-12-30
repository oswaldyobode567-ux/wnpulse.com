import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "@/components/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import api from "@/lib/api";
import { destinationAfterAuth, trackJourneyReturn, trackJourneySignup } from "@/lib/journey";

const KEY = "wp.social.pending";
const LABELS = { google: "Continuer avec Google", apple: "Continuer avec Apple" };
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
const failed = "Connexion interrompue. Réessaie ou utilise ton e-mail.";

export default function SocialSignIn({ signup = false, ageConfirmed = false, referral = "", disabled, validateContact, whatsappNumber, optIn, onNumberRequired }) {
  const { t } = useLanguage();
  const { saveSession } = useAuth();
  const [providers, setProviders] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [registerUrl, setRegisterUrl] = useState("");
  const handled = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/auth/social/providers", { signal: controller.signal, timeout: 5000 })
      .then(({ data }) => setProviders(Object.keys(LABELS).filter(p => data.providers?.includes(p))))
      .catch(() => {});
    const reset = event => { if (event.persisted) setBusy(false); };
    window.addEventListener("pageshow", reset);
    return () => { controller.abort(); window.removeEventListener("pageshow", reset); };
  }, []);

  useEffect(() => {
    const ticket = new URLSearchParams(window.location.hash.slice(1)).get("wp_signin");
    if (signup || handled.current || !ticket) return;
    handled.current = true;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    async function finish() {
      setBusy(true);
      let search = "";
      try {
        const pending = JSON.parse(sessionStorage.getItem(KEY) || "null");
        sessionStorage.removeItem(KEY);
        if (!pending || ticket === "failed") throw new Error();
        search = pending.search;
        const { data } = await api.post("/auth/social/finish", { ticket, verifier: pending.verifier }, { timeout: 20000 });
        const user = saveSession(data);
        if (data.created) trackJourneySignup(user.id);
        else trackJourneyReturn(user.id);
        window.location.replace(destinationAfterAuth(search));
      } catch (err) {
        const reason = err.response?.data?.detail;
        if (reason === "social_signup_required") {
          setRegisterUrl("/register" + search);
          setError("Crée d’abord un compte avec ce fournisseur.");
        } else if (reason === "Email deja utilise") {
          setError("Un compte existe déjà pour cette adresse. Connecte-toi avec ta méthode habituelle.");
        } else if (reason === "social_email_required") {
          setError("Une adresse e-mail vérifiée est nécessaire.");
        } else setError(failed);
        setBusy(false);
      }
    }
    finish();
  }, [signup, saveSession]);

  async function begin(provider) {
    if (busy || disabled) return;
    setError("");
    setRegisterUrl("");
    if (signup && !ageConfirmed) {
      document.getElementById("age-confirmed")?.focus();
      setError("Confirme que tu as au moins 18 ans.");
      return;
    }
    if (signup && validateContact && !validateContact()) return;
    setBusy(true);
    try {
      const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
      sessionStorage.setItem(KEY, JSON.stringify({ verifier, search: window.location.search }));
      const { data } = await api.post("/auth/social/" + provider + "/start", {
        ...(signup ? {whatsapp_number: whatsappNumber || null, whatsapp_marketing_opt_in: Boolean(whatsappNumber && optIn),
          whatsapp_consent_version: optIn ? "winpulse-whatsapp-2026-12-30" : null} : {}),
        signup, challenge, age_confirmed: ageConfirmed, referral: referral.trim() || null,
      }, { timeout: 10000 });
      window.location.assign(data.url);
    } catch (err) {
      setBusy(false);
      if (signup && err.response?.data?.detail === "Un numéro WhatsApp est obligatoire pour les inscriptions depuis l’Afrique.") {
        onNumberRequired?.();
        return;
      }
      setError(failed);
    }
  }

  if (!providers.length && !error && !busy) return null;
  return <div className="mt-4 space-y-3" aria-busy={busy}>
    {providers.length > 0 && <div className="flex items-center gap-3 text-xs text-slate-500">
      <span className="h-px flex-1 bg-slate-200" />{t("ou")}<span className="h-px flex-1 bg-slate-200" />
    </div>}
    {providers.map(provider => <button key={provider} type="button" disabled={busy || disabled}
      onClick={() => begin(provider)}
      className={"min-h-12 w-full rounded-xl border px-3 py-2 text-sm font-semibold disabled:opacity-60 " +
        (provider === "apple" ? "border-black bg-black text-white" : "border-slate-300 bg-white text-slate-900")}>
      {t(LABELS[provider])}
    </button>)}
    {busy && <p role="status" className="text-center text-sm">{t("Connexion en cours…")}</p>}
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
      {t(error)} {registerUrl && <Link className="font-bold underline" to={registerUrl}>{t("Créer mon compte gratuit")}</Link>}
    </p>}
  </div>;
}

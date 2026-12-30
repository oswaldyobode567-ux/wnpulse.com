import { feedback } from "@/lib/feedback";
import { proActivated } from "@/lib/feedbackEvents.mjs";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { trackJourneySignup, trackJourneyReturn } from "@/lib/journey";

const AuthContext = createContext(null);

function readCachedUser() {
  try {
    const raw = localStorage.getItem("pronostix_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readCachedUser);
  const [loading, setLoading] = useState(true);
  const previousAccount = useRef(null);
  useEffect(() => {
    if (loading) return;
    if (proActivated(previousAccount.current, user)) feedback("pro");
    previousAccount.current = user;
  }, [loading, user]);

  useEffect(() => {
    const token = localStorage.getItem("pronostix_token");
    if (!token) {
      setLoading(false);
      return;
    }
    api.get("/auth/me", { timeout: 12000 })
      .then((res) => {
        if (token !== localStorage.getItem("pronostix_token")) return;
        setUser(res.data);
        trackJourneyReturn(res.data.id);
        localStorage.setItem("pronostix_user", JSON.stringify(res.data));
      })
      .catch((error) => {
        // A temporary outage must not destroy a valid session.
        if (error?.response?.status === 401 && !localStorage.getItem("pronostix_token")) setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  function saveSession(data) {
    if (!data || typeof data.access_token !== "string" || !data.access_token || !data.user || typeof data.user !== "object") {
      throw new Error("La réponse du serveur ne contient pas une session valide.");
    }
    localStorage.setItem("pronostix_token", data.access_token);
    localStorage.setItem("pronostix_user", JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  }

  const login = async (email, password) => {
    const cleanEmail = email.trim().toLowerCase();
    const { data } = await api.post("/auth/login", { email: cleanEmail, password });
    const loggedIn = saveSession(data);
    trackJourneyReturn(loggedIn.id);
    return loggedIn;
  };

  const registerWithWhatsapp = async ({
    email,
    password,
    full_name,
    referral_code = null,
    whatsapp_number = null,
    whatsapp_marketing_opt_in = false,
    age_confirmed = false,
  }) => {
    const number = (whatsapp_number || "").trim().replace(/[\s().-]/g, "");
    if (typeof whatsapp_marketing_opt_in !== "boolean") {
      throw new Error("Le choix de contact WhatsApp doit être vrai ou faux.");
    }
    if (whatsapp_number?.trim() && !/^\+[1-9]\d{7,14}$/.test(number)) {
      throw new Error("Renseigne le numéro WhatsApp avec + et l’indicatif du pays.");
    }
    const payload = {
      email: email.trim().toLowerCase(),
      password,
      name: full_name.trim(),
      full_name: full_name.trim(),
      whatsapp_number: number || null,
      whatsapp_marketing_opt_in: Boolean(number) && whatsapp_marketing_opt_in,
      whatsapp_consent_version: whatsapp_marketing_opt_in ? "winpulse-whatsapp-2026-12-30" : null,
      age_confirmed,
    };
    if (referral_code) payload.referral_code = referral_code.trim();
    const { data } = await api.post("/auth/register", payload);
    const registered = saveSession(data);
    trackJourneySignup(registered.id);
    return registered;
  };

  const register = async (email, password, full_name, referral_code = null, whatsapp_number = null, whatsapp_marketing_opt_in = false, age_confirmed = false) =>
    registerWithWhatsapp({ email, password, full_name, referral_code, whatsapp_number, whatsapp_marketing_opt_in, age_confirmed });

  const logout = () => {
    localStorage.removeItem("pronostix_token");
    localStorage.removeItem("pronostix_user");
    setUser(null);
  };

  const refresh = async () => {
    const { data } = await api.get("/auth/me", { timeout: 12000 });
    setUser(data);
    localStorage.setItem("pronostix_user", JSON.stringify(data));
    return data;
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, registerWithWhatsapp, saveSession, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

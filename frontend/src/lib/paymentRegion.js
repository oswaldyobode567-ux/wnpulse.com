import { useEffect, useState } from "react";
import api from "@/lib/api";

import { AFRICAN_COUNTRIES } from "./africanCountries.mjs";
import { EUR_COUNTRIES, PAYMENT_COUNTRIES } from "./paymentCountries.mjs";
export { AFRICAN_COUNTRIES, EUR_COUNTRIES, PAYMENT_COUNTRIES };

const COUNTRY_KEY = "wnpulse_payment_country";
const CHANGE_EVENT = "wnpulse-payment-country";
let visitorRequest;
let detectedCountry = "";

function savedCountry() {
  try {
    const country = sessionStorage.getItem(COUNTRY_KEY);
    return PAYMENT_COUNTRIES.includes(country) ? country : "";
  } catch { return ""; }
}

export function visitorRegion() {
  if (!visitorRequest) {
    visitorRequest = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      try {
        const response = await fetch("/api/visitor-region", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) return {};
        const data = await response.json();
        detectedCountry = PAYMENT_COUNTRIES.includes(data.country) ? data.country : "";
        return data;
      } catch { return {}; }
      finally { clearTimeout(timer); }
    })();
  }
  return visitorRequest;
}

// Billing preferences and browser language must never determine signup requirements.
export function useSignupRegion() {
  const [region, setRegion] = useState({ checking: true, required: false });
  useEffect(() => {
    let active = true;
    visitorRegion().then(({country}) => {
      if (active) setRegion({ checking: false, required: AFRICAN_COUNTRIES.includes(country) });
    });
    return () => { active = false; };
  }, []);
  return region;
}

// Invitations depend only on the edge-detected country, never the editable billing country.
export function useRegionalTelegram() {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let active = true;
    visitorRegion().then(({country, telegramUrl}) => {
      if (active && AFRICAN_COUNTRIES.includes(country) && typeof telegramUrl === "string"
          && /^https:\/\/t\.me\/[a-zA-Z0-9_]+$/.test(telegramUrl)) {
        setUrl(telegramUrl);
      }
    });
    return () => { active = false; };
  }, []);
  return url;
}

export function usePaymentCountry() {
  const [country, updateCountry] = useState(() => savedCountry() || detectedCountry);
  const [detecting, setDetecting] = useState(() => !savedCountry() && !detectedCountry);
  useEffect(() => {
    let active = true;
    visitorRegion().then(data => {
      if (!active) return;
      setDetecting(false);
      if (!savedCountry() && PAYMENT_COUNTRIES.includes(data.country)) updateCountry(data.country);
    });
    const sync = event => updateCountry(event.detail || savedCountry() || detectedCountry);
    window.addEventListener(CHANGE_EVENT, sync);
    const storage = event => { if (event.key === COUNTRY_KEY) sync(); };
    window.addEventListener("storage", storage);
    return () => {
      active = false;
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", storage);
    };
  }, []);
  const setCountry = value => {
    if (!PAYMENT_COUNTRIES.includes(value)) return;
    updateCountry(value);
    try { sessionStorage.setItem(COUNTRY_KEY, value); } catch { /* In-memory selection stays usable. */ }
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: value }));
  };
  return [country, setCountry, detecting && !country];
}

export function useRegionalPaymentConfig(country) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!country) return undefined;
    const controller = new AbortController();
    setResult(null);
    api.get("/payments/config", { params: { country }, signal: controller.signal, timeout: 8000 })
      .then(({ data }) => {
        if (!controller.signal.aborted && data.country === country) setResult({ country, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ country, data: null });
      });
    return () => controller.abort();
  }, [country]);
  const current = country && result?.country === country ? result : null;
  return { config: current?.data || null, loading: Boolean(country && !current) };
}

export function regionalPrice(country, config) {
  if (config?.country === country && Number.isFinite(config.amount_minor)) {
    return {
      amount: config.amount_minor / (config.currency === "EUR" ? 100 : 1),
      currency: config.currency,
      duration: config.duration_days || 30,
      planId: config.plan_id || "pro",
    };
  }
  return EUR_COUNTRIES.includes(country)
    ? { amount: 25, currency: "EUR", duration: 30, planId: "pro" }
    : { amount: 10500, currency: "XOF", duration: 30, planId: "pro" };
}

export function countryOptions(locale) {
  let names;
  try { names = new Intl.DisplayNames([locale || "fr"], { type: "region" }); }
  catch { names = { of: code => code }; }
  return PAYMENT_COUNTRIES.map(code => ({ code, name: names.of(code) || code }))
    .sort((a, b) => a.name.localeCompare(b.name, locale || "fr"));
}

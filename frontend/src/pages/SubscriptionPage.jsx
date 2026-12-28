import { ReviewShowcase } from "@/components/reviews/Reviews";
import WinningExamples from "@/components/WinningExamples";
import { winsCopy } from "@/lib/verifiedWins.mjs";
import { DurationOffers, WeroInstructions, periodLabel, weroCopy, stripeCopy } from "@/components/WeroPayment";
import { SUPPORT_PHONE as WHATSAPP_NUMBER, weroProofLink } from "@/lib/wero.mjs";
import { useSearchParams } from "react-router-dom";
import { journeyToken, trackJourney } from "@/lib/journey";
import { fedapayAdvice } from "@/lib/fedapayMethods.mjs";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { countryOptions, regionalPrice, usePaymentCountry, useRegionalPaymentConfig } from "@/lib/paymentRegion";
import api from "@/lib/api";
import { Link } from "react-router-dom";
import AppLayout, { usePageLanguage, useExperienceCopy, useExperienceEvent } from "@/components/AppLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Crown, Zap, X, Copy, MessageCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
const MOMO_NUMBER = "+229 01 66 28 06 03";
const MOMO_RECIPIENT_NAME = "KOUKPAKI VIANEY";
const PAYMENT_HELP_COPY = {
  fr:["Besoin d’aide pour payer ?","Choisis ton problème. WhatsApp ouvrira un message prêt à envoyer au support.","Paiement refusé","Paiement effectué, accès non activé","Moyen de paiement indisponible","Autre difficulté","Bonjour WinPulse, j’ai besoin d’aide concernant mon paiement : ","Ne communique jamais ton code PIN, mot de passe ou code de sécurité."],
  en:["Need help with payment?","Choose your issue. WhatsApp will open a message ready to send to support.","Payment declined","Payment completed, access not activated","Payment method unavailable","Other issue","Hello WinPulse, I need help with my payment: ","Never share your PIN, password or security code."],
  es:["¿Necesitas ayuda con el pago?","Elige tu problema. WhatsApp abrirá un mensaje listo para enviar al soporte.","Pago rechazado","Pago realizado, acceso sin activar","Método de pago no disponible","Otro problema","Hola WinPulse, necesito ayuda con mi pago: ","Nunca compartas tu PIN, contraseña o código de seguridad."],
  pt:["Precisas de ajuda para pagar?","Escolhe o problema. O WhatsApp abrirá uma mensagem pronta para enviar ao suporte.","Pagamento recusado","Pagamento efetuado, acesso não ativado","Método de pagamento indisponível","Outro problema","Olá WinPulse, preciso de ajuda com o pagamento: ","Nunca partilhes o PIN, a palavra-passe ou o código de segurança."],
  de:["Brauchst du Hilfe bei der Zahlung?","Wähle dein Problem. WhatsApp öffnet eine Nachricht an den Support.","Zahlung abgelehnt","Bezahlt, Zugang nicht aktiviert","Zahlungsmethode nicht verfügbar","Anderes Problem","Hallo WinPulse, ich brauche Hilfe bei meiner Zahlung: ","Teile niemals PIN, Passwort oder Sicherheitscode."],
  ar:["هل تحتاج إلى مساعدة في الدفع؟","اختر المشكلة لفتح رسالة جاهزة لإرسالها إلى الدعم عبر واتساب.","تم رفض الدفع","تم الدفع ولم يتم تفعيل الوصول","طريقة الدفع غير متاحة","مشكلة أخرى","مرحباً WinPulse، أحتاج إلى مساعدة بخصوص الدفع: ","لا تشارك رمز PIN أو كلمة المرور أو رمز الأمان أبداً."]
};
function PaymentHelp({i18n}) {
  const w=PAYMENT_HELP_COPY[i18n.language]||PAYMENT_HELP_COPY.en;
  return <details className="rounded-xl border border-emerald-200 bg-emerald-50 p-3" data-testid="payment-whatsapp-help">
    <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-bold text-emerald-900"><MessageCircle className="h-5 w-5 shrink-0" />{w[0]}</summary>
    <p className="mb-3 text-sm leading-6 text-slate-700">{w[1]}</p>
    <div className="grid gap-2">{w.slice(2,6).map((issue,index)=><a key={index} data-testid={`payment-help-issue-${index}`} href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(w[6]+issue)}`} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100"><MessageCircle className="h-4 w-4 shrink-0" />{issue}</a>)}</div>
    <p className="mt-3 text-xs text-slate-600">{w[7]}</p>
  </details>;
}

function formatXof(i18n, value) {
  const amount = Number(value || 0);
  return Number.isFinite(amount) ? amount.toLocaleString(i18n.locale) : "0";
}

export default function SubscriptionPage() {
  const i18n = usePageLanguage();
  const w = useExperienceCopy();
  const [returnParams] = useSearchParams();
  const returning = returnParams.get("payment") === "return" && /^PE-[A-F0-9]{8}$/.test(returnParams.get("reference") || "");
  useExperienceEvent("pro_view");
  const {
    user, refresh
  } = useAuth();
  useEffect(() => { trackJourney("pro"); }, []);
  const [country, setCountry, detectingCountry] = usePaymentCountry();
  const { config: paymentConfig, loading: countryLoading } = useRegionalPaymentConfig(country);
  const [chosenMethod, setChosenMethod] = useState("");
  const [offerId, setOfferId] = useState("pro");
  const [pendingWero, setPendingWero] = useState(null);
  const offers = paymentConfig?.plans || [];
  const selectedOffer = offers.find(offer => offer.id === offerId) || offers[0];
  const regionPrice = selectedOffer
    ? { currency: "EUR", amount: selectedOffer.amount_minor / 100, duration: selectedOffer.duration_days, planId: selectedOffer.id }
    : regionalPrice(country, paymentConfig);
  const words = weroCopy(i18n.language);
  const usesEuroPricing = regionPrice.currency === "EUR";
  const [declared, setDeclared] = useState(false);
  const [manualPayment, setManualPayment] = useState(null);
  const countries = countryOptions(i18n.locale);
  const amountText = detectingCountry || countryLoading ? i18n.t("Chargement…") : usesEuroPricing
    ? i18n.formatNumber(regionPrice.amount, { style: "currency", currency: "EUR", maximumFractionDigits: 0 })
    : `${formatXof(i18n, regionPrice.amount)} FCFA`;
  useEffect(() => {
    setChosenMethod("");
    setOfferId("pro");
    setPendingWero(null);
    setPaymentStep(1);
    setReference("");
    setManualPayment(null);
    setDeclared(false);
    setPaymentError("");
  }, [country]);
  const weroAvailable = usesEuroPricing && paymentConfig?.provider === "manual_wero" && paymentConfig?.enabled === true;
  const methods = paymentConfig?.methods || {};
  const method = methods[chosenMethod] ? chosenMethod : Object.keys(methods)[0] || "default";
  const provider = methods[method] || paymentConfig?.provider;
  const stripeAvailable = provider === "stripe" && paymentConfig?.stripe_enabled === true;
  const usesFedaPay = provider === "fedapay";
  const needsPayer = (usesFedaPay && method === "default") || provider === "manual_momo";
  const [stripeLabel, stripeNotice] = stripeCopy(i18n.language);
  const checkoutAvailable = Boolean(country && paymentConfig?.enabled && (usesEuroPricing
    ? (weroAvailable || stripeAvailable) && selectedOffer
    : stripeAvailable || usesFedaPay || provider === "manual_momo"));
  const selectCountry = value => { if (!submitting) setCountry(value); };
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentStep, setPaymentStep] = useState(1);
  const [payerName, setPayerName] = useState("");
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const africanOptions = paymentConfig && !usesEuroPricing && <AfricanMethods
    i18n={i18n} country={country} methods={methods} method={method} provider={provider}
    disabled={submitting} onChange={setChosenMethod} />;
  useEffect(() => {
    if (!paymentOpen || typeof document === "undefined") return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [paymentOpen]);
  useEffect(() => {
    if (!weroAvailable || paymentOpen || !user?.id) return;
    const controller = new AbortController();
    api.get("/subscription/wero/pending", { params: { country }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setPendingWero(data || null); })
      .catch(() => {});
    return () => controller.abort();
  }, [country, user?.id, weroAvailable, paymentOpen]);
  const plan = selectedOffer || { id: regionPrice.planId, name: "WinPulse Pro", currency: regionPrice.currency, amount_minor: paymentConfig?.amount_minor };
  const duration = regionPrice.duration;
  const durationText = usesEuroPricing ? periodLabel(plan, i18n.language) : `${duration} ${i18n.t("jours")}`;
  const subscriptionTier = String(user?.subscription_tier || user?.subscription || "free").toLowerCase();
  const isCurrent = Boolean(user?.is_admin || (subscriptionTier !== "free" && duration !== 7));
  const amount = regionPrice.amount;
  const openPayment = () => {
    setManualPayment(null);
    setDeclared(false);
    setPayerName(user?.full_name || user?.name || "");
    setPhone("");
    setReference("");
    setPaymentError("");
    setPaymentStep(1);
    api.post("/experience/events",{event:"pro_checkout"}).catch(()=>{});
    setPaymentOpen(true);
  };
  const showWero = data => {
    if (!weroProofLink(data.payment_details?.alias, data.reference, data.plan)) throw new Error("Invalid Wero details");
    setOfferId(data.plan.id);
    setManualPayment(data.payment_details);
    setReference(data.reference);
    setDeclared(Boolean(data.declared));
    setPaymentError("");
    setPaymentOpen(true);
    setPaymentStep(2);
  };
  const closePayment = () => {
    if (submitting) return;
    setPaymentOpen(false);
  };
  const goNext = async () => {
    if (!checkoutAvailable || submitting) return;
    const cleanName = payerName.trim();
    const cleanPhone = phone.trim();
    if (needsPayer && !cleanName) {
      setPaymentError("Indique le nom utilisé pour le paiement.");
      return;
    }
    if (provider === "manual_momo" && !cleanPhone) {
      setPaymentError("Indique le numéro MTN Mobile Money utilisé.");
      return;
    }
    if (!plan?.id) {
      setPaymentError("Le plan d'abonnement n'est pas disponible.");
      return;
    }
    setSubmitting(true);
    setPaymentError("");
    try {
      const response = await api.post("/subscription/checkout", {
        tier: String(plan.id).toLowerCase(),
        country,
        payment_method: method, expected_provider: provider,
        ...(needsPayer && {phone: cleanPhone, payer_name: cleanName}),
        journey_token: journeyToken() || undefined
      });
      const generatedReference = response?.data?.reference;
      if (!generatedReference) {
        throw new Error("La référence de suivi n'a pas été générée.");
      }
      setReference(generatedReference);
      const paymentUrl = response?.data?.payment_url;
      if (paymentUrl) {
        let safePaymentUrl;
        try {
          safePaymentUrl = new URL(paymentUrl);
        } catch {
          throw new Error("Lien de paiement invalide.");
        }
        if (response.data.payment_provider !== provider) throw new Error("Payment provider changed");
        if (stripeAvailable && (response.data.plan?.currency !== plan.currency
            || safePaymentUrl.origin !== "https://checkout.stripe.com" || safePaymentUrl.username || safePaymentUrl.password
            || response.data.plan?.id !== plan.id || response.data.plan.amount_minor !== plan.amount_minor)) {
          throw new Error("Session Stripe invalide.");
        }
        if ((!stripeAvailable && !usesFedaPay) || safePaymentUrl.protocol !== "https:") {
          throw new Error("Le lien de paiement doit utiliser HTTPS.");
        }
        try {
          window.sessionStorage.setItem("winpulse_payment_reference", generatedReference);
        } catch {
          // sessionStorage peut être indisponible en navigation privée stricte.
        }
        window.location.assign(safePaymentUrl.toString());
        return;
      }
      if (weroAvailable && response?.data?.payment_provider === "manual_wero") {
        if (response.data.plan.id !== plan.id || response.data.plan.amount_minor !== plan.amount_minor) {
          throw new Error("Offer changed");
        }
        showWero(response.data);
        return;
      }
      if (provider !== "manual_momo" || response?.data?.payment_provider !== "manual_momo") throw new Error("missing checkout redirect");
      setPaymentStep(2);
    } catch {
      setPaymentError("Le paiement n’a pas pu être ouvert. Réessaie dans un instant.");
    } finally {
      setSubmitting(false);
    }
  };
  const declareWeroPayment = async () => {
    if (!reference || submitting || declared) return;
    setSubmitting(true);
    setPaymentError("");
    try {
      await api.post("/subscription/wero/declare", { reference });
      setDeclared(true);
    } catch { setPaymentError("Envoie la référence et la capture à l’assistance sur WhatsApp pour vérification."); }
    finally { setSubmitting(false); }
  };
  const [editingCountry, setEditingCountry] = useState(false);
  const paymentCountryField = id => {
    if (detectingCountry) return <p role="status">{i18n.t("Détection du pays de paiement…")}</p>;
    if (country && !editingCountry) return <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
      <span>{i18n.t("Pays de paiement")} · <strong>{countries.find(item => item.code === country)?.name || country}</strong></span>
      <button type="button" className="min-h-11 px-2 font-semibold underline" disabled={submitting}
        onClick={() => setEditingCountry(true)}>{i18n.t("Modifier")}</button>
    </div>;
    return <div>
    <label htmlFor={id} className="mb-2 block text-sm font-bold text-slate-800">{i18n.t("Pays de paiement")}</label>
    <select id={id} value={country} disabled={submitting} onChange={event => {
      if (!event.target.value) return;
      selectCountry(event.target.value);
      setEditingCountry(false);
    }} className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900">
      <option value="">{i18n.t("Choisis ton pays")}</option>
      {countries.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
    </select>
  </div>;
  };
  const euroPaymentNotice = <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700" data-testid="europe-payment-options">
    <h3 className="font-bold text-slate-900">{stripeAvailable ? "Visa · Mastercard" : i18n.t("Paiement en euros")}</h3>
    <p>{stripeAvailable ? stripeLabel : weroAvailable ? i18n.t("Wero · validation manuelle") : i18n.t("Carte bancaire · activation à venir")}</p>
    <p className="mt-2">{countryLoading ? i18n.t("Chargement…") : stripeAvailable ? stripeNotice : weroAvailable ? words.notice : i18n.t("Les paiements pour ce pays seront disponibles prochainement.")}</p>
  </div>;
  const copyReference = async () => {
    try {
      await navigator.clipboard.writeText(reference);
      toast.success(i18n.t("Référence copiée"));
    } catch {
      toast.info(i18n.t("R\xE9f\xE9rence : {{v0}}", {
        v0: reference
      }));
    }
  };
  const openWhatsApp = () => {
    const message = ["Bonjour WinPulse !", "", i18n.t("Je viens d'effectuer le paiement pour activer mon plan {{v0}}.", {
      v0: plan?.name || "WinPulse Pro"
    }), i18n.t("R\xE9f\xE9rence : {{v0}}", {
      v0: reference
    }), i18n.t("Montant : {{v0}} FCFA", {
      v0: formatXof(i18n, amount)
    }), i18n.t("Num\xE9ro MTN MoMo utilis\xE9 : {{v0}}", {
      v0: phone.trim()
    }), i18n.t("Nom : {{v0}}", {
      v0: payerName.trim()
    }), i18n.t("Email : {{v0}}", {
      v0: user?.email || ""
    }), "", "Merci de vérifier mon paiement et d'activer mon accès."].join("\n");
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  };
  return <AppLayout>
      <div className="wp-subscription mx-auto min-w-0 max-w-6xl space-y-6 px-4 py-7 pb-36 sm:px-6 lg:pb-10" data-testid="subscription-page-scroll">
        <header className="wp-editorial-hero rounded-3xl px-6 py-9 sm:px-12 sm:py-14">
          <p className="wp-editorial-eyebrow">WinPulse Pro</p>
          <h1 className="mt-3 max-w-3xl font-heading text-4xl font-bold leading-tight tracking-tight sm:text-6xl">{w.proTitle}</h1>
          <p className="wp-editorial-muted mt-4 max-w-xl text-base leading-7">{w.proIntro}</p>
          <a className="wp-editorial-link mt-4 inline-flex min-h-11 items-center text-sm font-bold" href="#pro-example">{(winsCopy[i18n.language] || winsCopy.en)[3]} ↓</a>
        </header>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">{paymentCountryField("subscription-country")}
          {!detectingCountry && !countryLoading && africanOptions}
        </section>
        {weroAvailable && pendingWero && !isCurrent && weroProofLink(pendingWero.payment_details?.alias, pendingWero.reference, pendingWero.plan) &&
          <button type="button" onClick={() => showWero(pendingWero)} data-testid="wero-resume"
            className="w-full rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-start text-sm font-bold text-emerald-900">
            {pendingWero.declared ? words.proof : words.resume} · {periodLabel(pendingWero.plan, i18n.language)} · {pendingWero.reference} →
          </button>}
        {usesEuroPricing && selectedOffer && !detectingCountry && <DurationOffers i18n={i18n} plans={offers}
          selected={selectedOffer} onSelect={setOfferId} disabled={!checkoutAvailable}
          stripe={stripeAvailable} onPay={checkoutAvailable && !isCurrent && !returning ? openPayment : null} />}
        <PaymentReturnStatus refreshUser={refresh} />
        <WinningExamples />
        <ReviewShowcase />
        <PaymentHelp i18n={i18n} />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)]">
          <section className="min-w-0 rounded-3xl border border-slate-200 bg-white p-4 sm:p-6" data-testid="pro-comparison"><h2 className="text-xl font-extrabold text-slate-900">{w.compare}</h2><div className="mt-5 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b pb-3 text-xs font-bold text-slate-500"><span>{w.feature}</span><span>Free</span><span className="text-orange-700">Pro</span></div>{[[w.selections,w.freeSelections,w.paidSelections],[w.availableData,w.preview,w.included],[w.savedSearches,'3','8'],[w.follow,w.included,w.included],[w.history,w.included,w.included],[w.combos,w.preview,w.included]].map(([label,free,pro],index)=><div key={index} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-2 border-b border-slate-100 py-4 text-xs leading-5 sm:text-sm"><span className="break-words font-semibold text-slate-800">{label}</span><span className="break-words text-slate-500">{free}</span><span className="break-words font-bold text-orange-700">{pro}</span></div>)}<p className="mt-4 text-xs leading-6 text-slate-500">{w.coverage}</p></section>
          <section className="wp-editorial-plan rounded-3xl border bg-white p-6 sm:p-8" id="current-pro-offer" data-testid={`plan-${plan.id}`}><span className="inline-flex rounded-full bg-orange-50 px-3 py-1 text-xs font-extrabold text-orange-700">WinPulse Pro</span><div className="mt-5 flex flex-wrap items-baseline gap-2"><strong className="font-heading text-4xl font-black tracking-tight text-slate-900">{amountText}</strong><span className="text-sm text-slate-500">/ {durationText}</span></div><p className="mt-4 text-sm leading-6 text-slate-500">{usesEuroPricing ? (stripeAvailable ? stripeLabel : weroAvailable ? i18n.t("Wero · validation manuelle") : "") : duration === 7 ? i18n.t("Accès Pro pendant 7 jours après confirmation du paiement. Sans renouvellement automatique.") : w.period}</p><ul className="mt-6 space-y-3">{[w.paidSelections,w.availableData,w.combos,w.builder,w.follow,w.savedSearches+' · 8'].map((label,index)=><li key={index} className="flex gap-2 text-sm leading-6 text-slate-700"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-orange-600"/><span>{label}</span></li>)}</ul>{!returning && <Button disabled={isCurrent} onClick={openPayment} data-testid="choose-pro-primary-btn" className="mt-7 h-auto min-h-12 w-full whitespace-normal bg-orange-600 px-5 py-3 text-base font-bold text-white hover:bg-orange-700">{isCurrent ? i18n.t('Plan actuel') : subscriptionTier !== 'free' ? i18n.t('Prolonger de 7 jours') : w.upgrade}</Button>}{usesEuroPricing ? <div className="mt-4">{euroPaymentNotice}</div> : <p className="mt-4 text-xs leading-6 text-slate-500">{method === "card" ? "Visa · Mastercard" : method === "mtn_ci" ? "MTN Mobile Money" : w.payment}</p>}</section>
        </div>
        <p className="rounded-2xl bg-slate-100 p-4 text-xs leading-6 text-slate-600">{w.note}</p>
      </div>

      {i18n.tx(subscriptionTier === "free" && !isCurrent && !paymentOpen && !returning && <div className="lg:hidden fixed inset-x-0 z-[90] px-3 pointer-events-none" style={{
      bottom: "calc(4rem + env(safe-area-inset-bottom))"
    }} data-testid="subscription-mobile-sticky-cta">
          <div className="pointer-events-auto mx-auto flex w-full max-w-2xl items-center gap-3 rounded-2xl border border-orange-200 bg-white/95 p-3 shadow-[0_-8px_28px_rgba(15,23,42,0.16)] backdrop-blur-xl">
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-bold text-slate-500">{i18n.t("WinPulse Pro")}</div>
              <div className="font-heading whitespace-nowrap text-sm font-bold text-slate-900 sm:text-base">
                {amountText} / {durationText}</div>
            </div>

            <button type="button" onClick={openPayment} className="wp-editorial-button shrink-0 px-3 py-3 text-sm font-extrabold active:scale-[0.99]" data-testid="subscription-mobile-sticky-unlock">{i18n.t("D\xE9bloquer Pro")}</button>
          </div>
        </div>)}

      {paymentOpen && createPortal(i18n.tx(<div className="fixed inset-0 z-[99999] flex h-[100dvh] max-h-[100dvh] items-end sm:items-center justify-center bg-slate-950/70 p-0 sm:p-4 lg:p-6 overflow-hidden" data-testid="subscription-payment-overlay" role="dialog" aria-modal="true" aria-label={i18n.t("Paiement WinPulse")}>
          <button type="button" className="absolute inset-0" aria-label={i18n.t("Fermer")} onClick={closePayment} />

          <div className="relative z-10 flex h-[100dvh] min-h-0 max-h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92dvh] sm:max-w-lg sm:rounded-2xl" data-testid="subscription-payment-modal">
            <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-200 px-4 sm:px-5 py-2.5 sm:py-4">
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-[0.18em] text-orange-600">{i18n.t("Paiement WinPulse")}</div>
                <h2 className="mt-1 truncate text-lg sm:text-xl font-extrabold text-slate-900">
                  {i18n.tx(paymentStep === 1 ? "Informations de paiement" : "Détails du paiement")}
                </h2>
                <div className="mt-0.5 text-[11px] text-slate-500">WinPulse Pro · {amountText} / {durationText}</div>
              </div>

              <button type="button" onClick={closePayment} disabled={submitting} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 disabled:opacity-50" aria-label={i18n.t("Fermer")}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div key={paymentStep} className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y px-4 sm:px-5 py-3 sm:py-5 pb-8 [-webkit-overflow-scrolling:touch]">
              {paymentStep === 1 && paymentCountryField("subscription-modal-country")}
              {paymentStep === 1 && usesEuroPricing && selectedOffer && <select aria-label={words.title} disabled={submitting}
                value={selectedOffer.id} onChange={event => setOfferId(event.target.value)}
                className="my-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold">
                {offers.map(offer => <option key={offer.id} value={offer.id}>
                  {periodLabel(offer, i18n.language)} · {i18n.formatNumber(offer.amount_minor / 100, {style: "currency", currency: "EUR"})}
                </option>)}
              </select>}
              {paymentStep === 1 && !detectingCountry && !countryLoading && africanOptions}
              {!usesEuroPricing && <div className="my-3"><PaymentHelp i18n={i18n} /></div>}
              {usesEuroPricing && paymentStep === 1 && <div className="my-4">{euroPaymentNotice}</div>}
              {country && !usesEuroPricing && !paymentConfig && <p role="status" className="my-3 text-sm text-slate-600">
                {i18n.t(countryLoading ? "Chargement…" : "Paiement momentanément indisponible. Réessaie dans un instant.")}
              </p>}
              {i18n.tx(paymentStep === 1 ? <div className="space-y-4">
                  <div className="rounded-xl bg-orange-50 border border-orange-200 p-4">
                    <div className="text-xs text-slate-500">{i18n.t("Montant de l'abonnement")}</div>
                    <div className="text-2xl font-black text-orange-600">
                      {amountText}</div>
                    <div className="mt-1 text-[11px] text-slate-500">{durationText} · WinPulse Pro</div>
                  </div>

                  {i18n.tx(usesFedaPay && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-5 text-emerald-800">
                      {i18n.rich("{{v0}} Apr\xE8s validation, tu seras redirig\xE9 vers la page de paiement.", {
                v0: <strong>{i18n.t("Paiement s\xE9curis\xE9 par FedaPay.")}</strong>
              })}</div>)}

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">{i18n.t("Email du compte")}</label>
                    <input type="email" value={user?.email || ""} readOnly className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm" dir="ltr" />
                  </div>

                  {needsPayer && <>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">{i18n.t("Nom utilis\xE9 pour le paiement")}</label>
                    <input type="text" value={payerName} onChange={event => setPayerName(event.target.value)} placeholder={i18n.t("Nom et prénom")} autoComplete="name" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100" />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {i18n.tx(usesFedaPay ? "Téléphone (facultatif)" : "Numéro MTN Mobile Money")}
                    </label>
                    <input type="tel" value={phone} onChange={event => setPhone(event.target.value)} placeholder={i18n.tx(usesFedaPay ? (country === "TG" ? "+228" : "+229") : "Ex. 01 97 00 00 00")} autoComplete="tel" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100" dir="ltr" />
                  </div>

                  </>}
                  {i18n.tx(paymentError && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                      {i18n.tx(paymentError)}
                    </div>)}
                </div> : usesEuroPricing && manualPayment ?
                  <WeroInstructions i18n={i18n} details={manualPayment} amount={amountText} reference={reference}
                    declared={declared} copyReference={copyReference} error={paymentError} /> : <div className="space-y-5">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                    <div className="text-xs font-bold text-emerald-700">{i18n.t("R\xE9f\xE9rence de suivi")}</div>
                    <div className="mt-1 flex items-center justify-between gap-3">
                      <div className="min-w-0 break-all font-mono text-lg sm:text-xl font-black text-slate-900">{i18n.tx(reference)}</div>
                      <button type="button" onClick={copyReference} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-emerald-200 bg-white text-emerald-700" aria-label={i18n.t("Copier la référence")}>
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4">
                    <h3 className="font-bold text-slate-900">{i18n.t("Proc\xE9dure MTN Mobile Money")}</h3>
                    <ol className="mt-3 space-y-3 text-sm text-slate-700">
                      <li>{i18n.rich("1. Compose {{v0}} ou ouvre l'application MTN MoMo.", {
                    v0: <strong>*165#</strong>
                  })}</li>
                      <li>{i18n.rich("2. Envoie {{v0}} au {{v1}}.", {
                    v0: <strong>{i18n.rich("{{v0}} FCFA", {
                        v0: i18n.tx(formatXof(i18n, amount))
                      })}</strong>,
                    v1: <strong>{i18n.tx(MOMO_NUMBER)}</strong>
                  })}</li>
                      <li>{i18n.rich("3. V\xE9rifie le destinataire : {{v0}}.", {
                    v0: <strong>{i18n.tx(MOMO_RECIPIENT_NAME)}</strong>
                  })}</li>
                      <li>{i18n.t("4. Garde le SMS de confirmation puis contacte WinPulse sur WhatsApp.")}</li>
                    </ol>
                  </div>
                </div>)}
            </div>

            <div data-testid="subscription-payment-footer" className="sticky bottom-0 shrink-0 z-30 border-t border-slate-200 bg-white px-4 sm:px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 shadow-[0_-12px_28px_rgba(15,23,42,0.16)]">
              {i18n.tx(paymentStep === 1 ? <button type="button" onClick={goNext} disabled={submitting || !checkoutAvailable} data-testid="subscription-inline-next" className="wp-payment-submit flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-base font-extrabold transition disabled:cursor-wait">
                  {i18n.tx(submitting ? <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {i18n.tx(usesFedaPay ? "Ouverture du paiement…" : "Préparation du paiement…")}
                    </> : stripeAvailable ? `${stripeLabel} · ${amountText}` : usesEuroPricing ? i18n.t("Payer {{amount}}", { amount: amountText }) : usesFedaPay ? i18n.t("Payer {{v0}} FCFA", {
              v0: formatXof(i18n, amount)
            }) : i18n.t("Continuer \u2014 {{v0}} FCFA", {
              v0: formatXof(i18n, amount)
            }))}
                </button> : usesEuroPricing ?
                  <a href={weroProofLink(manualPayment?.alias, reference, plan)} target="_blank" rel="noopener noreferrer"
                    onClick={declareWeroPayment}
                    className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-center font-bold text-white" data-testid="wero-whatsapp">
                    <MessageCircle className="h-5 w-5 shrink-0"/>{words.send}
                  </a> : <button type="button" onClick={openWhatsApp} className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm sm:text-base font-extrabold text-white">
                  <MessageCircle className="h-4 w-4" />{i18n.t("Envoyer la confirmation sur WhatsApp")}</button>)}
            </div>
          </div>
        </div>), document.body)}
    </AppLayout>;
}

function PaymentReturnStatus({ refreshUser }) {
  const i18n = usePageLanguage();
  const [params] = useSearchParams();
  const reference = params.get("payment") === "return" ? params.get("reference") : null;
  const valid = /^PE-[A-F0-9]{8}$/.test(reference || "");
  const [state, setState] = useState("checking");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!valid) return undefined;
    const controller = new AbortController();
    let attempts = 0;
    let timer;
    setState("checking");
    const check = async () => {
      attempts++;
      try {
        const { data } = await api.get(`/subscription/payment-status/${encodeURIComponent(reference)}`, {
          signal: controller.signal, timeout: 10000,
        });
        if (controller.signal.aborted) return;
        if (data?.activated === true) {
          setState("confirmed");
          try { sessionStorage.removeItem("winpulse_payment_reference"); } catch {}
          Promise.resolve(refreshUser?.()).catch(() => {});
          return;
        }
        const status = String(data?.payment_status || "").toLowerCase();
        if (["declined", "canceled", "cancelled", "expired", "failed", "refunded"].includes(status)) {
          setState("declined");
          return;
        }
        setState("pending");
        if (attempts < 4) timer = window.setTimeout(check, 6000);
      } catch {
        if (!controller.signal.aborted) setState("error");
      }
    };
    check();
    return () => { controller.abort(); window.clearTimeout(timer); };
    // refreshUser is only used after server confirmation.
  }, [valid, reference, retry]);
  if (!valid) return null;
  const messages = {
    checking: "Vérification de ton paiement…",
    pending: "Paiement en attente de confirmation. Tu peux revenir vérifier avec la même référence.",
    confirmed: "Paiement confirmé. Ton accès Pro a été activé.",
    declined: "Ce paiement n’a pas été confirmé par le prestataire.",
    error: "Impossible de vérifier le paiement pour le moment.",
  };
  return <section role="status" aria-live="polite" data-testid="payment-return-status" className="rounded-2xl border border-slate-200 bg-white p-5">
    <p className="font-bold text-slate-900">{i18n.t(messages[state])}</p>
    <p className="mt-1 text-sm text-slate-600">{i18n.t("Référence")} : <bdi>{reference}</bdi></p>
    {state === "confirmed" ? <Link to="/app/aujourdhui" className="mt-2 inline-flex min-h-11 items-center font-bold text-orange-700">{i18n.t("Voir les sélections")} →</Link>
      : <Button type="button" variant="outline" className="mt-2" disabled={state === "checking"} onClick={() => setRetry(v => v + 1)}>{i18n.t("Vérifier à nouveau")}</Button>}
    {state === "declined" && <Link replace to="/app/abonnement" className="ms-3 inline-flex min-h-11 items-center font-bold text-orange-700">{i18n.t("Retour à l’offre")} →</Link>}
  </section>;
}

const HOSTED_CHOICE = {
  fr: "Sur la page FedaPay, choisis",
  en: "On the FedaPay page, select",
  es: "En la página de FedaPay, elige",
  pt: "Na página da FedaPay, seleciona",
  de: "Wähle auf der FedaPay-Seite",
  ar: "في صفحة FedaPay اختر",
};
const METHOD_LABELS = { mtn_ci: "MTN Mobile Money", card: "Visa / Mastercard" };
const DIRECT_CARD_COPY = {
  fr: "Saisis directement ta carte sur Stripe, sans compte Link. Si Link est proposé, tu peux aussi utiliser une carte enregistrée.",
  en: "Enter your card directly on Stripe without a Link account. If available, Link lets you use a saved card.",
  es: "Introduce tu tarjeta directamente en Stripe sin una cuenta de Link. Si aparece Link, también puedes usar una tarjeta guardada.",
  pt: "Introduz os dados do cartão diretamente na Stripe sem conta Link. Se o Link estiver disponível, também podes usar um cartão guardado.",
  de: "Gib deine Kartendaten direkt bei Stripe ein. Du brauchst kein Link-Konto. Falls Link verfügbar ist, kannst du auch eine gespeicherte Karte nutzen.",
  ar: "أدخل بيانات بطاقتك مباشرة على Stripe دون الحاجة إلى حساب Link. إذا ظهر خيار Link، يمكنك أيضًا استخدام بطاقة محفوظة.",
};

function AfricanMethods({i18n, country, methods, method, provider, disabled, onChange}) {
  const language = i18n.language || i18n.locale;
  if (!provider) return <p role="status">{i18n.t("Paiement momentanément indisponible. Réessaie dans un instant.")}</p>;
  if (method === "default") return provider === "fedapay" ? <NetworkAdvice country={country} language={language} /> : null;
  const options = Object.keys(methods);
  return <div className="mt-3 space-y-3" data-testid="africa-methods">
    {options.length > 1 ? <div className="grid gap-2 sm:grid-cols-2">
      {options.map(key => <button key={key} type="button" disabled={disabled}
        data-testid={`payment-method-${key}`} aria-pressed={key === method} onClick={() => onChange(key)}
        className={`flex min-h-12 items-center gap-2 rounded-xl border-2 px-3 text-sm font-bold text-slate-900 ${method === key ? "border-orange-600 bg-orange-50" : "border-slate-200 bg-white"}`}>
        {key === method && <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-orange-700"/>}
        <span className="text-start">
          {key === "mtn_ci" ? "MTN Mobile Money" : methods[key] === "stripe" ? "Stripe" : "Visa / Mastercard"}
          <span className="block text-xs font-medium text-slate-600">
            {methods[key] === "stripe" ? METHOD_LABELS.card : "FedaPay"}
          </span>
        </span>
      </button>)}
    </div> : <strong className="text-sm text-slate-900">{METHOD_LABELS[method]}</strong>}
    <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm leading-5 text-emerald-950">
      {provider === "stripe" ? <>
        <strong className="mb-1 block">{DIRECT_CARD_COPY[language] || DIRECT_CARD_COPY.en}</strong>
        {stripeCopy(language)[1]}
      </> :
        <>{HOSTED_CHOICE[language] || HOSTED_CHOICE.en} <strong>{METHOD_LABELS[method]}</strong>. {fedapayAdvice(country, language)?.debit}</>}
    </p>
  </div>;
}

function NetworkAdvice({country,language}) {
  const advice = fedapayAdvice(country, language);
  if (!advice) return null;
  return <div role="status" data-testid="fedapay-network-advice" className="my-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm leading-5 text-emerald-950">
    {advice.networks && <p>{advice.label} <strong>{advice.networks}</strong></p>}
    <p>{advice.card}</p>
    {advice.warning && <p className="mt-2 font-semibold text-amber-900">{advice.warning}</p>}
    <p className="mt-2 text-xs">{advice.debit}</p>
  </div>;
}

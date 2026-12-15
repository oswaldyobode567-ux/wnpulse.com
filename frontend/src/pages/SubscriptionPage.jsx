import { useSearchParams } from "react-router-dom";
import { journeyToken, trackJourney } from "@/lib/journey";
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
const WHATSAPP_NUMBER = "33767971752";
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

const EUROPE_DURATION_COPY = {
  fr:["Choisir la durée de ton accès Pro","30 jours","6 mois","12 mois","Offre actuelle","Bientôt disponible","soit par mois","Même accès Pro. Les offres de 6 et 12 mois ouvriront après activation du paiement par carte.","Voir l’offre actuelle"],
  en:["Choose the duration of your Pro access","30 days","6 months","12 months","Current offer","Coming soon","per month","Same Pro access. The 6- and 12-month offers will open after card payments are enabled.","View current offer"],
  es:["Elige la duración del acceso Pro","30 días","6 meses","12 meses","Oferta actual","Próximamente","al mes","El mismo acceso Pro. Las ofertas de 6 y 12 meses estarán disponibles al activar el pago con tarjeta.","Ver oferta actual"],
  pt:["Escolhe a duração do acesso Pro","30 dias","6 meses","12 meses","Oferta atual","Em breve","por mês","O mesmo acesso Pro. As ofertas de 6 e 12 meses estarão disponíveis após ativação dos pagamentos por cartão.","Ver oferta atual"],
  de:["Wähle die Dauer deines Pro-Zugangs","30 Tage","6 Monate","12 Monate","Aktuelles Angebot","Demnächst","pro Monat","Der gleiche Pro-Zugang. Die Angebote für 6 und 12 Monate werden nach Aktivierung der Kartenzahlung verfügbar.","Aktuelles Angebot ansehen"],
  ar:["اختر مدة الوصول إلى Pro","30 يوماً","6 أشهر","12 شهراً","العرض الحالي","قريباً","شهرياً","نفس الوصول إلى Pro. ستتاح عروض 6 و12 شهراً عند تفعيل الدفع بالبطاقة.","عرض العرض الحالي"],
};
function EuropeanDurationOffers({i18n,monthlyAmount}) {
  const w=EUROPE_DURATION_COPY[i18n.language]||EUROPE_DURATION_COPY.en;
  const money=value=>i18n.formatNumber(value,{style:"currency",currency:"EUR",maximumFractionDigits:2});
  const offers=[{months:1,amount:monthlyAmount,label:w[1],available:true},{months:6,amount:89,label:w[2],available:false},{months:12,amount:149,label:w[3],available:false}];
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" data-testid="europe-duration-offers" aria-label={w[0]}>
    <h2 className="text-xl font-extrabold text-slate-900">{w[0]}</h2>
    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      {offers.map(offer=><article key={offer.months} data-testid={`europe-plan-${offer.months}`} className={`min-w-0 rounded-xl border p-4 ${offer.months===12?"border-orange-300 bg-orange-50":"border-slate-200 bg-white"}`}>
        <p className="text-sm font-bold text-slate-700">{offer.label}</p><p className="mt-2 font-heading text-3xl font-black text-slate-900">{money(offer.amount)}</p>
        <p className="mt-1 text-xs text-slate-600">{money(offer.amount/offer.months)} · {w[6]}</p>
        {offer.available?<a href="#current-pro-offer" className="mt-4 inline-flex min-h-11 items-center text-sm font-bold text-orange-700 underline">{w[8]}</a>:<span className="mt-4 inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{w[5]}</span>}
      </article>)}
    </div>
    <p className="mt-4 text-sm leading-6 text-slate-600">{w[7]}</p>
  </section>;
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
  const regionPrice = regionalPrice(country, paymentConfig);
  const isEurope = regionPrice.currency === "EUR";
  const [declared, setDeclared] = useState(false);
  const [manualPayment, setManualPayment] = useState(null);
  const countries = countryOptions(i18n.locale);
  const amountText = detectingCountry || countryLoading ? i18n.t("Chargement…") : isEurope
    ? i18n.formatNumber(regionPrice.amount, { style: "currency", currency: "EUR", maximumFractionDigits: 0 })
    : `${formatXof(i18n, regionPrice.amount)} FCFA`;
  useEffect(() => {
    setPaymentStep(1);
    setReference("");
    setManualPayment(null);
    setDeclared(false);
    setPaymentError("");
  }, [country]);
  const weroAvailable = isEurope && paymentConfig?.provider === "manual_wero" && paymentConfig?.enabled === true;
  const checkoutAvailable = Boolean(country && paymentConfig?.enabled);
  const selectCountry = value => { if (!submitting) setCountry(value); };
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentStep, setPaymentStep] = useState(1);
  const [payerName, setPayerName] = useState("");
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    if (!paymentOpen || typeof document === "undefined") return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [paymentOpen]);
  const plan = { id: regionPrice.planId, name: "WinPulse Pro" };
  const duration = regionPrice.duration;
  const subscriptionTier = String(user?.subscription_tier || user?.subscription || "free").toLowerCase();
  const isCurrent = Boolean(user?.is_admin || (subscriptionTier !== "free" && duration !== 7));
  const amount = regionPrice.amount;
  const openPayment = () => {
    setPayerName(user?.full_name || user?.name || "");
    setPhone("");
    setReference("");
    setPaymentError("");
    setPaymentStep(1);
    api.post("/experience/events",{event:"pro_checkout"}).catch(()=>{});
    setPaymentOpen(true);
  };
  const closePayment = () => {
    if (submitting) return;
    setPaymentOpen(false);
  };
  const goNext = async () => {
    if (!checkoutAvailable || submitting) return;
    const cleanName = payerName.trim();
    const cleanPhone = phone.trim();
    if (!cleanName) {
      setPaymentError("Indique le nom utilisé pour le paiement.");
      return;
    }
    if (!isEurope && !cleanPhone && !paymentConfig?.fedapay_enabled) {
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
        phone: cleanPhone,
        payer_name: cleanName,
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
          throw new Error("Lien de paiement FedaPay invalide.");
        }
        if (safePaymentUrl.protocol !== "https:") {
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
      if (response?.data?.payment_provider === "manual_wero") {
        setManualPayment(response.data.payment_details);
        setPaymentStep(2);
        return;
      }
      if (response?.data?.payment_provider !== "manual_momo") throw new Error("missing checkout redirect");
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
    } catch { setPaymentError("La déclaration n’a pas pu être enregistrée. Réessaie."); }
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
  const europePaymentNotice = <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700" data-testid="europe-payment-options">
    <h3 className="font-bold text-slate-900">{i18n.t("Paiement en euros")}</h3>
    <p>{country === "FR" ? i18n.t("Wero · validation manuelle") : i18n.t("Carte bancaire · activation à venir")}</p>
    <p className="mt-2">{countryLoading ? i18n.t("Chargement…") : weroAvailable ? i18n.t("Après réception de ton paiement, l’administrateur active ton accès pour 30 jours.") : i18n.t("Les paiements pour ce pays seront disponibles prochainement.")}</p>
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
          <a className="wp-editorial-link mt-4 inline-flex min-h-11 items-center text-sm font-bold" href="#pro-example">{i18n.t("Voir un exemple")} ↓</a>
        </header>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">{paymentCountryField("subscription-country")}</section>
        {isEurope && !detectingCountry && <EuropeanDurationOffers i18n={i18n} monthlyAmount={regionPrice.amount} />}
        <PaymentReturnStatus refreshUser={refresh} />
        <PaymentHelp i18n={i18n} />
        <ProDiscoveryExample />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)]">
          <section className="min-w-0 rounded-3xl border border-slate-200 bg-white p-4 sm:p-6" data-testid="pro-comparison"><h2 className="text-xl font-extrabold text-slate-900">{w.compare}</h2><div className="mt-5 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b pb-3 text-xs font-bold text-slate-500"><span>{w.feature}</span><span>Free</span><span className="text-orange-700">Pro</span></div>{[[w.selections,w.freeSelections,w.paidSelections],[w.availableData,w.preview,w.included],[w.savedSearches,'3','8'],[w.follow,w.included,w.included],[w.history,w.included,w.included],[w.combos,w.preview,w.included]].map(([label,free,pro],index)=><div key={index} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-2 border-b border-slate-100 py-4 text-xs leading-5 sm:text-sm"><span className="break-words font-semibold text-slate-800">{label}</span><span className="break-words text-slate-500">{free}</span><span className="break-words font-bold text-orange-700">{pro}</span></div>)}<p className="mt-4 text-xs leading-6 text-slate-500">{w.coverage}</p></section>
          <section className="wp-editorial-plan rounded-3xl border bg-white p-6 sm:p-8" id="current-pro-offer" data-testid={`plan-${plan.id}`}><span className="inline-flex rounded-full bg-orange-50 px-3 py-1 text-xs font-extrabold text-orange-700">WinPulse Pro</span><div className="mt-5 flex flex-wrap items-baseline gap-2"><strong className="font-heading text-4xl font-black tracking-tight text-slate-900">{amountText}</strong><span className="text-sm text-slate-500">/ {duration} {i18n.language==='fr'?'jours':i18n.language==='en'?'days':i18n.language==='es'?'días':i18n.language==='pt'?'dias':i18n.language==='de'?'Tage':'يوماً'}</span></div><p className="mt-4 text-sm leading-6 text-slate-500">{duration === 7 ? i18n.t("Accès Pro pendant 7 jours après confirmation du paiement. Sans renouvellement automatique.") : w.period}</p><ul className="mt-6 space-y-3">{[w.paidSelections,w.availableData,w.combos,w.builder,w.follow,w.savedSearches+' · 8'].map((label,index)=><li key={index} className="flex gap-2 text-sm leading-6 text-slate-700"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-orange-600"/><span>{label}</span></li>)}</ul>{!returning && <Button disabled={isCurrent} onClick={openPayment} data-testid="choose-pro-primary-btn" className="mt-7 h-auto min-h-12 w-full whitespace-normal bg-orange-600 px-5 py-3 text-base font-bold text-white hover:bg-orange-700">{isCurrent ? i18n.t('Plan actuel') : subscriptionTier !== 'free' ? i18n.t('Prolonger de 7 jours') : w.upgrade}</Button>}{isEurope ? <div className="mt-4">{europePaymentNotice}</div> : <p className="mt-4 text-xs leading-6 text-slate-500">{w.payment}</p>}</section>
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
                {amountText} / {duration} {i18n.t("jours")}</div>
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
                <div className="mt-0.5 text-[11px] text-slate-500">WinPulse Pro · {amountText} / {duration} {i18n.t("jours")}</div>
              </div>

              <button type="button" onClick={closePayment} disabled={submitting} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 disabled:opacity-50" aria-label={i18n.t("Fermer")}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y px-4 sm:px-5 py-3 sm:py-5 pb-8 [-webkit-overflow-scrolling:touch]">
              {paymentCountryField("subscription-modal-country")}
              {!detectingCountry && !countryLoading && paymentConfig?.fedapay_enabled && <NetworkAdvice country={country} language={i18n.language || i18n.locale}/>}
              <div className="my-3"><PaymentHelp i18n={i18n} /></div>
              {isEurope && <div className="my-4">{europePaymentNotice}</div>}
              {country && !isEurope && !paymentConfig && <p role="status" className="my-3 text-sm text-slate-600">
                {i18n.t(countryLoading ? "Chargement…" : "Paiement momentanément indisponible. Réessaie dans un instant.")}
              </p>}
              {i18n.tx(paymentStep === 1 ? <div className="space-y-4">
                  <div className="rounded-xl bg-orange-50 border border-orange-200 p-4">
                    <div className="text-xs text-slate-500">{i18n.t("Montant de l'abonnement")}</div>
                    <div className="text-2xl font-black text-orange-600">
                      {amountText}</div>
                    <div className="mt-1 text-[11px] text-slate-500">{duration} {i18n.t("jours")} · WinPulse Pro</div>
                  </div>

                  {i18n.tx(!isEurope && paymentConfig?.fedapay_enabled && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-5 text-emerald-800">
                      {i18n.rich("{{v0}} Apr\xE8s validation, tu seras redirig\xE9 vers la page de paiement.", {
                v0: <strong>{i18n.t("Paiement s\xE9curis\xE9 par FedaPay.")}</strong>
              })}</div>)}

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">{i18n.t("Email du compte")}</label>
                    <input type="email" value={user?.email || ""} readOnly className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm" dir="ltr" />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">{i18n.t("Nom utilis\xE9 pour le paiement")}</label>
                    <input type="text" value={payerName} onChange={event => setPayerName(event.target.value)} placeholder={i18n.t("Nom et prénom")} autoComplete="name" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100" />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {i18n.tx(isEurope || paymentConfig?.fedapay_enabled ? "Téléphone (facultatif)" : "Numéro MTN Mobile Money")}
                    </label>
                    <input type="tel" value={phone} onChange={event => setPhone(event.target.value)} placeholder={i18n.tx(isEurope ? "Ex. +33 6 12 34 56 78" : paymentConfig?.fedapay_enabled ? "Ex. +229 01 97 00 00 00" : "Ex. 01 97 00 00 00")} autoComplete="tel" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100" dir="ltr" />
                  </div>

                  {i18n.tx(paymentError && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                      {i18n.tx(paymentError)}
                    </div>)}
                </div> : isEurope && manualPayment ? <div className="mt-4 space-y-3 rounded-xl border border-slate-200 p-4 text-sm text-slate-800">
                  <p className="font-bold">{i18n.t("Payer avec Wero")} · {amountText}</p>
                  <p>{i18n.t("Bénéficiaire")} : {manualPayment.recipient}</p>
                  <p className="break-all font-mono">{manualPayment.alias}</p>
                  <p>{i18n.t("Référence")} : <strong>{reference}</strong></p>
                  <p>{i18n.t("Utilise cette référence lors du paiement. Déclare ensuite ton paiement pour demander la vérification.")}</p>
                  {declared && <p role="status">{i18n.t("Paiement déclaré. Ton accès sera activé après vérification de la réception des fonds.")}</p>}
                  {paymentError && <p role="alert">{paymentError}</p>}
                </div> : <div className="space-y-5">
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
                      {i18n.tx(paymentConfig?.fedapay_enabled ? "Ouverture du paiement…" : "Préparation du paiement…")}
                    </> : isEurope ? i18n.t("Payer {{amount}}", { amount: amountText }) : paymentConfig?.fedapay_enabled ? i18n.t("Payer {{v0}} FCFA", {
              v0: formatXof(i18n, amount)
            }) : i18n.t("Continuer \u2014 {{v0}} FCFA", {
              v0: formatXof(i18n, amount)
            }))}
                </button> : isEurope ? <button type="button" disabled={submitting || declared} onClick={declareWeroPayment} className="wp-payment-submit min-h-14 w-full rounded-xl px-4 py-3 font-bold">{i18n.t(declared ? "Vérification en attente" : "J’ai effectué le paiement")}</button> : <button type="button" onClick={openWhatsApp} className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm sm:text-base font-extrabold text-white">
                  <MessageCircle className="h-4 w-4" />{i18n.t("Envoyer la confirmation sur WhatsApp")}</button>)}
            </div>
          </div>
        </div>), document.body)}
    </AppLayout>;
}

function ProDiscoveryExample() {
  const i18n = usePageLanguage();
  const [example, setExample] = useState(undefined);
  useEffect(() => {
    const controller = new AbortController();
    api.get("/subscription/analysis-example", { signal: controller.signal, timeout: 6500 })
      .then(({ data }) => { if (!controller.signal.aborted) setExample(["won", "lost", "void"].includes(data?.example?.result) ? data.example : null); })
      .catch(() => { if (!controller.signal.aborted) setExample(null); });
    return () => controller.abort();
  }, []);
  return <section id="pro-example" className="wp-editorial-example scroll-mt-20 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8" data-testid="pro-real-example">
    <p className="wp-editorial-eyebrow">{i18n.t("Exemple sélectionné")}</p>
    <h2 className="mt-2 text-xl font-extrabold text-slate-900">{i18n.t("Sélection publiée")}</h2>
    {example ? <article className="wp-editorial-example-card mt-5 rounded-2xl p-4 sm:p-6">
      <p className="break-words text-sm font-medium text-slate-600">{i18n.tx(example.sport_title)} · {i18n.formatDate(example.commence_time, { dateStyle: "medium", timeStyle: "short" })}</p>
      <h3 className="mt-2 break-words text-lg font-bold text-slate-900">{example.home_team} · {example.away_team}</h3>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div><p className="text-xs text-slate-600">{i18n.t("Marché")}</p><p className="break-words font-bold">{i18n.bet(example.market_label) || "—"}</p></div>
        <div><p className="text-xs text-slate-600">{i18n.t("Sélection publiée")}</p><p className="break-words font-bold">{i18n.bet(example.pick)}</p></div>
        <div><p className="text-xs text-slate-600">{i18n.t("Cote publiée")}</p><p className="font-bold">{i18n.formatNumber(example.pick_odds, { maximumFractionDigits: 2 })}</p></div>
      </div>
      <p className="mt-4 inline-flex rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-800">{i18n.t({ won: "Gagné", lost: "Perdu", void: "Remboursé" }[example.result])}</p>
      <p className="mt-2 text-sm text-slate-600">{i18n.t("Un exemple choisi dans l’historique. Les résultats passés ne garantissent pas les prochains.")}</p>
    </article> : <p className="mt-4 text-sm text-slate-600" role="status">{i18n.t(example === undefined ? "Chargement…" : "L’exemple n’est pas disponible pour le moment.")}</p>}
    <div className="mt-2 flex flex-wrap gap-x-5">
      <Link to="/app/top" className="wp-editorial-link inline-flex min-h-11 items-center text-sm font-bold">{i18n.t("Voir les sélections à la une")} →</Link>
      <Link to="/resultats" className="inline-flex min-h-11 items-center text-sm font-semibold text-slate-600 hover:underline">{i18n.t("Voir le bilan des résultats")} →</Link>
    </div>
  </section>;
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

function NetworkAdvice({country,language}) {
  const copy = {
    fr:["En Côte d’Ivoire, des difficultés ont été signalées avec Wave et Orange Money. Privilégie MTN Mobile Money si FedaPay le propose.","Au Sénégal, choisis parmi les moyens affichés par FedaPay, par exemple Wave ou Orange Money si disponibles.","Au Bénin, tu peux privilégier MTN Mobile Money si disponible.","Si ton compte a été débité, contacte le support avec ta référence avant de réessayer."],
    en:["In Côte d’Ivoire, issues have been reported with Wave and Orange Money. Prefer MTN Mobile Money if offered.","In Senegal, choose an available option such as Wave or Orange Money.","In Benin, consider MTN Mobile Money if offered.","If charged, contact support with your reference before trying again."],
    es:["En Costa de Marfil se han comunicado problemas con Wave y Orange Money. Usa MTN Mobile Money si está disponible.","En Senegal, elige una opción disponible como Wave u Orange Money.","En Benín, puedes usar MTN Mobile Money si está disponible.","Si ya se realizó el cobro, contacta con soporte con tu referencia antes de reintentar."],
    pt:["Na Costa do Marfim foram relatadas falhas com Wave e Orange Money. Prefira MTN Mobile Money se disponível.","No Senegal, escolha uma opção disponível como Wave ou Orange Money.","No Benim, pode usar MTN Mobile Money se disponível.","Se houve débito, contacte o suporte com a referência antes de tentar novamente."],
    de:["In der Elfenbeinküste wurden Probleme mit Wave und Orange Money gemeldet. Nutze möglichst MTN Mobile Money.","Wähle im Senegal eine verfügbare Option wie Wave oder Orange Money.","In Benin kannst du MTN Mobile Money nutzen, falls verfügbar.","Bei erfolgter Abbuchung kontaktiere vor einem erneuten Versuch den Support mit deiner Referenz."],
    ar:["أُبلغ عن مشاكل مع Wave وOrange Money في ساحل العاج. يُفضّل استخدام MTN Mobile Money إن توفر.","في السنغال اختر وسيلة متاحة مثل Wave أو Orange Money.","في بنين يمكنك استخدام MTN Mobile Money إن توفر.","إذا خُصم المبلغ، تواصل مع الدعم برقم العملية قبل إعادة المحاولة."]
  };
  const i=["CI","SN","BJ"].indexOf(country);
  const words=copy[String(language).split("-")[0]] || copy.fr;
  return i<0 ? null : <p role="status" className="my-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-950">{words[i]} <strong>{words[3]}</strong></p>;
}

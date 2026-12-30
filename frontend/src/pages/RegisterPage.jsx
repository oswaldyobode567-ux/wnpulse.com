import { useSignupRegion, useRegionalTelegram, usePaymentCountry, EUR_COUNTRIES } from "@/lib/paymentRegion";
import { proIntent, destinationAfterAuth } from "@/lib/journey";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Zap, CheckCircle2, Gift, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import SocialSignIn from "@/components/SocialSignIn";
import { useLanguage } from "@/components/AppLayout";

const NUMBER_REQUIRED = "Un numéro WhatsApp est obligatoire pour les inscriptions depuis l’Afrique.";
const PHONE_TEXT = {
  fr: [NUMBER_REQUIRED, "J’accepte de recevoir sur WhatsApp des relances concernant mon abonnement, des offres et des invitations WinPulse. Cet accord est facultatif et révocable depuis mon profil."],
  en: ["A WhatsApp number is required when signing up from Africa.", "I agree to receive subscription reminders, offers and invitations from WinPulse on WhatsApp. This is optional and I can opt out in my profile."],
  de: ["Bei der Registrierung aus Afrika ist eine WhatsApp-Nummer erforderlich.", "Ich möchte per WhatsApp Abo-Erinnerungen, Angebote und Einladungen von WinPulse erhalten. Die Zustimmung ist freiwillig und im Profil widerrufbar."],
  es: ["El número de WhatsApp es obligatorio al registrarse desde África.", "Acepto recibir recordatorios de suscripción, ofertas e invitaciones de WinPulse por WhatsApp. Es opcional y puedo revocar mi consentimiento desde mi perfil."],
  pt: ["O número de WhatsApp é obrigatório para inscrições a partir de África.", "Aceito receber lembretes de assinatura, ofertas e convites da WinPulse pelo WhatsApp. É opcional e posso retirar o consentimento no meu perfil."],
  ar: ["رقم واتساب مطلوب عند التسجيل من أفريقيا.", "أوافق على تلقي تذكيرات الاشتراك والعروض والدعوات من WinPulse عبر واتساب. الموافقة اختيارية ويمكنني سحبها من ملفي الشخصي."]
};

const ADULT_MESSAGES = {
  "fr": {
    "Je certifie avoir au moins 18 ans.": "Je certifie avoir au moins 18 ans.",
    "Tu dois certifier avoir au moins 18 ans pour créer un compte.": "Tu dois certifier avoir au moins 18 ans pour créer un compte.",
    "Rejoins notre canal Telegram": "Rejoins notre canal Telegram",
    "Retrouve les actualités et les sélections partagées par WNPulse. Adhésion facultative.": "Retrouve les actualités et les sélections partagées par WNPulse. Adhésion facultative.",
    "Rejoindre le canal": "Rejoindre le canal",
    "Compte créé. Connecte-toi pour continuer.": "Compte créé. Connecte-toi pour continuer."
  },
  "en": {
    "Je certifie avoir au moins 18 ans.": "I certify that I am at least 18 years old.",
    "Tu dois certifier avoir au moins 18 ans pour créer un compte.": "You must certify that you are at least 18 to create an account.",
    "Rejoins notre canal Telegram": "Join our Telegram channel",
    "Retrouve les actualités et les sélections partagées par WNPulse. Adhésion facultative.": "Find news and selections shared by WNPulse. Joining is optional.",
    "Rejoindre le canal": "Join the channel",
    "Compte créé. Connecte-toi pour continuer.": "Account created. Log in to continue."
  },
  "es": {
    "Je certifie avoir au moins 18 ans.": "Certifico que tengo al menos 18 años.",
    "Tu dois certifier avoir au moins 18 ans pour créer un compte.": "Debes certificar que tienes al menos 18 años para crear una cuenta.",
    "Rejoins notre canal Telegram": "Únete a nuestro canal de Telegram",
    "Retrouve les actualités et les sélections partagées par WNPulse. Adhésion facultative.": "Descubre las novedades y selecciones de WNPulse. Unirse es opcional.",
    "Rejoindre le canal": "Unirse al canal",
    "Compte créé. Connecte-toi pour continuer.": "Cuenta creada. Inicia sesión para continuar."
  },
  "pt": {
    "Je certifie avoir au moins 18 ans.": "Declaro que tenho pelo menos 18 anos.",
    "Tu dois certifier avoir au moins 18 ans pour créer un compte.": "É necessário declarar que tens pelo menos 18 anos para criar uma conta.",
    "Rejoins notre canal Telegram": "Junta-te ao nosso canal Telegram",
    "Retrouve les actualités et les sélections partagées par WNPulse. Adhésion facultative.": "Descobre as novidades e seleções da WNPulse. A adesão é opcional.",
    "Rejoindre le canal": "Aderir ao canal",
    "Compte créé. Connecte-toi pour continuer.": "Conta criada. Inicia sessão para continuar."
  },
  "de": {
    "Je certifie avoir au moins 18 ans.": "Ich bestätige, dass ich mindestens 18 Jahre alt bin.",
    "Tu dois certifier avoir au moins 18 ans pour créer un compte.": "Du musst bestätigen, dass du mindestens 18 Jahre alt bist, um ein Konto zu erstellen.",
    "Rejoins notre canal Telegram": "Tritt unserem Telegram-Kanal bei",
    "Retrouve les actualités et les sélections partagées par WNPulse. Adhésion facultative.": "Neuigkeiten und Tipps von WNPulse. Der Beitritt ist freiwillig.",
    "Rejoindre le canal": "Kanal beitreten",
    "Compte créé. Connecte-toi pour continuer.": "Konto erstellt. Melde dich an, um fortzufahren."
  },
  "ar": {
    "Je certifie avoir au moins 18 ans.": "أقر بأن عمري 18 عامًا على الأقل.",
    "Tu dois certifier avoir au moins 18 ans pour créer un compte.": "يجب أن تقر بأن عمرك 18 عامًا على الأقل لإنشاء حساب.",
    "Rejoins notre canal Telegram": "انضم إلى قناتنا على تيليغرام",
    "Retrouve les actualités et les sélections partagées par WNPulse. Adhésion facultative.": "تابع أخبار وترشيحات WNPulse. الانضمام اختياري.",
    "Rejoindre le canal": "الانضمام إلى القناة",
    "Compte créé. Connecte-toi pour continuer.": "تم إنشاء الحساب. سجّل الدخول للمتابعة."
  }
};

export default function RegisterPage() {
  const region = useSignupRegion();
  const [serverRequiresNumber, setServerRequiresNumber] = useState(false);
  const required = region.required || serverRequiresNumber;
  const [paymentCountry] = usePaymentCountry();
  const telegramUrl = useRegionalTelegram();
  const { t: globalTranslate, language } = useLanguage();
  const phoneText = PHONE_TEXT[language] || PHONE_TEXT.fr;
  const t = (key) => ADULT_MESSAGES[language]?.[key] || globalTranslate(key);
  const { registerWithWhatsapp } = useAuth();
  const [params] = useSearchParams();
  const intent = proIntent(params);
  const initialReferral = (params.get("ref") || "").trim().toUpperCase();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState(initialReferral);
  const [showReferral, setShowReferral] = useState(Boolean(initialReferral));
  const [whatsapp, setWhatsapp] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const normalizedNumber = whatsapp.trim().replace(/[\s().-]/g, "");
  function requireNumber() {
    setServerRequiresNumber(true);
    setError("");
    requestAnimationFrame(() => document.getElementById("whatsapp")?.focus());
  }
  function validContact() {
    if (required && !normalizedNumber) {
      requireNumber();
      return false;
    }
    if (whatsapp.trim() && !/^\+[1-9]\d{7,14}$/.test(normalizedNumber)) {
      setError("Renseigne ton numéro avec + et l’indicatif du pays, par exemple +2250700000000.");
      document.getElementById("whatsapp")?.focus();
      return false;
    }
    return true;
  }
  async function submit(event) {
    event.preventDefault();
    if (loading || region.checking) return;
    setError("");
    if (!ageConfirmed) {
      setError("Tu dois certifier avoir au moins 18 ans pour créer un compte.");
      return;
    }
    if (!fullName.trim()) {
      setError("Renseigne ton nom.");
      return;
    }
    if (!validContact()) return;
    setLoading(true);
    try {
      await registerWithWhatsapp({
        email: email.trim(),
        password,
        full_name: fullName.trim(),
        referral_code: referralCode.trim() || null,
        whatsapp_number: normalizedNumber || null,
        whatsapp_marketing_opt_in: whatsappOptIn,
        age_confirmed: ageConfirmed,
      });
      window.location.replace(destinationAfterAuth(params));
    } catch (err) {
      const detail = err?.response?.data?.detail;
      if (detail === NUMBER_REQUIRED) { requireNumber(); return; }
      const message = err?.response?.data?.message;
      setError(typeof detail === "string" ? detail : typeof message === "string" ? message : err instanceof Error && !err?.response ? err.message : "L’inscription n’a pas abouti. Réessaie dans un instant.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen min-h-[100dvh] w-full bg-neutral-50 lg:grid-cols-2">
      <aside className="relative hidden min-w-0 flex-col justify-between overflow-hidden bg-slate-950 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute inset-0 wp-gradient-hero" />
        <Link to="/" className="relative flex items-center gap-3 text-2xl font-extrabold font-heading">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl wp-gradient-warm"><Zap className="h-6 w-6" /></span>
          WinPulse
        </Link>
        <div className="relative my-12 max-w-lg">
          <h2 className="font-heading text-4xl font-extrabold leading-tight">{t("Analyse les matchs. Vérifie les résultats. Décide toi-même.")}</h2>
          <p className="mt-5 leading-relaxed text-slate-300">{t("Commence gratuitement, sans carte bancaire.")}</p>
          <div className="mt-8 space-y-4 text-slate-200">
            {[t("Sélections gratuites disponibles"), t("Historique public des résultats"), t("Aucun paiement pour créer le compte")].map((text) => (
              <div key={text} className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" /><span>{text}</span></div>
            ))}
          </div>
          {referralCode && <div dir="ltr" className="mt-7 rounded-xl border border-orange-400/40 bg-orange-500/10 p-4"><div className="flex items-center gap-2 text-sm font-bold text-orange-300"><Gift className="h-4 w-4 shrink-0" />{t("Invitation détectée")}</div><p className="mt-2 break-all font-mono text-sm">{referralCode}</p></div>}
        </div>
        <p className="relative text-xs text-slate-400">© {new Date().getFullYear()} {t("WinPulse · 18+ · Joue responsable")}</p>
      </aside>

      <main className="flex min-w-0 items-center justify-center px-4 py-8 sm:px-6 lg:p-12">
        <div className="w-full min-w-0 max-w-md">
          <Link to="/" className="mb-7 flex items-center justify-center gap-2.5 lg:hidden">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white wp-gradient-warm"><Zap className="h-5 w-5" /></span>
            <span className="font-heading text-xl font-extrabold text-slate-900">WinPulse</span>
          </Link>
          <Card className="min-w-0 border-neutral-200 p-5 shadow-lg sm:p-8">
            <div className="mb-6">
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />{t("100 % gratuit")}</div>
              <h1 className="font-heading text-2xl font-extrabold text-slate-900">{t("Ton accès gratuit est presque prêt")}</h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">{t("Crée ton compte pour découvrir WinPulse.")}</p>
            </div>
            <div className="mb-6 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center lg:hidden">
              <div><div className="text-xs font-bold">{t("Gratuit")}</div><div className="mt-0.5 text-xs text-slate-500">{EUR_COUNTRIES.includes(paymentCountry) ? "0 €" : paymentCountry ? t("0 FCFA") : "0"}</div></div>
              <div className="border-x border-slate-200"><div className="text-xs font-bold">{t("Sans CB")}</div><div className="mt-0.5 text-xs text-slate-500">{t("Aucun paiement")}</div></div>
              <div><div className="text-xs font-bold">{t("Libre")}</div><div className="mt-0.5 text-xs text-slate-500">{t("Sans engagement")}</div></div>
            </div>
            <form onSubmit={submit} className="space-y-4" aria-busy={loading}>
              <div><Label htmlFor="name">{t("Nom")}</Label><Input id="name" name="name" dir="auto" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={120} autoComplete="name" placeholder={t("Ton nom complet")} className="mt-1 h-11" data-testid="register-name-input" /></div>
              <div><Label htmlFor="email">{t("Email")}</Label><Input id="email" name="email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder={t("vous@email.com")} dir="ltr" className="mt-1 h-11 text-start" data-testid="register-email-input" /></div>
              <div><Label htmlFor="password">{t("Mot de passe")}</Label><Input id="password" name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} maxLength={128} autoComplete="new-password" placeholder={t("10 caractères minimum")} className="mt-1 h-11" data-testid="register-password-input" /></div>
              <div className="rounded-xl border border-slate-200 px-3 py-2">
                <Label htmlFor="whatsapp">{t("Numéro WhatsApp")} {required ? <span className="text-orange-700">*</span> : !region.checking && <span className="text-xs text-slate-500">{t("(optionnel)")}</span>}</Label>
                {required && <p id="whatsapp-required" className="mt-1 text-xs text-slate-600">{phoneText[0]}</p>}
                <Input id="whatsapp" required={required} name="whatsapp" type="tel" inputMode="tel" autoComplete="tel" maxLength={40} value={whatsapp} onChange={(e) => { setWhatsapp(e.target.value); setWhatsappOptIn(false); }} placeholder="+225 07 00 00 00 00" aria-describedby={required ? "whatsapp-required whatsapp-help" : "whatsapp-help"} dir="ltr" className="mt-1 h-11 text-start" data-testid="register-whatsapp-input" />
                <p id="whatsapp-help" className="mt-1.5 text-xs text-slate-500">{t("Ajoute + et l’indicatif de ton pays : +33 France, +353 Irlande, +225 Côte d’Ivoire, +229 Bénin, +223 Mali.")}</p>
                {whatsapp.trim() && (
                <label htmlFor="whatsapp-opt-in" className="mt-3 flex cursor-pointer items-start gap-3">
                  <input id="whatsapp-opt-in" name="whatsapp_marketing_opt_in" type="checkbox" checked={whatsappOptIn} onChange={(e) => setWhatsappOptIn(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-orange-600" data-testid="register-whatsapp-opt-in" />
                  <span className="min-w-0 text-xs leading-relaxed text-slate-600">{phoneText[1]}</span>
                </label>
                )}
              </div>
              {!showReferral ? <button type="button" onClick={() => setShowReferral(true)} className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-orange-600"><Gift className="h-3.5 w-3.5" />{t("J’ai un code parrainage")}</button> : <div><Label htmlFor="ref">{t("Code parrainage")} <span className="text-xs font-normal text-slate-500">{t("(optionnel)")}</span></Label><Input id="ref" name="referralCode" value={referralCode} onChange={(e) => setReferralCode(e.target.value.toUpperCase())} placeholder="WP-XXXX" autoComplete="off" dir="ltr" className="mt-1 h-11 font-mono text-start" data-testid="register-referral-input" /></div>}
              <label htmlFor="age-confirmed" className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-orange-200 bg-orange-50 p-3">
                <input id="age-confirmed" name="age_confirmed" type="checkbox" required checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-orange-600" data-testid="register-age-confirmed" />
                <span className="text-sm font-semibold leading-6 text-slate-800">{t("Je certifie avoir au moins 18 ans.")}</span>
              </label>
              {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{t(error)}</p>}
              <Button type="submit" disabled={loading || region.checking} className="h-auto min-h-12 w-full whitespace-normal border-0 px-3 py-3 text-base font-bold text-white wp-gradient-warm hover:opacity-90" data-testid="register-submit-button">{loading ? <><Loader2 className="me-2 h-4 w-4 shrink-0 animate-spin" />{t("Création du compte…")}</> : t("S’inscrire par e-mail")}</Button>
            </form>
            <SocialSignIn signup ageConfirmed={ageConfirmed} referral={referralCode} disabled={loading || region.checking}
              validateContact={validContact} whatsappNumber={normalizedNumber} optIn={whatsappOptIn}
              onNumberRequired={requireNumber} />
            <p className="mt-2 text-center text-xs text-slate-500"><a href="https://db-ip.com/" target="_blank" rel="noopener noreferrer" className="underline">IP Geolocation by DB-IP</a></p>
            <p className="mt-4 text-center text-xs leading-relaxed text-slate-500">{t("Aucun paiement demandé à l’inscription. WinPulse fournit des analyses statistiques et ne garantit aucun gain.")}</p>
            {telegramUrl && <aside className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4" aria-label={t("Rejoins notre canal Telegram")}>
              <h2 className="text-sm font-bold text-slate-900">{t("Rejoins notre canal Telegram")}</h2>
              <p className="mt-1 text-xs leading-5 text-slate-600">{t("Retrouve les actualités et les sélections partagées par WNPulse. Adhésion facultative.")}</p>
              <a href={telegramUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center rounded-lg bg-sky-600 px-4 py-2 text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-800" data-testid="register-telegram"><Send aria-hidden="true" className="me-2 h-4 w-4" />{t("Rejoindre le canal")}</a>
            </aside>}
            <Link to="/legal/confidentialite" className="mt-3 block text-center text-xs text-orange-700 underline">{t("Politique de confidentialité")}</Link>
            <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-500">{t("Déjà inscrit ?")} <Link to={intent ? `/login?${intent}` : "/login"} className="font-semibold text-orange-600" data-testid="goto-login-link">{t("Se connecter")}</Link></div>
          </Card>
          <p className="mt-5 text-center text-xs text-slate-500 lg:hidden">{t("18+ · Joue responsable")}</p>
        </div>
      </main>
    </div>
  );
}

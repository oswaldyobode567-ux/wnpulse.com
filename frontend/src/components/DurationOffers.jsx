import { CheckCircle2 } from "lucide-react";

const copy = {
  fr: {
    title: "Choisis la durée de ton accès Pro", days: "30 jours", months: "mois", per: "par mois",
  },
  en: {
    title: "Choose your Pro access period", days: "30 days", months: "months", per: "per month",
  },
  es: {
    title: "Elige la duración de tu acceso Pro", days: "30 días", months: "meses", per: "al mes",
  },
  pt: {
    title: "Escolhe a duração do acesso Pro", days: "30 dias", months: "meses", per: "por mês",
  },
  de: {
    title: "Wähle die Dauer deines Pro-Zugangs", days: "30 Tage", months: "Monate", per: "pro Monat",
  },
  ar: {
    title: "اختر مدة الوصول إلى Pro", days: "30 يوماً", months: "أشهر", per: "شهرياً",
  },
};
export const durationCopy = language => copy[language] || copy.en;
export function periodLabel(plan, language) {
  const words = durationCopy(language);
  if (!plan?.duration_months) return words.days;
  if (language === "ar" && plan.duration_months === 12) return "12 شهراً";
  return `${plan.duration_months} ${words.months}`;
}

const stripeText = {
  fr: ["Payer avec Stripe", "Paiement unique par carte, sans renouvellement automatique. Stripe peut proposer ta devise locale avec frais de conversion. Vérifie le total avant de payer. Ton accès Pro s’active dès confirmation du paiement."],
  en: ["Pay with Stripe", "One-time card payment. No automatic renewal. Stripe may offer your local currency with a conversion fee. Check the total before paying. Pro access starts when payment is confirmed."],
  de: ["Mit Stripe bezahlen", "Einmalige Kartenzahlung ohne automatische Verlängerung. Stripe bietet gegebenenfalls deine Landeswährung mit Umrechnungsgebühr an. Prüfe den Gesamtbetrag vor der Zahlung. Pro wird nach Zahlungsbestätigung aktiviert."],
  es: ["Pagar con Stripe", "Pago único con tarjeta, sin renovación automática. Stripe puede ofrecer tu moneda local con una comisión de conversión. Revisa el total antes de pagar. El acceso Pro se activa al confirmarse el pago."],
  pt: ["Pagar com Stripe", "Pagamento único por cartão, sem renovação automática. A Stripe pode oferecer a moeda local com uma taxa de conversão. Confere o total antes de pagar. O acesso Pro é ativado após a confirmação do pagamento."],
  ar: ["الدفع عبر Stripe", "دفعة واحدة بالبطاقة دون تجديد تلقائي. قد تتيح لك Stripe الدفع بعملتك المحلية مقابل رسوم تحويل. راجع المبلغ الإجمالي قبل الدفع. يتم تفعيل اشتراك Pro عند تأكيد الدفع."],
};
export const stripeCopy = language => stripeText[language] || stripeText.en;

export function DurationOffers({ i18n, plans, selected, onSelect, disabled, onPay }) {
  const words = durationCopy(i18n.language);
  const money = value => i18n.formatNumber(value, {style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2});
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" data-testid="europe-duration-offers" aria-label={words.title}>
    <h2 className="text-xl font-extrabold text-slate-900">{words.title}</h2>
    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      {plans.map(plan => {
        const active = selected.id === plan.id;
        const months = plan.duration_months || 1;
        return <button type="button" aria-pressed={active} key={plan.id} data-testid={`europe-plan-${months}`}
          onClick={() => onSelect(plan.id)}
          className={`flex items-center justify-between gap-2 rounded-xl border-2 p-4 text-start sm:block ${active ? "border-orange-600 bg-orange-50" : "border-slate-200 hover:border-orange-300"}`}>
          <span className="flex items-center gap-2 text-sm font-bold text-slate-800">
            {active ? <CheckCircle2 className="h-5 w-5 text-orange-700"/> : <span className="h-5 w-5 rounded-full border border-slate-300"/>}
            {periodLabel(plan, i18n.language)}
          </span>
          <span className="block text-end sm:mt-2 sm:text-start">
            <span className="block font-heading text-2xl font-black text-slate-900">{money(plan.amount_minor / 100)}</span>
            <span className="block text-xs text-slate-600">{money(plan.amount_minor / 100 / months)} {words.per}</span>
          </span>
        </button>;
      })}
    </div>
    {onPay && <>
      <p className="mt-4 text-sm leading-6 text-slate-600">{stripeCopy(i18n.language)[1]}</p>
      <button type="button" disabled={disabled} onClick={onPay} data-testid="stripe-pay"
        className="mt-4 min-h-12 w-full rounded-xl bg-orange-600 px-6 py-3 font-bold text-white hover:bg-orange-700 disabled:opacity-50 sm:w-auto">
        {stripeCopy(i18n.language)[0]} · {money(selected.amount_minor / 100)}
      </button>
    </>}
  </section>;
}

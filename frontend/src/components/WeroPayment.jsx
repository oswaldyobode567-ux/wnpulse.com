import { Copy, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

const copy = {
  fr: {
    title: "Choisis la durée de ton accès Pro", days: "30 jours", months: "mois", per: "par mois",
    notice: "Un seul virement depuis une banque compatible Wero, sans renouvellement automatique. L’équipe active ton accès après vérification des fonds.",
    resume: "Reprendre ma demande", proof: "Envoyer mon justificatif", compare: "Vérifie le bénéficiaire avant de valider. Si le nom diffère, arrête le paiement et contacte l’assistance.",
    transfer: "Dans l’application de ta banque, envoie le montant exact par Wero à ce numéro.",
    note: "Indique cette référence dans le motif du virement si possible. Une fois le virement confirmé par ta banque, garde une capture de la confirmation.",
    attach: "Ouvre WhatsApp et joins la capture au message avec la référence. Laisse visibles le montant, la date et la référence du virement. Masque ton solde et tes autres opérations.",
    pending: "Virement déclaré. Ne paie pas une deuxième fois. Ton accès sera activé après vérification sur le compte bancaire.",
    phone: "Copier le numéro", copied: "Numéro copié", send: "Joindre la capture sur WhatsApp",
  },
  en: {
    title: "Choose your Pro access period", days: "30 days", months: "months", per: "per month",
    notice: "One transfer from a Wero-compatible bank. No automatic renewal. Our team activates access after checking receipt of funds.",
    resume: "Resume payment", proof: "Send proof", compare: "Check the recipient. If the name differs, stop and contact support.",
    transfer: "In your banking app, send the exact amount by Wero to this number.",
    note: "Include this reference in the transfer note if possible. Save a screenshot when your bank confirms the transfer.",
    attach: "Open WhatsApp and attach the screenshot to the message with the reference. Show the amount, date and transfer reference. Hide your balance and other transactions.",
    pending: "Transfer reported. Do not pay again. Access will be activated after the funds are verified.",
    phone: "Copy number", copied: "Number copied", send: "Attach screenshot on WhatsApp",
  },
  es: {
    title: "Elige la duración de tu acceso Pro", days: "30 días", months: "meses", per: "al mes",
    notice: "Una transferencia desde un banco compatible con Wero, sin renovación automática. El equipo activa tu acceso tras verificar el ingreso.",
    resume: "Retomar el pago", proof: "Enviar justificante", compare: "Comprueba el destinatario. Si el nombre no coincide, detente y contacta con soporte.",
    transfer: "Envía el importe exacto por Wero a este número desde tu aplicación bancaria.",
    note: "Incluye esta referencia en el concepto si es posible. Guarda una captura de la confirmación bancaria.",
    attach: "Abre WhatsApp y adjunta la captura al mensaje con la referencia. Muestra el importe, la fecha y la referencia. Oculta el saldo y otras operaciones.",
    pending: "Transferencia declarada. No vuelvas a pagar. Activaremos tu acceso tras comprobar el ingreso.",
    phone: "Copiar número", copied: "Número copiado", send: "Adjuntar captura en WhatsApp",
  },
  pt: {
    title: "Escolhe a duração do acesso Pro", days: "30 dias", months: "meses", per: "por mês",
    notice: "Uma transferência por um banco compatível com Wero, sem renovação automática. A equipa ativa o acesso após verificar a receção dos fundos.",
    resume: "Retomar o pagamento", proof: "Enviar comprovativo", compare: "Confirma o destinatário. Se o nome for diferente, para e contacta o suporte.",
    transfer: "Na aplicação do banco, envia o valor exato por Wero para este número.",
    note: "Indica esta referência na descrição se possível. Guarda uma captura da confirmação bancária.",
    attach: "Abre o WhatsApp e anexa a captura à mensagem com a referência. Mostra o valor, a data e a referência. Oculta o saldo e outros movimentos.",
    pending: "Transferência declarada. Não pagues novamente. Ativaremos o acesso após verificar a receção dos fundos.",
    phone: "Copiar número", copied: "Número copiado", send: "Anexar captura no WhatsApp",
  },
  de: {
    title: "Wähle die Dauer deines Pro-Zugangs", days: "30 Tage", months: "Monate", per: "pro Monat",
    notice: "Einmalige Überweisung mit einer Wero-kompatiblen Bank, ohne automatische Verlängerung. Das Team aktiviert deinen Zugang nach Prüfung des Geldeingangs.",
    resume: "Zahlung fortsetzen", proof: "Nachweis senden", compare: "Prüfe den Empfänger. Bei abweichendem Namen brich ab und kontaktiere den Support.",
    transfer: "Sende den genauen Betrag in deiner Banking-App per Wero an diese Nummer.",
    note: "Gib diese Referenz möglichst im Verwendungszweck an. Speichere einen Screenshot der Bankbestätigung.",
    attach: "Öffne WhatsApp und hänge den Screenshot an die Nachricht mit der Referenz an. Zeige Betrag, Datum und Referenz. Verberge Kontostand und andere Buchungen.",
    pending: "Überweisung gemeldet. Bitte nicht erneut zahlen. Nach Prüfung des Geldeingangs wird dein Zugang aktiviert.",
    phone: "Nummer kopieren", copied: "Nummer kopiert", send: "Screenshot in WhatsApp anhängen",
  },
  ar: {
    title: "اختر مدة الوصول إلى Pro", days: "30 يوماً", months: "أشهر", per: "شهرياً",
    notice: "تحويل واحد من بنك يدعم Wero دون تجديد تلقائي. يفعّل الفريق اشتراكك بعد التأكد من استلام المبلغ.",
    resume: "متابعة الدفع", proof: "إرسال الإثبات", compare: "تحقق من اسم المستفيد. إذا اختلف، توقف واتصل بالدعم.",
    transfer: "أرسل المبلغ المحدد عبر Wero إلى هذا الرقم من تطبيق البنك.",
    note: "أضف هذا المرجع إلى وصف التحويل إن أمكن. احتفظ بلقطة شاشة لتأكيد البنك.",
    attach: "افتح واتساب وأرفق اللقطة بالرسالة التي تحتوي على المرجع. أظهر المبلغ والتاريخ ومرجع التحويل وأخف رصيدك والمعاملات الأخرى.",
    pending: "تم الإبلاغ عن التحويل. لا تدفع مرة أخرى. سيتم تفعيل اشتراكك بعد التحقق من استلام المبلغ.",
    phone: "نسخ الرقم", copied: "تم نسخ الرقم", send: "إرفاق اللقطة عبر واتساب",
  },
};

export const weroCopy = language => copy[language] || copy.en;
export function periodLabel(plan, language) {
  const words = weroCopy(language);
  if (!plan?.duration_months) return words.days;
  if (language === "ar" && plan.duration_months === 12) return "12 شهراً";
  return `${plan.duration_months} ${words.months}`;
}

export function EuropeanDurationOffers({ i18n, plans, selected, onSelect, disabled, onPay }) {
  const words = weroCopy(i18n.language);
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
      <p className="mt-4 text-sm leading-6 text-slate-600">{words.notice}</p>
      <button type="button" disabled={disabled} onClick={onPay} data-testid="wero-pay"
        className="mt-4 min-h-12 w-full rounded-xl bg-orange-600 px-6 py-3 font-bold text-white hover:bg-orange-700 disabled:opacity-50 sm:w-auto">
        {i18n.t("Payer avec Wero")} · {money(selected.amount_minor / 100)}
      </button>
    </>}
  </section>;
}

export function WeroInstructions({ i18n, details, amount, reference, declared, copyReference, error }) {
  const words = weroCopy(i18n.language);
  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(details.alias.replaceAll(" ", ""));
      toast.success(words.copied);
    } catch { toast.info(details.alias); }
  }
  return <div className="space-y-4 py-2 text-sm leading-6 text-slate-800" data-testid="wero-instructions">
    {declared ? <p role="status" className="rounded-xl bg-emerald-50 p-4 font-semibold text-emerald-900">{words.pending}</p> :
      <><h3 className="text-xl font-extrabold">{i18n.t("Payer avec Wero")} · {amount}</h3>
        <p>{words.transfer}</p>
        <div className="rounded-xl border border-orange-200 bg-orange-50 p-4">
          <div className="flex items-center justify-between gap-2">
            <strong dir="ltr" className="select-all text-lg">{details.alias}</strong>
            <button type="button" aria-label={words.phone} onClick={copyNumber} className="rounded-lg border border-orange-200 bg-white p-3"><Copy size={18}/></button>
          </div>
          <p>{i18n.t("Bénéficiaire")} · <strong>{details.recipient}</strong></p>
          <p className="mt-1 text-xs leading-5 text-slate-600">{words.compare}</p>
        </div></>}
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-4">
      <div>{i18n.t("Référence")}<strong dir="ltr" className="block select-all font-mono text-lg">{reference}</strong></div>
      <button type="button" aria-label={i18n.t("Copier la référence")} onClick={copyReference} className="rounded-lg border border-slate-200 p-3"><Copy size={18}/></button>
    </div>
    <p>{declared ? words.attach : words.note}</p>
    {declared && <p className="font-semibold">WhatsApp · <bdi dir="ltr">{details.alias}</bdi></p>}
    {error && <p className="text-rose-700" role="alert">{error}</p>}
  </div>;
}

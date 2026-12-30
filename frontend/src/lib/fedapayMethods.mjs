// FedaPay's published collection matrix: https://docs.fedapay.com/fr/payment-methods
// The actual hosted checkout is controlled by the merchant's FedaPay settings.
export const METHOD_LABELS = Object.freeze({
  card: 'Visa / Mastercard',
  mtn_ci: 'MTN Mobile Money',
  free_sn: 'Free Money',
  airtel_ne: 'Airtel Money',
});
const NETWORKS = Object.freeze({
  BJ: 'MTN Mobile Money, Moov Money, Celtiis, BMO, Coris Money',
  TG: 'Mixx by Yas, Moov Money',
  CI: METHOD_LABELS.mtn_ci,
  SN: 'Free Sénégal',
  NE: METHOD_LABELS.airtel_ne,
});
// Filter old responses too, so a cached FedaPay card cannot become the default.
export function africanPaymentMethods(methods = {}) {
  return Object.fromEntries(Object.entries(methods).filter(([method, provider]) =>
    method !== 'card' || provider === 'stripe'
  ));
}

const DEBIT_NOTICE = {
  fr: 'Si ton compte a été débité, contacte le support avec ta référence avant de réessayer.',
  en: 'If charged, contact support with your reference before trying again.',
  es: 'Si ya se realizó el cobro, contacta con soporte con tu referencia antes de reintentar.',
  pt: 'Se houve débito, contacta o suporte com a referência antes de tentar novamente.',
  de: 'Bei erfolgter Abbuchung kontaktiere vor einem erneuten Versuch den Support mit deiner Referenz.',
  ar: 'إذا خُصم المبلغ، تواصل مع الدعم برقم العملية قبل إعادة المحاولة.',
};

export function fedapayAdvice(country, language) {
  if (!country) return null;
  const debit = DEBIT_NOTICE[String(language).split('-')[0]] || DEBIT_NOTICE.fr;
  return { networks: NETWORKS[country] || null, debit };
}

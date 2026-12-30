// FedaPay's published collection matrix: https://docs.fedapay.com/fr/payment-methods
// The actual hosted checkout is controlled by the merchant's FedaPay settings.
export const METHOD_LABELS = Object.freeze({
  card: 'Visa / Mastercard',
  mtn_ci: 'MTN Mobile Money',
  free_sn: 'Free Money',
});
const NETWORKS = Object.freeze({
  BJ: 'MTN Mobile Money, Moov Money, Celtiis, BMO, Coris Money',
  TG: 'Mixx by Yas, Moov Money',
  CI: METHOD_LABELS.mtn_ci,
  SN: 'Free Sénégal',
  NE: 'Airtel Money',
});
const COPY = {
  fr: ['Mobile Money à privilégier selon FedaPay :', 'Ne sélectionne pas Wave ou Orange Money, même si ces options apparaissent sur la page FedaPay.', 'Carte Visa ou Mastercard si proposée par FedaPay.', 'Si ton compte a été débité, contacte le support avec ta référence avant de réessayer.'],
  en: ['Mobile Money recommended by FedaPay:', 'Do not select Wave or Orange Money, even if they appear on the FedaPay page.', 'Visa or Mastercard if offered by FedaPay.', 'If charged, contact support with your reference before trying again.'],
  es: ['Mobile Money recomendado por FedaPay:', 'No selecciones Wave ni Orange Money, aunque aparezcan en la página de FedaPay.', 'Visa o Mastercard si FedaPay las ofrece.', 'Si ya se realizó el cobro, contacta con soporte con tu referencia antes de reintentar.'],
  pt: ['Mobile Money recomendado pela FedaPay:', 'Não seleciones Wave nem Orange Money, mesmo que apareçam na página da FedaPay.', 'Visa ou Mastercard se a FedaPay disponibilizar.', 'Se houve débito, contacta o suporte com a referência antes de tentar novamente.'],
  de: ['Von FedaPay empfohlene Mobile-Money-Anbieter:', 'Wähle weder Wave noch Orange Money, auch wenn sie auf der FedaPay-Seite angezeigt werden.', 'Visa oder Mastercard, falls von FedaPay angeboten.', 'Bei erfolgter Abbuchung kontaktiere vor einem erneuten Versuch den Support mit deiner Referenz.'],
  ar: ['خدمات الدفع عبر الهاتف الموصى بها حسب FedaPay:', 'لا تختر Wave أو Orange Money حتى لو ظهرت هذه الخيارات في صفحة FedaPay.', 'Visa أو Mastercard إذا أتاحتها FedaPay.', 'إذا خُصم المبلغ، تواصل مع الدعم برقم العملية قبل إعادة المحاولة.'],
};

export function fedapayAdvice(country, language) {
  if (!country) return null;
  const [label, warning, card, debit] = COPY[String(language).split('-')[0]] || COPY.fr;
  const networks = NETWORKS[country] || null;
  return { label, networks, warning: country === 'CI' ? warning : null, card, debit };
}

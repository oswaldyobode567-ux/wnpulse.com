const messages = {
  fr: ["FedaPay a refusé la création du lien de paiement.", "Une demande vient déjà d’être envoyée. Patiente un instant.", "Impossible de confirmer l’ouverture du paiement.", "Si tu as été débité, ne paie pas à nouveau. Contacte le support."],
  en: ["FedaPay declined the payment link request.", "A request was just sent. Please wait a moment.", "We couldn’t confirm that checkout opened.", "If you were charged, don’t pay again. Contact support."],
  es: ["FedaPay rechazó la creación del enlace de pago.", "Ya se envió una solicitud. Espera un momento.", "No se pudo confirmar la apertura del pago.", "Si ya te cobraron, no vuelvas a pagar. Contacta con soporte."],
  de: ["FedaPay hat den Zahlungslink abgelehnt.", "Eine Anfrage wurde gerade gesendet. Bitte warte kurz.", "Der Zahlungsstart konnte nicht bestätigt werden.", "Wenn der Betrag abgebucht wurde, zahle nicht erneut. Kontaktiere den Support."],
  pt: ["A FedaPay recusou a criação do link de pagamento.", "Já foi enviado um pedido. Aguarda um momento.", "Não foi possível confirmar a abertura do pagamento.", "Se o valor foi debitado, não pagues novamente. Contacta o suporte."],
  ar: ["رفضت FedaPay إنشاء رابط الدفع.", "تم إرسال طلب بالفعل. انتظر قليلاً.", "تعذّر تأكيد فتح صفحة الدفع.", "إذا خُصم المبلغ، فلا تدفع مجددًا. تواصل مع الدعم."]
};

export function checkoutFailure(detail, language) {
  const copy = messages[language] || messages.en;
  const index = detail?.code === "checkout_rejected" ? 0 : detail?.code === "checkout_pending" ? 1 : 2;
  return { message: copy[index] + " " + copy[3],
    reference: /^PE-[0-9A-F]{8}$/.test(detail?.reference) ? detail.reference : "" };
}

export function isFedaPayUrl(url) {
  return url.protocol === "https:" && !url.username && !url.password && !url.port &&
    (url.hostname === "fedapay.com" || url.hostname.endsWith(".fedapay.com"));
}

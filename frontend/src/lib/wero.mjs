export const SUPPORT_PHONE = "33767971752";

export function weroProofLink(alias, reference, plan) {
  if (alias?.replace(/\D/g, "") !== SUPPORT_PHONE || !/^PE-[A-F0-9]{8}$/.test(reference)
      || plan?.currency !== "EUR" || !Number.isSafeInteger(plan.amount_minor) || plan.amount_minor <= 0) return null;
  const amount = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(plan.amount_minor / 100);
  const message = [
    "Bonjour WinPulse, j’ai effectué mon virement Wero.",
    `${plan.name} · ${amount}`,
    `Référence WinPulse · ${reference}`,
    "Je joins la capture de confirmation. Merci de vérifier le virement pour activer mon accès."
  ].join("\n");
  return `https://wa.me/${SUPPORT_PHONE}?text=${encodeURIComponent(message)}`;
}

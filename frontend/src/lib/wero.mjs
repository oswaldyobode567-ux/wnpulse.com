export const SUPPORT_DISPLAY = "+49 159 08036954";
export const SUPPORT_PHONE = SUPPORT_DISPLAY.replace(/\D/g, "");
const WERO_TRANSFER_PHONE = "33767971752";

export function weroProofLink(alias, reference, plan) {
  if (alias?.replace(/\D/g, "") !== WERO_TRANSFER_PHONE || !/^PE-[A-F0-9]{8}$/.test(reference)
      || plan?.currency !== "EUR" || !Number.isSafeInteger(plan.amount_minor) || plan.amount_minor <= 0) return null;
  return `https://wa.me/${SUPPORT_PHONE}?text=${encodeURIComponent(reference)}`;
}

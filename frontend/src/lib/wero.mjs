import { paymentSupportLink } from "./support.mjs";
const WERO_TRANSFER_PHONE = "33767971752";

export function weroProofLink(alias, reference, plan) {
  if (alias?.replace(/\D/g, "") !== WERO_TRANSFER_PHONE || !/^PE-[A-F0-9]{8}$/.test(reference)
      || plan?.currency !== "EUR" || !Number.isSafeInteger(plan.amount_minor) || plan.amount_minor <= 0) return null;
  return paymentSupportLink(reference);
}

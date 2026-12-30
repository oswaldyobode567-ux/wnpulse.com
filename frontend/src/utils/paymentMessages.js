import { paymentSupportLink } from "@/lib/support.mjs";

// Manual confirmation only needs the reference, never a customer's contact details.
export function buildPaymentSupportUrl({ reference }) {
  return paymentSupportLink(reference);
}

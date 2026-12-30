// Private support chat, independent of the region-specific community invitation.
export const TELEGRAM_SUPPORT = "https://t.me/wnpulse";
export function telegramSupportLink(draft = "") {
  return draft ? TELEGRAM_SUPPORT + "?text=" + encodeURIComponent(draft) : TELEGRAM_SUPPORT;
}

// A checkout reference is enough to look up the order. Never put contact details in a URL.
export function paymentSupportLink(reference, draft = "") {
  return telegramSupportLink([draft, /^PE-[0-9A-F]{8}$/.test(reference) ? reference : ""].filter(Boolean).join("\n"));
}

// Theoretical scale only. Existing cycles use 10,000 internal units.
export const initialEuro = 15;
export const toCycleUnits = euro => Math.round(Number(euro) * 10000 * 100 / initialEuro) / 100;
export function cycleMoney(value, locale) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return "—";
  return new Intl.NumberFormat(locale, { style:"currency", currency:"EUR" })
    .format(Number(value) * initialEuro / 10000);
}

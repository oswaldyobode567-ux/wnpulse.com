// Keep the edge function self-contained. The regional test checks this list against the site.
const AFRICAN_COUNTRIES = ["DZ","AO","BJ","BW","BF","BI","CV","CM","CF","TD","KM","CG","CD","CI","DJ","EG","GQ","ER","SZ","ET","GA","GM","GH","GN","GW","KE","LS","LR","LY","MG","MW","ML","MR","MU","MA","MZ","NA","NE","NG","RW","ST","SN","SC","SL","SO","ZA","SS","SD","TZ","TG","TN","UG","ZM","ZW","RE","YT","EH","SH","IO"];

const LANGUAGES = {
  FR: "fr", MC: "fr", BJ: "fr", BF: "fr", BI: "fr", CD: "fr", CF: "fr", CG: "fr",
  CI: "fr", DJ: "fr", GA: "fr", GN: "fr", MG: "fr", ML: "fr", NE: "fr", SN: "fr",
  TD: "fr", TG: "fr", RE: "fr", YT: "fr", DE: "de", AT: "de", LI: "de",
  ES: "es", GQ: "es", PT: "pt", AO: "pt", CV: "pt", GW: "pt", MZ: "pt", ST: "pt",
  DZ: "ar", EG: "ar", LY: "ar", MA: "ar", MR: "ar", SD: "ar", TN: "ar",
  GB: "en", IE: "en", NG: "en", GH: "en", KE: "en", UG: "en", ZA: "en",
};
export default function handler(req, res) {
  // Vercel supplies this country header at its edge. No external geolocation service.
  const raw = req.headers["x-vercel-ip-country"];
  const country = typeof raw === "string" && /^[A-Z]{2}$/.test(raw) && raw !== "XX" ? raw : null;
  const preferred = String(req.headers["accept-language"] || "").split(",")
    .map(value => value.trim().split(";")[0].split("-")[0].toLowerCase())
    .find(value => ["fr", "en", "es", "pt", "de", "ar"].includes(value));
  res.setHeader("Cache-Control", "private, no-store");
  const region = { country, language: LANGUAGES[country] || preferred || "fr" };
  if (AFRICAN_COUNTRIES.includes(country)) region.telegramUrl = "https://t.me/wnplus";
  res.status(200).json(region);
}

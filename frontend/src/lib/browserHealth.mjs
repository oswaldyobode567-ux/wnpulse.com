export function routeGroup(path) {
  if (path === "/resultats") return "results";
  if (!path.startsWith("/app/")) return path === "/app" ? "home" : "other";
  const page = path.split("/")[2];
  return ({ "": "home", "vue-ensemble":"home", match:"match", aujourdhui:"catalogue",
    explorer:"catalogue", suivi:"follow", abonnement:"subscription", montante:"montante",
    combines:"combos", builder:"combos", profil:"profile", historique:"results",
    admin:"admin", live:"live", top:"top", "value-bets":"top" })[page] || "other";
}

// Only these categories leave the browser. Never send error text, stack, IDs or URLs.
export function errorGroup(reason) {
  const message = String(reason?.message || (typeof reason === "string" ? reason : ""));
  if (/ChunkLoadError|loading chunk|dynamically imported module|importing a module script failed|preload CSS/i.test(message)) return "chunk";
  if (["SecurityError","QuotaExceededError"].includes(reason?.name)) return "storage";
  if (/network error|load failed|failed to fetch|networkerror|timeout/i.test(message) || reason?.isAxiosError) return "network";
  if (reason?.name === "TypeError") return "type_error";
  if (reason?.name === "ReferenceError") return "reference_error";
  if (reason?.name === "SyntaxError") return "syntax_error";
  return "unclassified";
}

export function retryRead(config, status) {
  if (config?.method !== "get" || config.readRetried || config.signal?.aborted) return false;
  const path = config.url?.split("?")[0] || "";
  if (path === "/payments/config") return !status || [502,503,504].includes(status);
  return [502,503,504].includes(status) &&
    /^\/(?:matches(?:\/[^/]+)?|predictions\/top|discovery(?:\/fixtures)?|track-record(?:\/scores)?)$/.test(path);
}

import { retryRead } from "./browserHealth.mjs";
import axios from "axios";

// Keep existing Vercel REACT_APP_BACKEND_URL; VITE_BACKEND_URL is also supported.
const BACKEND_URL = (import.meta.env.REACT_APP_BACKEND_URL || import.meta.env.VITE_BACKEND_URL || "https://wnpulsecom-production.up.railway.app").trim().replace(/\/+$/, "");
export const API = BACKEND_URL.endsWith("/api") ? BACKEND_URL : `${BACKEND_URL}/api`;

const api = axios.create({ baseURL: API });

export const relayAvailable = API === "https://wnpulsecom-production.up.railway.app/api" &&
  ["www.wnpulse.com", "wnpulse.com"].includes(window.location.hostname);
let relayLogin = false;

api.interceptors.request.use((config) => {
  // Public results are identical across accounts. Skip the cross-origin auth preflight.
  if (config.publicJournal) {
    config.headers.delete("X-WNPulse-Language");
    return config;
  }
  const token = localStorage.getItem("pronostix_token");
  if (config.url === "/auth/login") {
    // POST is never replayed. A manual retry can use the site's own domain.
    if (relayAvailable && relayLogin) config.baseURL = "/gateway";
    config.timeout = 20000;
  } else if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  async (err) => {
    const request = err?.config;
    if (!axios.isCancel(err) && retryRead(request, err.response?.status)) {
      const delay = Number(err.response?.headers?.["retry-after"]) || 1;
      if (delay > 0 && delay <= 5) {
        await new Promise(resolve => setTimeout(resolve, delay * 1000));
        const token = localStorage.getItem("pronostix_token");
        if (request.signal?.aborted || (!request.publicJournal &&
            (request.headers?.Authorization || "") !== (token ? "Bearer " + token : ""))) {
          throw new axios.CanceledError("Read superseded");
        }
        return api.request({ ...request, readRetried: true });
      }
    }
    if (!err.response && request && !axios.isCancel(err) && relayAvailable) {
      if (request.url === "/auth/login") relayLogin = request.baseURL !== "/gateway";
      if (request.method === "get" && !request.readRetried && request.baseURL === API &&
          ["/auth/me", "/track-record", "/track-record/scores", "/matches", "/predictions/top"].includes(request.url?.split("?")[0])) {
        return api.request({...request, baseURL:"/gateway", timeout:15000, readRetried:true});
      }
    }
    if (err?.response?.status === 401 && request?.headers?.Authorization &&
        request.headers.Authorization === "Bearer " + localStorage.getItem("pronostix_token")) {
      localStorage.removeItem("pronostix_token");
      localStorage.removeItem("pronostix_user");
      if (window.location.pathname.startsWith("/app")) {
        window.location.href = "/login";
      } 
    }
    return Promise.reject(err);
  }
);

export default api;

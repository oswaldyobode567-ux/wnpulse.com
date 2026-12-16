import api from "@/lib/api";

// These two endpoints only compute or read data. Never replay ticket purchases.
async function withRetry(send, signal, retries) {
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted?.();
    try {
      return await send();
    } catch (error) {
      const status = error.response?.status;
      const transient = [502, 503, 504].includes(status) ||
        (!status && ["ECONNABORTED", "ETIMEDOUT", "ERR_NETWORK"].includes(error.code));
      if (attempt >= retries || signal?.aborted || !transient) throw error;
      const delay = Number(error.response?.headers?.["retry-after"] ?? 2);
      if (!Number.isFinite(delay) || delay > 5) throw error;
      await new Promise((resolve, reject) => {
        function cancel() { clearTimeout(timer); reject(error); }
        const timer = setTimeout(() => {
          signal?.removeEventListener("abort", cancel);
          resolve();
        }, Math.max(1, delay) * 1000);
        signal?.addEventListener("abort", cancel, {once:true});
      });
      if (signal?.aborted) throw error;
    }
  }
}

export function loadComboData(url, config = {}) {
  return withRetry(() => api.get(url, config), config.signal, 2);
}

export function generatePersonalCombo(preferences, signal) {
  return withRetry(() => api.post("/combos/personalized", preferences, {signal, timeout:25000}), signal, 1);
}

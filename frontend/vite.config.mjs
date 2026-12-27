import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { firstJournalKey } from "./src/lib/journalKey.mjs";
import { fileURLToPath, URL } from "node:url";

// On direct visits, fetch the lazy results route while the main bundle loads.
// Use Vite's output graph so hashed filenames and shared dependencies stay current.
const journalPreload = {
  name: "release-and-journal-preload",
  apply: "build",
  generateBundle(_, bundle) {
    const entry = Object.values(bundle).find(item => item.type === "chunk" && item.isEntry);
    if (entry) this.emitFile({
      type: "asset", fileName: "release.json",
      source: JSON.stringify({ entry: "/" + entry.fileName }),
    });
  },
  transformIndexHtml(html, { bundle }) {
    const route = Object.values(bundle).find(item =>
      item.type === "chunk" && item.facadeModuleId?.endsWith("/pages/TrackRecordPage.jsx"));
    if (!route) return html;
    const files = new Set();
    const styles = new Set();
    function visit(chunk) {
      if (!chunk || chunk.type !== "chunk" || chunk.isEntry || files.has(chunk.fileName)) return;
      files.add(chunk.fileName);
      for (const file of chunk.viteMetadata?.importedCss || []) styles.add(file);
      for (const file of chunk.imports) visit(bundle[file]);
    }
    visit(route);
    return [{
      tag: "script", injectTo: "head",
      children: `if (location.pathname.replace(/\\/$/, "") === "/resultats") {
        if (location.hostname === "www.wnpulse.com" && typeof AbortSignal.timeout === "function") {
          window.__wnJournal = fetch("/gateway/track-record?${firstJournalKey}", {
            credentials: "omit", signal: AbortSignal.timeout(3000)
          }).then(response => response.ok ? response.json() : null)
            .then(data => data?.track_policy === "one_verified_winner_per_match_v1" ? data : null)
            .catch(() => null);
        }
        for (const file of ${JSON.stringify([...styles])}) {
          const link = document.createElement("link");
          link.rel = "preload";
          link.as = "style";
          link.crossOrigin = "";
          link.href = "/" + file;
          document.head.appendChild(link);
        }
        for (const file of ${JSON.stringify([...files])}) {
          const link = document.createElement("link");
          link.rel = "modulepreload";
          link.href = "/" + file;
          document.head.appendChild(link);
        }
      }`,
    }];
  },
};

export default defineConfig({
  plugins: [react(), journalPreload],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  envPrefix: ["VITE_", "REACT_APP_"],
  build: { outDir: "build", emptyOutDir: true, sourcemap: false,
    target: ["es2020", "chrome87", "firefox78", "safari14", "edge88"] },
  server: { host: "127.0.0.1", strictPort: true },
});

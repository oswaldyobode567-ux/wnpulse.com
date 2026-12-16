const CATEGORIES = ["Guides", "Méthode", "Probabilités", "Résultats", "Actualités", "Mercato", "Déclarations"];
const ORIGIN = "https://www.wnpulse.com";
const escapeXml = value => String(value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[ch]));

function renderSitemap(posts) {
  const unique = new Map();
  for (const post of posts) {
    if (!post || post.kind === "news_link" || (post.auto_generated && post.kind !== "daily_report") || typeof post.slug !== "string" || !post.slug) continue;
    const date = new Date(post.updated_at || post.published_at || "");
    const lastmod = Number.isFinite(date.getTime()) ? "<lastmod>"+date.toISOString().slice(0,10)+"</lastmod>" : "";
    unique.set(post.slug, "<url><loc>"+escapeXml(ORIGIN+"/blog/"+encodeURIComponent(post.slug))+"</loc>"+lastmod+"</url>");
  }
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...unique.values()].join("")+"</urlset>";
}

async function handler(req, res) {
  if (!["GET", "HEAD"].includes(req.method)) { res.setHeader("Allow", "GET, HEAD"); return res.status(405).end(); }
  try {
    let base = (process.env.REACT_APP_BACKEND_URL || process.env.VITE_BACKEND_URL || "https://wnpulsecom-production.up.railway.app").trim().replace(/\/+$/, "");
    if (!base.endsWith("/api")) base += "/api";
    const groups = await Promise.all(CATEGORIES.map(async category => {
      const url = new URL(base+"/blog/posts");
      url.searchParams.set("limit","200"); url.searchParams.set("category",category);
      const response = await fetch(url, {signal:AbortSignal.timeout(8000)});
      if (!response.ok) throw new Error("blog source unavailable");
      const data = await response.json();
      if (!Array.isArray(data.posts)) throw new Error("invalid response");
      return data.posts;
    }));
    res.setHeader("Content-Type","application/xml; charset=utf-8");
    res.setHeader("Cache-Control","public, s-maxage=300, stale-while-revalidate=600");
    return res.status(200).send(req.method === "HEAD" ? "" : renderSitemap(groups.flat()));
  } catch {
    res.setHeader("Cache-Control","no-store");
    return res.status(503).send("Sitemap temporairement indisponible");
  }
}
module.exports = handler;
module.exports.renderSitemap = renderSitemap;

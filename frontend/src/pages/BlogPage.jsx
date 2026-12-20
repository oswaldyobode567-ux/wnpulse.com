import { localizeReport } from "@/lib/localizeReport";
import { useLanguage } from "@/components/AppLayout";
/**
 * BlogPage — SEO-optimized blog index for WinPulse.
 * Markdown rendered with a tiny built-in parser (no extra dependency).
 */
import { useEffect, useState } from "react";
import { useBlogSeo, publicationLabel } from "@/lib/blogSeo";
import { Link } from "react-router-dom";
import api from "@/lib/api";
import BlogImage from "@/components/BlogImage";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Activity, Calendar, Clock, ArrowRight, Sparkles, BookOpen } from "lucide-react";


export default function BlogPage() {
  const context = useLanguage();
  const { t, locale, formatNumber } = context;
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Tous");
  const [edition, setEdition] = useState("actualites");
  const [refreshError, setRefreshError] = useState(false);

  useBlogSeo({
    title: t("Blog WinPulse — Actualités sportives et analyses"),
    description: t("Football, tennis, basketball et autres sports · actualités, guides et analyses WinPulse."),
    canonical: "https://www.wnpulse.com/blog",
    type: "website",
  });

  useEffect(() => {
    let active = true, busy = false;
    setLoading(true); setError(false); setRefreshError(false);
    const refresh = async (initial = false) => {
      if (busy) return;
      busy = true;
      try {
        const r = await api.get("/blog/posts", { params: { limit: 200 } });
        if (!Array.isArray(r.data?.posts)) throw new Error("Réponse invalide");
        if (active) { setPosts(r.data.posts.filter(p => p && p.slug && p.title)); setRefreshError(false); }
      } catch {
        if (active) { if (initial) setError(true); else setRefreshError(true); }
      } finally { busy = false; if (active && initial) setLoading(false); }
    };
    void refresh(true);
    const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 300000);
    const visible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, [retry]);
  const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const isNews = p => Boolean(p.kind === "news_link" || p.auto_generated || ["Actualités", "Mercato", "Déclarations"].includes(p.category));
  const sectionPosts = posts.map(p => localizeReport(p, context)).filter(p => edition === "tous" || (edition === "actualites" ? isNews(p) : !isNews(p)));
  const categories = ["Tous", ...new Set(sectionPosts.map(p => p.sport || p.category || "Guides"))];
  const filtered = sectionPosts.filter(p => (category === "Tous" || (p.sport || p.category || "Guides") === category) && normalize([p.title,p.excerpt,p.sport,p.category,t(p.sport || p.category || "Guides"),p.source_name,...(Array.isArray(p.tags)?p.tags:[])].join(" ")).includes(normalize(query)));
  const featured = filtered[0];
  const rest = filtered.slice(1);
  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-xl border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5" data-testid="blog-brand-link">
            <div className="h-9 w-9 rounded-xl wp-gradient-warm grid place-items-center text-white shadow-lg shadow-orange-600/30">
              <Activity className="h-5 w-5" strokeWidth={2.5} fill="white" />
            </div>
            <div>
              <div className="font-heading font-extrabold text-lg leading-none">WinPulse</div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-orange-600 font-semibold">Blog</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/resultats" className="hidden sm:inline-flex items-center text-sm font-semibold text-slate-600 hover:text-orange-600 px-3">{t("Track record")}</Link>
            <Link to="/login"><Button variant="ghost" size="sm">{t("Connexion")}</Button></Link>
            <Link to="/register"><Button size="sm" className="wp-gradient-warm text-white border-0">{t("Démarrer gratuit")}</Button></Link>
          </div>
        </div>
      </header>

      <section className="bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7">
          <h1 className="font-heading text-3xl sm:text-4xl font-black text-slate-950">{t("Actualités sportives")}</h1>
          <div className="mt-4 flex flex-wrap gap-2" aria-label={t("Rubriques")}>
            {[["actualites","Actualités"],["guides","Guides et analyses"],["tous","Toutes les publications"]].map(([value,label]) =>
              <button key={value} type="button" aria-pressed={edition === value} onClick={() => {setEdition(value);setCategory("Tous");}} className={`min-h-11 rounded-full px-4 font-semibold text-sm ${edition === value ? "bg-orange-600 text-white" : "bg-slate-100 text-slate-800"}`}>{t(label)}</button>)}
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="mb-8 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">{t("Rechercher un article, une équipe ou une compétition")}
            <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Football, mercato, tennis…")} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base" />
          </label>
          <div className="flex flex-wrap gap-2">{categories.map(c=><button key={c} type="button" aria-pressed={category===c} onClick={()=>setCategory(c)} className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold ${category===c ? "bg-slate-950 text-white border-slate-950" : "bg-white border-slate-200 text-slate-700"}`}>{t(c)}</button>)}</div>
          {!loading && !error && <p role="status" className="text-sm text-slate-500">{t("Publications affichées · {{count}}", { count: formatNumber(filtered.length) })}{refreshError ? " · " + t("Actualisation indisponible") : ""}</p>}
        </div>
        {error ? <Card className="p-8 text-center"><h2 className="font-bold text-xl">{t("Impossible de charger les articles")}</h2><p className="my-3 text-slate-600">{t("Le serveur ne répond pas correctement. Réessaie dans un instant.")}</p><Button onClick={()=>setRetry(n=>n+1)}>{t("Réessayer")}</Button></Card> : loading ? (
          <div className="grid md:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-72" />)}
          </div>
        ) : (
          <>
            {!featured && <Card className="p-8 text-center"><h2 className="text-xl font-bold">{posts.length ? t("Aucun résultat pour cette recherche") : t("Aucune publication disponible")}</h2><p className="mt-3 text-slate-600">{posts.length ? t("Essaie un autre sport ou un autre mot-clé.") : t("Les actualités apparaîtront ici après leur synchronisation par le serveur.")}</p></Card>}
            {/* Featured post */}
            {featured && (
              <Link to={`/blog/${featured.slug}`} data-testid={`blog-featured-${featured.slug}`}>
                <Card className="group relative overflow-hidden border-neutral-200 mb-10 grid md:grid-cols-5 hover:shadow-2xl transition-shadow">
                  <div className="md:col-span-3 aspect-video md:aspect-auto bg-slate-100 relative overflow-hidden">
                    <BlogImage creditOverlay post={featured} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" loading="eager" />
                    <div className="absolute top-3 left-3">
                      <Badge className="bg-orange-500 text-white border-0 font-bold">
                        <Sparkles className="h-3 w-3 mr-1" /> {t("À la une")}
                      </Badge>
                    </div>
                  </div>
                  <div className="md:col-span-2 p-6 sm:p-8 flex flex-col justify-center">
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {(featured.tags || []).slice(0, 3).map((tag, i) => (
                        <span key={i} className="text-[10px] uppercase tracking-wider font-bold text-orange-700 bg-orange-100 rounded-full px-2 py-0.5">{t(tag)}</span>
                      ))}
                    </div>
                    <h2 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 group-hover:text-orange-700 transition-colors">
                      {featured.title}
                    </h2>
                    <p className="mt-3 text-sm text-slate-600 leading-relaxed">{featured.excerpt}</p><p className="mt-3 text-xs text-orange-700 font-semibold">{featured.kind === "daily_report" ? t("Résultats · Synthèse automatique WNPulse") : featured.kind === "news_link" || featured.auto_generated ? `${t("Revue de presse")} · ${featured.source_name || t("Source externe")}` : t("Guide WinPulse")}</p>
                    <div className="mt-5 flex items-center gap-4 text-xs text-slate-500">
                      <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {publicationLabel(featured, locale, t)}</span>
                      {!featured.auto_generated && featured.read_min > 0 && <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {t("{{count}} min de lecture", { count: formatNumber(featured.read_min) })}</span>}
                    </div>
                    <div className="mt-5">
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-orange-600">
                        {t("Lire l'article")} <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" />
                      </span>
                    </div>
                  </div>
                </Card>
              </Link>
            )}

            {/* Rest of posts */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="blog-posts-grid">
              {rest.map((p) => (
                <Link key={p.slug} to={`/blog/${p.slug}`} data-testid={`blog-card-${p.slug}`}>
                  <Card className="group h-full overflow-hidden border-neutral-200 hover:shadow-xl hover:-translate-y-1 transition-all flex flex-col">
                    <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
                      <BlogImage creditOverlay post={p} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <div className="flex flex-wrap gap-1.5 mb-2.5">
                        {(p.tags || []).slice(0, 2).map((tag, i) => (
                          <span key={i} className="text-[10px] uppercase tracking-wider font-bold text-orange-700 bg-orange-100 rounded-full px-2 py-0.5">{t(tag)}</span>
                        ))}
                      </div>
                      <h3 className="font-heading text-lg font-extrabold text-slate-900 group-hover:text-orange-700 transition-colors leading-snug">
                        {p.title}
                      </h3>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed flex-1 line-clamp-2">{p.excerpt}</p><p className="mt-3 text-xs text-orange-700 font-semibold">{p.kind === "daily_report" ? t("Résultats · Synthèse automatique WNPulse") : p.kind === "news_link" || p.auto_generated ? `${t("Revue de presse")} · ${p.source_name || t("Source externe")}` : t("Guide WinPulse")}</p>
                      <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {publicationLabel(p, locale, t)}</span>
                        {!p.auto_generated && p.read_min > 0 && <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {t("{{count}} min de lecture", { count: formatNumber(p.read_min) })}</span>}
                      </div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </>
        )}

        {/* CTA footer */}
        <Card className="mt-14 relative overflow-hidden bg-gradient-to-r from-orange-500 via-rose-500 to-fuchsia-600 text-white border-0 p-7 sm:p-10">
          <div className="absolute -top-10 -right-10 h-48 w-48 rounded-full bg-yellow-300/20 blur-3xl" />
          <div className="relative flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <div className="font-heading text-2xl sm:text-3xl font-black tracking-tight">
                {t("Prêt à appliquer ces stratégies ?")}
              </div>
              <p className="mt-2 text-white/90 text-sm">{t("Crée ton compte gratuit et découvre nos sélections du jour.")}</p>
            </div>
            <Link to="/register">
              <Button className="bg-white text-slate-900 hover:bg-slate-100 font-bold whitespace-nowrap shadow-xl" data-testid="blog-cta-register">
                {t("Démarrer gratuitement")} →
              </Button>
            </Link>
          </div>
        </Card>
      </main>

      <footer className="border-t border-neutral-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col items-center gap-3">
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs">
            <Link to="/legal/mentions-legales" className="text-slate-600 hover:text-orange-600 font-semibold">{t("Mentions légales")}</Link>
            <span className="text-slate-300">·</span>
            <Link to="/legal/cgv" className="text-slate-600 hover:text-orange-600 font-semibold">{t("CGV")}</Link>
            <span className="text-slate-300">·</span>
            <Link to="/legal/confidentialite" className="text-slate-600 hover:text-orange-600 font-semibold">{t("Confidentialité")}</Link>
            <span className="text-slate-300">·</span>
            <Link to="/legal/jeu-responsable" className="text-rose-600 hover:text-rose-700 font-semibold">{t("Jeu responsable · 18+")}</Link>
          </div>
          <div className="text-sm text-slate-500">© 2026 WinPulse · {t("Jeu responsable · 18+")}</div>
        </div>
      </footer>
    </div>
  );
}

import { useEffect } from "react";
export const isPressLink = post => Boolean(post && post.kind !== "daily_report" && (post.kind === "news_link" || post.auto_generated));
export function publicationLabel(post, locale = 'fr-FR', t = value => value) {
  const observed = post.source_date_kind === "observed" && post.source_seen_at;
  const raw = observed || post.published_at;
  const date = raw ? new Date(raw) : null;
  if (!date || Number.isNaN(date.getTime())) return t("Date indisponible");
  const label = new Intl.DateTimeFormat(locale, {dateStyle:"medium", timeStyle:"short", timeZone:"Africa/Porto-Novo"}).format(date);
  return t(observed ? "Repéré le" : "Publié le") + " " + label;
}
export function useBlogSeo({title, description, canonical, image, type="website", noIndex=false, jsonLd=null}) {
  const serialized = jsonLd ? JSON.stringify(jsonLd) : "";
  useEffect(() => {
    const restore = [];
    function update(selector, tag, attrs, value, attribute) {
      let el = document.head.querySelector(selector);
      const created = !el;
      if (created) { el = document.createElement(tag); Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v)); document.head.appendChild(el); }
      const previous = el.getAttribute(attribute);
      el.setAttribute(attribute, value);
      restore.push(()=>{if(created) el.remove(); else if(previous===null) el.removeAttribute(attribute); else el.setAttribute(attribute,previous);});
    }
    const meta = (name, value, attr="name") => update(`meta[${attr}="${name}"]`, "meta", {[attr]:name}, value, "content");
    const previousTitle = document.title; document.title = title; restore.push(()=>{document.title=previousTitle;});
    meta("description", description || "Actualités sportives et analyses WNPulse.");
    meta("og:title",title,"property"); meta("twitter:title",title);
    meta("og:description",description || "Actualités sportives et analyses WNPulse.","property");
    meta("twitter:description",description || "Actualités sportives et analyses WNPulse.");
    meta("og:url",canonical,"property"); meta("og:type",type,"property");
    meta("og:image",image || "https://www.wnpulse.com/logo.png","property");
    meta("twitter:image",image || "https://www.wnpulse.com/logo.png");
    meta("robots",noIndex?"noindex, follow":"index, follow, max-image-preview:large");
    meta("googlebot",noIndex?"noindex, follow":"index, follow, max-image-preview:large");
    update('link[rel="canonical"]',"link",{rel:"canonical"},canonical,"href");
    if (serialized) { const script=document.createElement("script"); script.type="application/ld+json"; script.dataset.page="blog-post"; script.textContent=serialized; document.head.appendChild(script); restore.push(()=>script.remove()); }
    return ()=>restore.reverse().forEach(fn=>fn());
  },[title,description,canonical,image,type,noIndex,serialized]);
}

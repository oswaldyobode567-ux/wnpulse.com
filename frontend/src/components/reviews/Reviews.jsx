import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Star, MessageSquareText, ChevronRight, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/components/AppLayout";
import api from "@/lib/api";
import { reviewCopy } from "./copy";

export function useReviews(page = 1, highlights = false) {
  const {language} = useLanguage();
  return useQuery({
    queryKey: ["reviews", "public", page, highlights, language],
    queryFn: async ({signal}) => (await api.get("/reviews", { params:{page, highlights, lang:language}, signal, publicJournal:true, timeout:9000 })).data,
    retry: 1, staleTime: 15000, refetchOnWindowFocus:true, refetchInterval: query => query.state.data?.translation_pending ? 5000 : (highlights ? false : 30000),
  });
}

export function useMyReview(uid, enabled = true) {
  return useQuery({
    queryKey: ["reviews", "mine", uid],
    queryFn: async ({signal}) => (await api.get("/reviews/mine", { signal, timeout:9000 })).data,
    enabled: Boolean(uid && enabled), retry: 1, staleTime: 60000,
  });
}

export function Summary({data}) {
  const {language} = useLanguage();
  const t = reviewCopy(language);
  if (!data?.count) return null;
  return <span className="inline-flex flex-wrap items-center gap-1.5 text-sm font-bold">
    <Star className="h-4 w-4 fill-amber-400 text-amber-500" aria-hidden="true"/>
    {data.average.toLocaleString(language, {maximumFractionDigits:2})}/5 · {data.count} {t("count")}
  </span>;
}

function ReviewText({original, translation, compact = false}) {
  const {language} = useLanguage();
  const t = reviewCopy(language);
  const [showOriginal, setShowOriginal] = useState(false);
  const translated = Boolean(translation && !showOriginal);
  return <div className="min-w-0">
    <p dir="auto" lang={translated ? language : undefined}
       className={"text-sm leading-6 [overflow-wrap:anywhere] "+(compact?"line-clamp-4":"")}>
      {translated ? translation : original}
    </p>
    {translation && <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
      <span>{t(translated ? "translated" : "original")}</span>
      <button type="button" className="min-h-9 font-semibold text-orange-700 underline underline-offset-2"
        onClick={()=>setShowOriginal(value=>!value)}>
        {t(translated ? "showOriginal" : "showTranslation")}
      </button>
    </div>}
  </div>;
}

export function ReviewCard({item, compact=false, children}) {
  const {language} = useLanguage();
  const t = reviewCopy(language);
  const date = value => new Date(value).toLocaleDateString(language,{day:"numeric",month:"short",year:"numeric"});
  let country;
  try { if (item.country) country = new Intl.DisplayNames([language],{type:"region"}).of(item.country); }
  catch { country = item.country; }
  return <article className="flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-start text-slate-900 shadow-sm" data-testid="customer-review">
    <header className="flex flex-wrap items-center gap-3">
      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-orange-100 text-lg font-bold text-orange-800">{Array.from(item.alias)[0]}</span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-bold" dir="auto">{item.alias}</p>
        <p className="mt-0.5 text-xs text-slate-500">{country && country+" · "}{date(item.created_at)}</p>
      </div>
      {item.verified && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><BadgeCheck className="h-4 w-4"/>{t("verified")}</span>}
    </header>
    <div className="flex flex-wrap items-center gap-3">
      <span className="inline-flex gap-1" role="img" aria-label={item.rating+"/5"}>{[1,2,3,4,5].map(n=><Star key={n} className={"h-4 w-4 "+(n<=item.rating?"fill-amber-400 text-amber-500":"text-slate-300")}/>)}</span>
      {item.featured && <span className="text-xs font-semibold text-orange-700">{t("featured")}</span>}
    </div>
    <ReviewText key={language+item.updated_at} original={item.text} translation={item.text_translation} compact={compact}/>
    {!compact && Object.keys(item.scores || {}).length>0 && <details>
      <summary className="cursor-pointer text-xs font-semibold text-slate-600">{t("overall")} · {item.rating}/5</summary>
      {Object.entries(item.scores).map(([k,v])=><div key={k} className="mt-2 flex justify-between text-sm"><span>{t(k)}</span><b>{v}/5</b></div>)}
    </details>}
    {!compact && item.reply && <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 [overflow-wrap:anywhere]"><b>{t("reply")}</b>
      <ReviewText key={language+item.reply_at} original={item.reply} translation={item.reply_translation}/>
    </div>}
    {children}
  </article>;
}

export function ReviewLink({write=false}) {
  const {language}=useLanguage();
  return <Link className="wp-result-link inline-flex min-h-11 items-center gap-2 text-sm font-bold text-orange-700 hover:underline" to={write?"/avis#donner":"/avis"}>
    <MessageSquareText className="h-4 w-4"/>{reviewCopy(language)(write?"write":"title")}
  </Link>;
}

export function ReviewShowcase({small=false}) {
  const {language} = useLanguage();
  const t = reviewCopy(language);
  const {data} = useReviews(1,true);
  if (!data?.items?.length || small) return <div className="flex flex-wrap items-center justify-between gap-2">
    <ReviewLink/><Summary data={data}/>
  </div>;
  return <section className="min-w-0 space-y-4" aria-label={t("title")}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-heading text-2xl font-bold">{t("heading")}</h2><Summary data={data}/>
    </div>
    <div className={`flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 sm:grid ${data.items.length===3?"sm:grid-cols-2 lg:grid-cols-3":data.items.length===2?"sm:grid-cols-2":"sm:grid-cols-1"}`}>
      {data.items.map(item=><div key={item.id} className={`min-w-0 shrink-0 snap-start ${data.items.length===1?"basis-full":"basis-[88%]"}`}><ReviewCard item={item} compact/></div>)}
    </div>
    <Link to="/avis" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-orange-700 hover:underline">{t("all")}<ChevronRight className="h-4 w-4 rtl:rotate-180"/></Link>
  </section>;
}

export function ReviewInvitation() {
  const {user}=useAuth();
  const {language}=useLanguage();
  const t=reviewCopy(language);
  const {data}=useMyReview(user?.id,!user?.is_admin);
  const [closed,setClosed]=useState(false);
  if (!data?.invite || closed || user?.is_admin) return null;
  const key="wp.review."+user.id+"."+data.invite;
  try { if (localStorage.getItem(key)) return null; } catch {}
  function dismiss() {
    try { localStorage.setItem(key,"1"); } catch {}
    setClosed(true);
  }
  return <aside className="flex flex-wrap items-center gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4" data-testid="review-invite">
    <MessageSquareText className="h-5 w-5 text-orange-600"/>
    <div className="min-w-0 flex-1 basis-52 text-sm"><strong>{t("invite")}</strong><p>{t("ask")}</p></div>
    <Link to="/avis#donner" onClick={dismiss} className="wp-review-action rounded-xl bg-orange-700 px-4 py-3 text-sm font-bold text-white">{t(data.item?"edit":"write")}</Link>
    <button type="button" className="grid h-11 w-11 place-items-center" aria-label={t("close")} onClick={dismiss}><X className="h-4 w-4"/></button>
  </aside>;
}

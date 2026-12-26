import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Star, ArrowLeft, ChevronLeft, ChevronRight, MessageSquareText, Zap } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/components/AppLayout";
import { ReviewCard, Summary, useReviews, useMyReview } from "@/components/reviews/Reviews";
import { reviewCopy } from "@/components/reviews/copy";
import { PAYMENT_COUNTRIES } from "@/lib/paymentRegion";
import api from "@/lib/api";
import { useBlogSeo } from "@/lib/blogSeo";

const field="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-normal text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100";
const primary="wp-review-action inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-700 px-5 py-3 text-sm font-bold text-white hover:bg-orange-800 disabled:opacity-60";
const secondary="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold disabled:opacity-50";
const blank={alias:"",country:"",scores:{},rating:0,text:""};

function Stars({title,value,onChange,required=false}) {
  const [hover,setHover]=useState(0);
  return <fieldset className="min-w-0">
    <legend className="text-sm font-bold">{title}{required?" *":""}</legend>
    <div className="flex items-center" onMouseLeave={()=>setHover(0)}>
      {[1,2,3,4,5].map(n=><button type="button" key={n} aria-label={title+" "+n+"/5"} aria-pressed={value===n}
        className="grid h-11 w-11 max-w-[20%] place-items-center rounded-lg focus-visible:ring-2 focus-visible:ring-orange-500"
        onMouseEnter={()=>setHover(n)} onClick={()=>onChange(!required && n===value?0:n)}>
        <Star className={"h-7 w-7 motion-safe:transition-transform motion-safe:hover:scale-110 "+(n<=(hover||value)?"fill-amber-400 text-amber-500":"text-slate-300")}/>
      </button>)}
      <span className="ms-2 text-sm font-bold tabular-nums">{value?value+"/5":""}</span>
    </div>
  </fieldset>;
}

function Editor({mine,t,language,onChange}) {
  const old=mine.item;
  const [form,setForm]=useState(()=>old?Object.fromEntries(Object.keys(blank).map(k=>[k,old[k]])):blank);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const change=(key,value)=>setForm(f=>({...f,[key]:value}));
  const countryNames=typeof Intl.DisplayNames==="function"?new Intl.DisplayNames([language],{type:"region"}):null;
  const options=PAYMENT_COUNTRIES.map(c=>[c,countryNames?.of(c)||c]).sort((a,b)=>a[1].localeCompare(b[1],language));
  async function submit(remove=false) {
    if (busy || (remove && !window.confirm(t("confirm")))) return;
    if (!remove && (!form.rating || form.text.trim().length<10 || form.alias.trim().length<2)) return setError("invalid");
    setBusy(true);
    setError("");
    try {
      if (remove) await api.delete("/reviews/mine",{timeout:12000});
      else await api.put("/reviews/mine",form,{timeout:12000});
      await onChange(remove?"deleted":"success");
    } catch (e) {setError(e.response?.status===422?"invalid":"failed");}
    finally {setBusy(false);}
  }
  return <form className="space-y-4" onSubmit={e=>{e.preventDefault();submit();}} data-testid="review-form">
    <h2 className="font-heading text-xl font-bold">{t(old?"edit":"write")}</h2>
    {old?.hidden ? <p>{t("hidden")} · {t(old.reason)}</p> : <>
      <Stars title={t("overall")} required value={form.rating} onChange={v=>change("rating",v)}/>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
        <label className="text-sm font-bold">{t("alias")} *
          <input required minLength={2} maxLength={30} autoComplete="off" className={field} value={form.alias} onChange={e=>change("alias",e.target.value)}/>
        </label>
        <label className="text-sm font-bold">{t("country")}
          <select className={field} value={form.country} onChange={e=>change("country",e.target.value)}>
            <option value="">—</option>{options.map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm font-bold">{t("comment")} *
        <textarea required minLength={10} maxLength={800} rows={4} value={form.text} onChange={e=>change("text",e.target.value)} className={field} placeholder={t("ask")}/>
        <span className="block text-end text-xs font-normal text-slate-500">{form.text.length}/800 · min. 10</span>
      </label>
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer text-sm font-semibold">{t("detail")}</summary>
        <div className="mt-4 space-y-3">{["analysis","ease","speed","value","support"].map(k=><Stars key={k} title={t(k)} value={form.scores[k]} onChange={v=>{
          const next={...form.scores};
          if (v) next[k]=v; else delete next[k];
          change("scores",next);
        }}/>)}</div>
      </details>
      <p className="text-xs leading-5 text-slate-600">{t("notice")} {t("translationNotice")}</p>
      <button type="submit" className={primary+" w-full"} disabled={busy}>{busy?"…":t(old?"save":"publish")}</button>
    </>}
    {old && <button type="button" className="min-h-11 text-sm font-semibold text-rose-700" disabled={busy} onClick={()=>submit(true)}>{t("remove")}</button>}
    {error && <p role="alert" className="text-sm text-rose-700">{t(error)}</p>}
  </form>;
}

function Report({id,t}) {
  const [status,setStatus]=useState("");
  return <button type="button" className="self-start py-2 text-xs text-slate-500 underline" disabled={status==="reported" || status==="busy"}
    onClick={async()=>{
      setStatus("busy");
      try { await api.post("/reviews/"+id+"/report",{}, {timeout:10000});setStatus("reported"); }
      catch { setStatus("failed"); }
    }}>{status==="busy"?"…":t(status||"report")}</button>;
}

export default function ReviewsPage() {
  const {language}=useLanguage();
  const t=reviewCopy(language);
  const {user,loading}=useAuth();
  const client=useQueryClient();
  const [page,setPage]=useState(1);
  const [message,setMessage]=useState("");
  const list=useReviews(page);
  const mine=useMyReview(user?.id,!user?.is_admin && !loading);
  useBlogSeo({
    title: t("title")+" · WinPulse",
    description: t("heading")+". "+t("ask"),
    canonical:"https://www.wnpulse.com/avis"
  });
  useEffect(()=>{
    if (window.location.hash==="#donner") document.getElementById("donner")?.scrollIntoView();
  },[loading,mine.isSuccess,list.isSuccess]);
  async function onChange(result) {
    setMessage(result);
    setPage(1);
    await client.invalidateQueries({queryKey:["reviews"]});
    document.getElementById("donner")?.scrollIntoView({block:"start"});
  }
  const retry=q=><button type="button" className={secondary} onClick={()=>q.refetch()}>{t("retry")}</button>;
  return <main className="wp-premium min-h-screen bg-slate-50 pb-20 text-slate-900">
    <div className="wp-review-banner">
      <div className="mx-auto max-w-6xl px-4 pb-10 pt-5 sm:px-7">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2 font-heading text-xl font-bold"><span className="rounded-xl wp-gradient-warm p-2"><Zap className="h-5 w-5" fill="white"/></span>WinPulse</Link>
          <Link className="flex min-h-11 items-center gap-2 text-sm font-semibold" to={user?"/app":"/"}><ArrowLeft className="h-4 w-4 rtl:rotate-180"/>{t("home")}</Link>
        </div>
        <div className="mt-10 flex flex-wrap items-end justify-between gap-6">
          <div><h1 className="font-heading text-4xl font-extrabold tracking-tight sm:text-5xl">{t("title")}</h1>
            <p className="mt-3 text-base opacity-85">{t("heading")}</p></div>
          <div className="flex flex-wrap items-center gap-4">
            <Summary data={list.data}/>
            {user && !user.is_admin && list.data?.count>0 && <a className="flex min-h-11 items-center gap-2 rounded-xl border border-white/40 px-4 text-sm font-bold" href="#donner">
              {t(mine.data?.item?"edit":"write")}
            </a>}
          </div>
        </div>
      </div>
    </div>
    <div className="mx-auto grid max-w-6xl items-start gap-6 px-4 py-6 sm:px-7 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]">
      <aside className={`min-w-0 space-y-4 lg:col-start-2 lg:row-start-1 ${user && list.data?.count>0?"order-2":""}`} id="donner">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          {message && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{t(message)}</p>}
          {loading?"…":!user?<><p className="mb-4 font-semibold">{t("invite")}</p><Link className={primary} to="/login?next=avis">{t("login")}</Link></>
            :user.is_admin?<Link className={primary} to="/app/admin?tab=reviews">Administration</Link>
            :mine.isError?retry(mine):mine.data?<Editor key={user.id+(mine.data.item?.updated_at||"")} mine={mine.data} t={t} language={language} onChange={onChange}/>:"…"}
        </div>
        <details className="rounded-2xl border bg-white p-4 text-sm leading-6">
          <summary className="cursor-pointer font-bold">{t("rules")}</summary>
          <p className="mt-3 text-slate-600">{t("policy")} {t("translationNotice")}</p>
          <a className="text-orange-700 underline" href="mailto:contact@wnpulse.com">contact@wnpulse.com</a>
        </details>
      </aside>
      <section className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
        {list.isError?retry(list):!list.data?<p role="status">…</p>:list.data.count===0?
          <div className="rounded-2xl border bg-white px-6 py-10 text-center">
            <MessageSquareText className="mx-auto mb-4 h-10 w-10 text-orange-500"/>
            <h2 className="text-lg font-bold">{t("empty")}</h2><p className="mt-2 text-sm text-slate-600">{t("ask")}</p>
          </div>:<>
          <h2 className="font-heading text-lg font-bold">{t("latest")}</h2>
          {list.data.items.map(item=><ReviewCard key={item.id} item={item}>
            {user && !user.is_admin && mine.data && mine.data.item?.id!==item.id && <Report id={item.id} t={t}/>}
          </ReviewCard>)}
          {(list.data.count>10 || page>1) && <div className="flex items-center justify-between">
            <button type="button" className={secondary} disabled={page<=1} onClick={()=>setPage(page-1)} aria-label={String(page-1)}><ChevronLeft/></button>
            {page} / {Math.ceil(list.data.count/10)}
            <button type="button" className={secondary} disabled={page*10>=list.data.count} onClick={()=>setPage(page+1)} aria-label={String(page+1)}><ChevronRight/></button>
          </div>}
        </>}
      </section>
    </div>
  </main>;
}

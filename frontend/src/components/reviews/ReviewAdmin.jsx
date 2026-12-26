import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import api from "@/lib/api";
import { useLanguage } from "@/components/AppLayout";
import { ReviewCard, Summary } from "./Reviews";
import { reviewCopy } from "./copy";

const button="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-bold hover:border-orange-500 disabled:opacity-50";
function Moderate({item}) {
  const {language}=useLanguage();
  const t=reviewCopy(language);
  const [reply,setReply]=useState(item.reply||"");
  const [reason,setReason]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const client=useQueryClient();
  async function act(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post("/admin/reviews/"+item.id,{
        action,version:item.updated_at,
        ...(action==="reply"?{reply}:{}),...(action==="hide"?{reason}:{})
      },{timeout:10000});
      await client.invalidateQueries({queryKey:["reviews"]});
    } catch (e) {
      setError(e.response?.status===409?"Avis modifié. Actualise la liste.":t("failed"));
    } finally {setBusy(false);}
  }
  return <ReviewCard item={item}>
    {item.hidden && <strong className="text-sm text-rose-700">{t("hidden")} · {t(item.reason)}</strong>}
    <fieldset disabled={busy} className="space-y-3 border-t pt-3">
      {item.reports>0 && <div className="flex flex-wrap items-center gap-2 text-sm"><b>{item.reports} signalement(s)</b><button className={button} onClick={()=>act("dismiss")}>Classer sans suite</button></div>}
      <label className="block text-sm font-semibold">Réponse publique
        <textarea maxLength={500} className="mt-1 w-full rounded-xl border bg-white p-3 font-normal" rows={2} value={reply} onChange={e=>setReply(e.target.value)}/>
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={reply.trim()===(item.reply||"")} onClick={()=>act("reply")}>{reply.trim()?"Publier la réponse":"Retirer la réponse"}</button>
        {!item.hidden && <button className={button} onClick={()=>act(item.featured?"unfeature":"feature")}>{item.featured?"Retirer de la sélection":"Mettre en avant"}</button>}
      </div>
      {item.hidden?<button className={button} onClick={()=>act("restore")}>Rétablir l’avis</button>:<div className="flex flex-wrap gap-2">
        <select className={button+" max-w-full bg-white"} value={reason} aria-label="Motif de modération" onChange={e=>setReason(e.target.value)}>
          <option value="">Motif de modération</option>
          {["spam","privacy","abuse","unrelated"].map(k=><option key={k} value={k}>{t(k)}</option>)}
        </select>
        <button className={button+" text-rose-700"} disabled={!reason} onClick={()=>act("hide")}>Masquer</button>
      </div>}
      {error && <p role="alert" className="text-rose-700">{error}</p>}
    </fieldset>
  </ReviewCard>;
}

function period(rows,offset) {
  const now=new Date();
  const day=n=>new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-n)).toISOString().slice(0,10);
  const recent=rows.filter(row=>row._id>=day(offset+29) && row._id<=day(offset));
  const n=recent.reduce((a,r)=>a+r.count,0);
  return n?(recent.reduce((a,r)=>a+r.total,0)/n).toFixed(2)+" / 5 · "+n+" avis":"—";
}

export default function ReviewAdmin() {
  const {user}=useAuth();
  const [page,setPage]=useState(1);
  const [flagged,setFlagged]=useState(false);
  const {data,isError,refetch}=useQuery({queryKey:["reviews","admin",user.id,page,flagged],
    queryFn:async({signal})=>(await api.get("/admin/reviews",{params:{page,flagged},signal,timeout:12000})).data,
    retry:1,staleTime:0,refetchInterval:60000,gcTime:0});
  return <section className="space-y-4">
    <div className="rounded-2xl border bg-white p-5">
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-bold">Avis clients</h2>
        <Summary data={data?.published}/>
        <button className={button} onClick={()=>refetch()}>Actualiser</button>
      </div>
      {data && <div className="my-4 grid gap-2 text-sm sm:grid-cols-2">
        <p>30 derniers jours · <strong>{period(data.daily,0)}</strong></p><p>30 jours précédents · <strong>{period(data.daily,30)}</strong></p>
      </div>}
      <p className="mb-3 text-sm text-slate-600">Les trois premiers avis de la sélection apparaissent en priorité sur l’accueil. Les critiques respectueuses restent publiques.</p>
      <label className="flex min-h-11 items-center gap-2 text-sm font-bold"><input type="checkbox" checked={flagged} onChange={e=>{setPage(1);setFlagged(e.target.checked);}}/>Avis signalés uniquement</label>
    </div>
    {isError?<p role="alert">Chargement impossible.</p>:!data?<p>Chargement…</p>:<>
      {data.count===0 && <p>Aucun avis.</p>}
      <div className="grid gap-4 xl:grid-cols-2">{data.items.map(item=><Moderate key={item.id+item.updated_at} item={item}/>)}</div>
      {(data.count>10||page>1)&&<div className="flex items-center justify-between"><button className={button} disabled={page<=1} onClick={()=>setPage(page-1)}>Précédent</button><span>{page}</span><button className={button} disabled={page*10>=data.count} onClick={()=>setPage(page+1)}>Suivant</button></div>}
    </>}
  </section>;
}

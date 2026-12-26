import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import api from "@/lib/api";

const path = "/admin/ticket-gallery";
const button = "rounded-xl border border-slate-300 px-3 min-h-11 text-sm font-bold hover:border-orange-500 disabled:opacity-50";
const field = "block w-full rounded-lg border p-2 text-slate-900 bg-white";
const draft = { id:"new", version:"0" };

async function encode(file) {
  if (!file || file.size > 12000000 || !["image/jpeg","image/png","image/webp"].includes(file.type))
    throw new Error("Choisis un fichier JPG, PNG ou WebP de 12 Mo maximum.");
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth*scale);
    canvas.height = Math.round(image.naturalHeight*scale);
    canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
    for (const quality of [.93,.83,.72]) {
      const result = canvas.toDataURL("image/jpeg",quality);
      if (result.length < 1800000 && result.startsWith("data:image/jpeg")) return result;
    }
    throw new Error("La capture reste trop lourde. Recadre-la autour du ticket.");
  } finally { URL.revokeObjectURL(url); }
}

function PrivatePhoto({item}) {
  const [url,setUrl] = useState("");
  useEffect(()=>{
    const controller = new AbortController();
    let preview;
    api.get(path+"/"+item.id+"/"+item.image_id+"/photo",{responseType:"blob",signal:controller.signal})
      .then(({data})=>{
        if (!controller.signal.aborted) {
          preview = URL.createObjectURL(data);
          setUrl(preview);
        }
      }).catch(()=>setUrl(""));
    return ()=>{controller.abort();if(preview) URL.revokeObjectURL(preview);};
  },[item.id,item.image_id]);
  return url ? <img src={url} alt="Capture à contrôler" className="max-w-full mx-auto"/> : <p>Aperçu indisponible</p>;
}

function Editor({item=draft}) {
  const client = useQueryClient();
  const [image,setImage] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [preview,setPreview] = useState(false);
  const fresh = item.id==="new";

  async function act(action, data={}) {
    if (busy) return;
    if (action==="remove" && !window.confirm("Supprimer définitivement la photo et retirer ce ticket de la galerie ?")) return;
    if (action==="publish" && !window.confirm("Je confirme que le ticket est gagnant, que j’ai le droit de le diffuser et qu’aucune donnée privée n’est visible.")) return;
    setBusy(true);
    setError("");
    try {
      await api.post(path+"/"+item.id,{action,version:item.version,checked:true,...data});
      await client.invalidateQueries({queryKey:["ticket-gallery"]});
      setImage("");
      return true;
    } catch (e) {
      const detail = e.response?.data?.detail;
      setError(typeof detail==="string"?detail:"Action impossible. Vérifie la date, la cote et la capture.");
    } finally { setBusy(false); }
  }
  async function choose(e) {
    setImage("");
    setError("");
    const file = e.target.files[0];
    if (!file) return;
    setBusy(true);
    try { setImage(await encode(file)); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const ok = await act("upload",{
      image:image.split(",")[1],date:values.get("date").trim(),
      odds:Number(values.get("odds").replace(",",".")),count:Number(values.get("count")),
    });
    if(ok) form.reset();
  }

  return <article className="rounded-2xl border p-4 space-y-3 min-w-0">
    {!fresh && <>
      <h3 className="font-bold">{item.date || "Sans date"} · {item.count} matchs · Cote {item.odds.toFixed(2).replace(".",",")}</h3>
      <p className="text-sm">{item.published ? (item.featured?"En avant":"Publié") : "Brouillon"} · {item.image_id?"Photo":item.legs?"Retranscription":"Résultat final manquant"}</p>
      {item.legs && <p className="text-sm">{item.legs.map(([a,b,score])=>a+" "+score+" "+b).join(" · ")}</p>}
      {item.image_id && <details onToggle={e=>setPreview(e.currentTarget.open)}>
        <summary className="cursor-pointer font-bold">Examiner la capture</summary>
        {preview && <PrivatePhoto item={item}/>}
      </details>}
      <div className="flex flex-wrap gap-2">
        {item.published ? <>
          <button className={button} disabled={busy} onClick={()=>act("hide")}>Masquer</button>
          <button className={button} disabled={busy} onClick={()=>act(item.featured?"unfeature":"feature")}>
            {item.featured?"Retirer de la une":"Mettre en avant"}
          </button>
        </> : (item.image_id || item.legs) &&
          <button disabled={busy} className={button} onClick={()=>act("publish")}>Publier</button>}
        {item.image_id && <button className={button} disabled={busy} onClick={()=>act("remove")}>Supprimer la photo</button>}
      </div>
    </>}
    <details open={fresh || undefined}>
      <summary className="cursor-pointer font-bold">{fresh?"Nouveau ticket":item.image_id?"Remplacer la photo":"Joindre la capture"}</summary>
      <form className="space-y-3 text-sm mt-4" onSubmit={submit}>
        <input aria-label="Capture du ticket" className="max-w-full" type="file" accept="image/jpeg,image/png,image/webp" required disabled={busy} onChange={choose}/>
        {image && <img alt="Aperçu avant envoi" src={image} className="mx-auto max-w-full"/>}
        <div className="grid gap-3 sm:grid-cols-3">
          <label>Date facultative<input className={field} name="date" placeholder="JJ/MM/AAAA" maxLength={10} defaultValue={item.date}/></label>
          <label>Cote totale<input className={field} name="odds" required inputMode="decimal" readOnly={!!item.legs} defaultValue={item.odds}/></label>
          <label>Matchs<input className={field} name="count" type="number" min="2" max="100" required readOnly={!!item.legs} defaultValue={item.count}/></label>
        </div>
        <label className="block"><input type="checkbox" required/> Résultat gagnant visible, droits de diffusion confirmés, identifiants, codes et coordonnées masqués.</label>
        {!fresh && <p>L’envoi remplace la photo éventuelle et masque la fiche jusqu’à sa republication.</p>}
        <button type="submit" className={button} disabled={busy || !image}>Enregistrer le brouillon</button>
      </form>
    </details>
    {busy && <p role="status">Traitement…</p>}
    {error && <p role="alert" className="text-red-600">{error}</p>}
  </article>;
}

export default function TicketAdmin() {
  const { user } = useAuth();
  const {data,isError,refetch} = useQuery({
    queryKey:["ticket-gallery","admin",user.id], gcTime:0,
    queryFn:async ({signal})=>(await api.get(path,{signal})).data.items,
  });
  return <section className="space-y-4">
    <h2 className="font-bold text-xl">Galerie des combinés</h2>
    <p className="text-sm">Les 40 premiers tickets publiés apparaissent à l’accueil, en commençant par ceux mis en avant. Les photos sont enregistrées en brouillon avant publication.</p>
    <Editor/>
    {isError ? <button className={button} onClick={()=>refetch()}>Réessayer</button> :
      <div className="grid gap-4 lg:grid-cols-2">{data?.map(item=><Editor key={item.id+item.version} item={item}/>)}</div>}
  </section>;
}

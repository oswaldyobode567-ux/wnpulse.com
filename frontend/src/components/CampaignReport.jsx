import {useState} from "react";

export default function CampaignReport({report,titles}) {
  const [channel,setChannel]=useState("fb_analysis");
  const [amount,setAmount]=useState("");
  const [currency,setCurrency]=useState("EUR");
  const row=report.sources[channel];
  const spend=Number(amount.trim().replace(",","."));
  const cost=Number.isFinite(spend) && spend>0 && row?.first_buyers>0 && !report.truncated ?
    new Intl.NumberFormat("fr-FR",{style:"currency",currency}).format(spend/row.first_buyers):"—";
  const ratio=(n,d)=>!report.truncated && n!=null && d>0 ? (n/d).toLocaleString("fr-FR",{style:"percent",maximumFractionDigits:2}):"—";
  const cls="max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900";
  return <section className="mt-5 rounded-2xl border border-slate-200 p-4" data-testid="campaign-report">
    <h3 className="font-bold">Suivi des campagnes · 30 jours</h3>
    <div className="my-3 flex flex-wrap items-end gap-3 text-xs">
      <label>Origine<select className={cls+" mt-1 block"} value={channel} onChange={e=>{setChannel(e.target.value);setAmount("");}}>
        {Object.keys(titles).filter(k=>k!=="direct").map(k=><option key={k} value={k}>{titles[k]}</option>)}
      </select></label>
      <label>Dépense sur la période<input className={cls+" mt-1 block w-36"} value={amount} inputMode="decimal" placeholder="Montant" onChange={e=>setAmount(e.target.value)} /></label>
      <select className={cls} aria-label="Devise" value={currency} onChange={e=>{setCurrency(e.target.value);setAmount("");}}>
        {["EUR","XOF","XAF","USD"].map(c=><option key={c}>{c}</option>)}
      </select>
    </div>
    <code className="break-all text-sm">https://www.wnpulse.com/?via={channel}</code>
    <div className="my-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[["Visites avec paiement",ratio(row?.paid,row?.visits)],["Demandes confirmées",ratio(row?.paid,row?.checkout)],["Nouveaux clients",row?.first_buyers??"—"],["Coût par nouveau client",cost]].map(([label,v])=>
        <div key={label} className="rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-600">{label}</span><strong className="block break-words text-lg tabular-nums">{v}</strong></div>)}
    </div>
    <p className="text-xs leading-5 text-slate-600">La dépense reste dans cet écran. Ce calcul utilise les nouveaux clients attribués aux visites consenties. Les réachats comptent les clients ayant déjà effectué un autre achat confirmé depuis leur premier paiement. Les abonnements encore en cours limitent le recul disponible.</p>
  </section>;
}

import { useVerifiedWins } from "./WinningExamples";
import { winsCopy } from "@/lib/verifiedWins.mjs";
import {useEffect, useState} from "react";
import {Link} from "react-router-dom";
import {ChevronLeft, ChevronRight, Trophy, ArrowRight} from "lucide-react";
import {TeamBadge, badgeUrl, badgeUrls, MediaCredits} from "@/components/MatchCard";
import {useLanguage, usePageLanguage} from "@/components/AppLayout";
import {API} from "@/lib/api";
import {publicRead} from "@/lib/publicRead.mjs";
import "./matchday.css";

const words = {
 fr:["Gagnants d’hier","À venir","Sélection de gagnants","Voir le bilan complet","Aperçu gratuit","Comparer avec Pro","Pro · Plus de matchs, combinés personnalisés et suivi de tes choix.","Forme récente","Victoires","Précédent","Suivant","Aucun gagnant vérifié à afficher.","Voir les rencontres","Les résultats passés ne garantissent aucun gain.","À suivre","Sélection publiée","Matchs joués"],
 en:["Yesterday’s winners","Upcoming","Selected winners","Full results","Free preview","Compare with Pro","Pro · More matches, custom combos and pick tracking.","Recent form","Wins","Previous","Next","No verified winners to show.","View fixtures","Past results do not guarantee returns.","Coming up","Published pick","Games played"],
 es:["Aciertos de ayer","Próximos","Selección de aciertos","Ver todos los resultados","Vista gratuita","Comparar con Pro","Pro · Más partidos, combinadas personalizadas y seguimiento.","Forma reciente","Victorias","Anterior","Siguiente","No hay aciertos verificados.","Ver partidos","Los resultados anteriores no garantizan ganancias.","Próximamente","Pronóstico publicado","Partidos jugados"],
 pt:["Acertos de ontem","A seguir","Seleção de acertos","Ver todos os resultados","Amostra gratuita","Comparar com Pro","Pro · Mais jogos, múltiplas personalizadas e acompanhamento.","Forma recente","Vitórias","Anterior","Seguinte","Sem acertos confirmados.","Ver jogos","Resultados anteriores não garantem ganhos.","A seguir","Prognóstico publicado","Jogos disputados"],
 de:["Treffer von gestern","Demnächst","Ausgewählte Treffer","Alle Ergebnisse","Gratisvorschau","Pro vergleichen","Pro · Mehr Spiele, eigene Kombis und deine Tipps im Blick.","Letzte Spiele","Siege","Zurück","Weiter","Keine bestätigten Treffer vorhanden.","Spiele ansehen","Frühere Ergebnisse garantieren keine Gewinne.","Demnächst","Veröffentlichter Tipp","Spiele"],
 ar:["نجاحات الأمس","القادمة","توقعات ناجحة مختارة","كل النتائج","معاينة مجانية","مقارنة مع Pro","Pro · مباريات أكثر وتجميعات مخصصة ومتابعة اختياراتك.","الأداء الأخير","انتصارات","السابق","التالي","لا توجد توقعات ناجحة مؤكدة للعرض.","عرض المباريات","النتائج السابقة لا تضمن الربح.","قريبًا","التوقع المنشور","المباريات"]
};
function Form({id, w, locale}) {
 const [data,setData]=useState(null);
 useEffect(()=>{
   const c=new AbortController();
   publicRead("/matches/"+encodeURIComponent(id)+"/insights",{base:API,signal:c.signal})
    .then(d=>{if(!c.signal.aborted && d?.status==="ready")setData(d);}).catch(()=>{});
   return ()=>c.abort();
 },[id]);
 const sides = [data?.home?.overall,data?.away?.overall];
 if(!sides.every(s=>Number.isSafeInteger(s?.played)&&s.played>0&&Number.isSafeInteger(s.wins)&&s.wins>=0&&s.wins<=s.played))return null;
 return <div className="md-form" aria-label={w[7]}>
   {sides.map((s,i)=><bdi key={i}>{s.wins.toLocaleString(locale)} / {s.played.toLocaleString(locale)}</bdi>)}
   <small>{w[8]} / {w[16]}</small>
 </div>;
}

export default function Matchday({daily,rows,view,setView,changed,compare,retry,failed,loading}) {
 const {language,locale,t}=useLanguage();
 const {bet}=usePageLanguage();
 const w=words[language] || words.en;
 const [index,select]=useState(0);
 const yesterday = daily?.winners || [];
 const recent = useVerifiedWins(!loading.past && !yesterday.length);
 const wins = yesterday.length ? yesterday : (recent || []);
 const winLabel = recent?.length ? (winsCopy[language] || winsCopy.en)[0] : w[0];
 const past=view==="past" || (!view && wins.length>0);
 const items=past?wins:rows;
 const position=index<items.length?index:0;
 const row=items[position];
 const open=key=>{select(0);setView(key);};
 const step=inc=>{select((position+items.length+inc)%items.length);changed();};
 const busy=past?loading.past:loading.next;
 const error=past?failed.past:failed.next;
 const free=!past&&row?.free_daily_pick===true&&!row?.locked;
 const published=past||free;
 const time=row?.start_time||row?.commence_time;
 const probability=free?row.estimated_win_probability:null;
 const displayPick=published && row && ([row.home_team,row.away_team].includes(row.pick)?row.pick:bet(row.pick));
 const date=time&&new Date(time);
 return <section className="md-showcase" id="picks-du-jour" data-testid="matchday">
   <div className="md-switch">
    {[true,false].map(flag=><button type="button" key={String(flag)} aria-pressed={past===flag} onClick={()=>open(flag?"past":"next")}>{flag&&<Trophy size={15}/>}{flag ? winLabel : w[1]}</button>)}
   </div>
   <div className="md-stage" aria-live="polite">
    {row ? <article key={(past?"w":"p")+(row.id||row.match_id)} id={free?"wp-free-sample":undefined}>
      <div className="md-caption"><span>{past?w[2]:free?w[4]:"Pro"} · {row.sport_title || row.league || t("Pronostic")}</span>
        <time dateTime={time}>{new Intl.DateTimeFormat(locale,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(date)}</time>
      </div>
      <div className="md-duel">
        {["home","away"].map(side=><div key={side}><TeamBadge name={row[side+"_team"]} src={badgeUrl(row,side)} fallbackSrcs={badgeUrls(row,side)} size="large" sport={row.sport_key} kind={row[side+"_media"]?.kind}/><bdi>{row[side+"_team"]}</bdi></div>)}
        <strong dir="ltr">{past?row.final_score:"VS"}</strong>
      </div>
      {free&&<Form key={row.match_id} id={row.match_id} w={w} locale={locale}/>}
      <div className="md-slip" data-winning={past}>
       <div><small>{past?"✓ "+t("Gagné"):free?w[15]:"Pro"}</small><bdi>{published?displayPick:t("Analyse réservée Pro")}</bdi></div>
       {published&&Number(row.pick_odds)>1&&<div><small>{t("Cote publiée")}</small><bdi>{Number(row.pick_odds).toLocaleString(locale,{minimumFractionDigits:2,maximumFractionDigits:2})}</bdi></div>}
      </div>
      {Number.isFinite(probability)&&probability>=0&&probability<=100&&<p>{t("Probabilité estimée")} · {probability.toLocaleString(locale)} %</p>}
      <MediaCredits match={row}/>
    </article> : <div className="md-empty" role="status">
      <p>{busy?t("Chargement…"):error?t(past?"Le bilan d’hier n’est pas disponible pour le moment.":"Les analyses ne sont pas disponibles pour le moment."):past?w[11]:t("Les analyses du jour arrivent prochainement.")}</p>
      {!busy&&<button type="button" onClick={()=>retry(past)}>{t("Réessayer")}</button>}
    </div>}
   </div>
   {items.length>1&&<div className="md-arrows">
     <button type="button" aria-label={w[9]} onClick={()=>step(-1)}><ChevronLeft size={18}/></button>
     <span dir="ltr">{position+1} / {items.length}</span>
     <button type="button" aria-label={w[10]} onClick={()=>step(1)}><ChevronRight size={18}/></button>
   </div>}
   <div className="md-context"><Link to="/resultats">{(winsCopy[language] || winsCopy.en)[3]} ↗</Link><p>{past?w[13]:t("Les indices d’analyse ne garantissent aucun résultat.")}</p></div>
   <div className="md-offer"><p>{w[6]}</p><button type="button" onClick={compare} data-testid="sample-pro">{w[5]} <ArrowRight size={16}/></button></div>
 </section>;
}

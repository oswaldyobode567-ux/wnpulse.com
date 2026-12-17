import { Link } from "react-router-dom";
import { Target, Layers, SlidersHorizontal, Radio, TrendingUp, BookOpen, Users, BarChart3, Bookmark, Sparkles } from "lucide-react";
import { usePageLanguage } from "@/components/AppLayout";

const COPY={
 fr:["Pronostics","Top pronostics","Combinés du jour","Personnaliser","Créer un combiné","Value bets","Montante","Scores","Actualités","Communauté","Performances"],
 en:["Predictions","Top picks","Today's combos","Personalize","Build a combo","Value bets","Progression","Scores","News","Community","Performance"],
 es:["Pronósticos","Pronósticos destacados","Combinadas del día","Personalizar","Crear combinada","Value bets","Progresión","Marcadores","Noticias","Comunidad","Rendimiento"],
 pt:["Prognósticos","Melhores palpites","Combinadas do dia","Personalizar","Criar combinada","Value bets","Progressão","Resultados","Notícias","Comunidade","Desempenho"],
 de:["Tipps","Top-Tipps","Tageskombis","Personalisieren","Kombi erstellen","Value Bets","Progression","Spielstände","Nachrichten","Community","Bilanz"],
 ar:["التوقعات","أفضل التوقعات","تجميعات اليوم","تخصيص","إنشاء تجميعة","رهانات القيمة","التدرج","النتائج","الأخبار","المجتمع","الأداء"]
};
const ITEMS=[
 ["predictions","/app",Target],["top","/app/top",Sparkles],["combos","/app/combines/recommandations",Layers],
 ["personal","/app/combines/personnaliser",SlidersHorizontal],["builder","/app/builder",Bookmark],
 ["value","/app/value-bets",TrendingUp],["progression","/app/montante",TrendingUp],["scores","/app/live",Radio],
 ["news","/app/explorer?tab=news",BookOpen],["community","/app/explorer?tab=community",Users],["performance","/app/explorer?tab=performance",BarChart3]
];
export default function SportsQuickNav({active="predictions",compact=false}){
 const i18n=usePageLanguage(), labels=COPY[i18n.language]||COPY.en;
 const sections={
  fr:["Outils","Centre sportif","Vue d’ensemble"],en:["Tools","Sports centre","Overview"],
  es:["Herramientas","Centro deportivo","Resumen"],pt:["Ferramentas","Centro desportivo","Visão geral"],
  de:["Werkzeuge","Sportzentrum","Übersicht"],ar:["الأدوات","المركز الرياضي","نظرة عامة"]
 }[i18n.language] || ["Tools","Sports centre","Overview"];
 const tools=active==="tools";
 const entries=ITEMS.filter(([key])=>(compact?["predictions","combos","scores","news"]:["top","news","community","performance"]).includes(key));
 const tabs=<nav aria-label={i18n.t("Navigation sportive")} className="flex flex-wrap gap-1 border-b border-slate-200">
  {[[sections[0],"/app/explorer",tools],[sections[1],"/app/explorer?tab=news",!tools]].map(([label,to,current])=>
   <Link key={to} to={to} aria-current={current?"page":undefined} className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-bold ${current?"border-orange-600 text-orange-700":"border-transparent text-slate-600 hover:text-orange-700"}`}>{label}</Link>)}
 </nav>;
 if(tools)return tabs;
 return <div className="space-y-3">{!compact && tabs}{renderLinks()}</div>;
 function renderLinks(){
 return <nav aria-label={i18n.t("Navigation sportive")} data-testid="sports-direct-navigation" className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5">
  {entries.map(([key,to,Icon])=><Link key={key} to={to} aria-current={key===active?"page":undefined} className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold sm:text-sm ${key===active?"bg-orange-600 text-white":"text-slate-700 hover:bg-orange-50 hover:text-orange-700"}`} data-testid={`sports-direct-${key}`}><Icon size={16} aria-hidden="true"/>{labels[ITEMS.findIndex(item=>item[0]===key)]}</Link>)}
  {!compact && <Link className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-sm font-bold text-slate-700 hover:text-orange-700" to="/app/vue-ensemble">{sections[2]}</Link>}
 </nav>
 }
}

import { useLanguage } from "@/components/AppLayout";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { MessageCircle, X, ChevronRight, Sparkles, Send } from "lucide-react";

import { SUPPORT_PHONE as WHATSAPP_NUMBER } from "@/lib/wero.mjs";
const COPY = {
  "fr": {
    "open": "Ouvrir le chat WhatsApp",
    "help": "Besoin d’aide ?",
    "name": "Assistance WinPulse",
    "info": "Questions fréquentes",
    "close": "Fermer",
    "intro": "Bonjour 👋 Choisis une question ou écris-nous directement sur WhatsApp.",
    "back": "Toutes les questions",
    "chat": "Discuter sur WhatsApp",
    "hours": "Tous les jours de 7 h à 23 h",
    "message": "Bonjour WinPulse, j’ai une question.",
    "payment": "Bonjour, je souhaite vérifier mon paiement WinPulse.",
    "remove": "Bonjour, je souhaite supprimer mon compte WinPulse.",
    "plans": "Comment payer mon abonnement ?",
    "plansAnswer": "Consulte la page Abonnement pour voir le tarif de ton pays et les moyens de paiement disponibles. Si le paiement est désactivé, tu peux continuer à utiliser l’offre gratuite.",
    "plansLink": "Voir les abonnements",
    "activation": "Quand mon accès Pro sera-t-il activé ?",
    "activationAnswer": "L’activation dépend de la confirmation du paiement. Si ton accès reste bloqué après confirmation, contacte le support avec ta référence de paiement.",
    "activationLink": "Vérifier mon paiement",
    "record": "Comment vérifier les résultats ?",
    "recordAnswer": "Le bilan officiel suit le premier choix publié avant chaque match. Le taux de réussite est calculé à partir des choix gagnés et perdus. Les alternatives sont hors bilan. Les résultats passés ne garantissent aucun gain.",
    "recordLink": "Voir le bilan officiel",
    "compare": "Que comprend l’offre Pro ?",
    "compareAnswer": "L’offre gratuite permet de découvrir des sélections et le bilan public. Pro élargit l’accès aux pronostics, aux analyses et aux outils de combinés.",
    "compareLink": "Comparer les offres",
    "refund": "Quelles sont les conditions de remboursement ?",
    "refundAnswer": "Consulte les conditions de vente avant de souscrire. Pour une demande concernant ton abonnement, contacte le support.",
    "refundLink": "Lire les conditions de vente",
    "referral": "Comment parrainer mes amis ?",
    "referralAnswer": "Ouvre la page Parrainage pour retrouver ton code, le partager avec tes amis et suivre tes récompenses.",
    "referralLink": "Voir mon code",
    "sports": "Quels sports sont couverts ?",
    "sportsAnswer": "Les rencontres disponibles varient selon le calendrier. Utilise les filtres par sport pour voir les matchs du jour.",
    "sportsLink": "Voir les matchs",
    "age": "Qui peut utiliser WinPulse ?",
    "ageAnswer": "WinPulse est réservé aux personnes de 18 ans et plus. Le site propose des analyses sportives et ne prend aucun pari.",
    "ageLink": "Lire les conditions",
    "delete": "Comment supprimer mon compte ?",
    "deleteAnswer": "Envoie ta demande à contact@wnpulse.com ou contacte le support sur WhatsApp.",
    "deleteLink": "Contacter le support",
    "login": "Comment me connecter sans WhatsApp ?",
    "loginAnswer": "Utilise ton adresse e-mail et ton mot de passe. Le numéro WhatsApp est facultatif. En cas d’oubli, demande un lien de réinitialisation.",
    "loginLink": "Mot de passe oublié"
  },
  "en": {
    "open": "Open WhatsApp chat",
    "help": "Need help?",
    "name": "WinPulse support",
    "info": "Frequently asked questions",
    "close": "Close",
    "intro": "Hi 👋 Choose a question or message us on WhatsApp.",
    "back": "All questions",
    "chat": "Chat on WhatsApp",
    "hours": "Every day from 7 am to 11 pm",
    "message": "Hello WinPulse, I have a question.",
    "payment": "Hi, please check my WinPulse payment.",
    "remove": "Hi, I’d like to delete my WinPulse account.",
    "plans": "How do I pay for my subscription?",
    "plansAnswer": "Check the subscription page for prices and payment options in your country. If payments are disabled, you can still use the free plan.",
    "plansLink": "View subscriptions",
    "activation": "When will Pro access start?",
    "activationAnswer": "Access depends on payment confirmation. If you still cannot access Pro after confirmation, contact support with your payment reference.",
    "activationLink": "Check my payment",
    "record": "How can I check the results?",
    "recordAnswer": "The official record tracks the first pick published before each match. Win rate counts wins and losses. Alternatives are excluded. Past results do not guarantee winnings.",
    "recordLink": "View official record",
    "compare": "What does Pro include?",
    "compareAnswer": "The free plan includes sample picks and public results. Pro gives wider access to predictions, analysis and accumulator tools.",
    "compareLink": "Compare plans",
    "refund": "What are the refund terms?",
    "refundAnswer": "Read the terms of sale before subscribing. Contact support with questions about your subscription.",
    "refundLink": "Read terms of sale",
    "referral": "How can I refer friends?",
    "referralAnswer": "Open Referrals to find your code, share it with friends and track rewards.",
    "referralLink": "View my code",
    "sports": "Which sports are covered?",
    "sportsAnswer": "Available events vary by schedule. Use the sport filters to see today’s matches.",
    "sportsLink": "View matches",
    "age": "Who can use WinPulse?",
    "ageAnswer": "WinPulse is for adults aged 18 and over. It provides sports analysis and does not accept bets.",
    "ageLink": "Read terms",
    "delete": "How do I delete my account?",
    "deleteAnswer": "Email contact@wnpulse.com or contact support on WhatsApp.",
    "deleteLink": "Contact support",
    "login": "How do I sign in without WhatsApp?",
    "loginAnswer": "Use your email and password. A WhatsApp number is optional. If you forgot your password, request a reset link.",
    "loginLink": "Forgot password"
  },
  "es": {
    "open": "Abrir el chat de WhatsApp",
    "help": "¿Necesitas ayuda?",
    "name": "Soporte de WinPulse",
    "info": "Preguntas frecuentes",
    "close": "Cerrar",
    "intro": "Hola 👋 Elige una pregunta o escríbenos por WhatsApp.",
    "back": "Todas las preguntas",
    "chat": "Chatear por WhatsApp",
    "hours": "Todos los días de 7 a 23 h",
    "message": "Hola WinPulse, tengo una pregunta.",
    "payment": "Hola, quisiera verificar mi pago de WinPulse.",
    "remove": "Hola, quiero eliminar mi cuenta de WinPulse.",
    "plans": "¿Cómo pago mi suscripción?",
    "plansAnswer": "Consulta el precio y los métodos de pago de tu país en Suscripción. Si los pagos están desactivados, puedes seguir usando el plan gratuito.",
    "plansLink": "Ver suscripciones",
    "activation": "¿Cuándo se activa mi acceso Pro?",
    "activationAnswer": "El acceso depende de la confirmación del pago. Si sigue bloqueado, contacta con soporte con tu referencia de pago.",
    "activationLink": "Verificar mi pago",
    "record": "¿Cómo consulto los resultados?",
    "recordAnswer": "El balance oficial sigue el primer pronóstico publicado antes de cada partido. La tasa de aciertos cuenta aciertos y fallos. Las alternativas quedan fuera. Los resultados pasados no garantizan ganancias.",
    "recordLink": "Ver balance oficial",
    "compare": "¿Qué incluye Pro?",
    "compareAnswer": "El plan gratuito incluye una selección de pronósticos y el balance público. Pro amplía el acceso a pronósticos, análisis y herramientas de combinadas.",
    "compareLink": "Comparar planes",
    "refund": "¿Cuáles son las condiciones de reembolso?",
    "refundAnswer": "Consulta las condiciones de venta antes de suscribirte. Contacta con soporte para consultas sobre tu suscripción.",
    "refundLink": "Ver condiciones de venta",
    "referral": "¿Cómo invito a mis amigos?",
    "referralAnswer": "Abre la sección de referidos para ver tu código, compartirlo y consultar tus recompensas.",
    "referralLink": "Ver mi código",
    "sports": "¿Qué deportes están disponibles?",
    "sportsAnswer": "Los partidos dependen del calendario. Usa los filtros por deporte para ver los de hoy.",
    "sportsLink": "Ver partidos",
    "age": "¿Quién puede usar WinPulse?",
    "ageAnswer": "WinPulse es para mayores de 18 años. Ofrece análisis deportivos y no acepta apuestas.",
    "ageLink": "Leer condiciones",
    "delete": "¿Cómo elimino mi cuenta?",
    "deleteAnswer": "Envía tu solicitud a contact@wnpulse.com o contacta con soporte por WhatsApp.",
    "deleteLink": "Contactar con soporte",
    "login": "¿Cómo inicio sesión sin WhatsApp?",
    "loginAnswer": "Usa tu correo y contraseña. El número de WhatsApp es opcional. Si olvidaste tu contraseña, solicita un enlace de recuperación.",
    "loginLink": "Olvidé mi contraseña"
  },
  "pt": {
    "open": "Abrir conversa no WhatsApp",
    "help": "Precisas de ajuda?",
    "name": "Apoio WinPulse",
    "info": "Perguntas frequentes",
    "close": "Fechar",
    "intro": "Olá 👋 Escolhe uma pergunta ou escreve-nos pelo WhatsApp.",
    "back": "Todas as perguntas",
    "chat": "Conversar no WhatsApp",
    "hours": "Todos os dias das 7 às 23 h",
    "message": "Olá WinPulse, tenho uma pergunta.",
    "payment": "Olá, gostaria de verificar o meu pagamento WinPulse.",
    "remove": "Olá, quero eliminar a minha conta WinPulse.",
    "plans": "Como pago a assinatura?",
    "plansAnswer": "Consulta o preço e as opções de pagamento do teu país na página de assinatura. Se os pagamentos estiverem desativados, podes continuar no plano gratuito.",
    "plansLink": "Ver assinaturas",
    "activation": "Quando é ativado o acesso Pro?",
    "activationAnswer": "O acesso depende da confirmação do pagamento. Se continuar bloqueado, contacta o apoio com a referência do pagamento.",
    "activationLink": "Verificar o pagamento",
    "record": "Como verifico os resultados?",
    "recordAnswer": "O balanço oficial considera a primeira seleção publicada antes de cada jogo. A taxa de acerto usa vitórias e derrotas. As alternativas ficam de fora. Resultados anteriores não garantem ganhos.",
    "recordLink": "Ver balanço oficial",
    "compare": "O que inclui o Pro?",
    "compareAnswer": "O plano gratuito inclui algumas seleções e resultados públicos. O Pro dá mais acesso a prognósticos, análises e ferramentas de múltiplas.",
    "compareLink": "Comparar planos",
    "refund": "Quais são as condições de reembolso?",
    "refundAnswer": "Consulta as condições de venda antes de subscrever. Contacta o apoio se tiveres dúvidas sobre a assinatura.",
    "refundLink": "Ler condições de venda",
    "referral": "Como convido amigos?",
    "referralAnswer": "Abre a página de recomendações para veres o código, partilhares com amigos e acompanhares as recompensas.",
    "referralLink": "Ver o meu código",
    "sports": "Que desportos estão disponíveis?",
    "sportsAnswer": "Os jogos dependem do calendário. Usa os filtros por desporto para ver os jogos de hoje.",
    "sportsLink": "Ver jogos",
    "age": "Quem pode usar a WinPulse?",
    "ageAnswer": "A WinPulse destina-se a pessoas com pelo menos 18 anos. Disponibiliza análises desportivas e não aceita apostas.",
    "ageLink": "Ler condições",
    "delete": "Como elimino a minha conta?",
    "deleteAnswer": "Envia o pedido para contact@wnpulse.com ou contacta o apoio pelo WhatsApp.",
    "deleteLink": "Contactar o apoio",
    "login": "Como inicio sessão sem WhatsApp?",
    "loginAnswer": "Usa o teu e-mail e palavra-passe. O número WhatsApp é opcional. Se esqueceste a palavra-passe, pede uma ligação de recuperação.",
    "loginLink": "Esqueci a palavra-passe"
  },
  "de": {
    "open": "WhatsApp-Chat öffnen",
    "help": "Brauchst du Hilfe?",
    "name": "WinPulse-Support",
    "info": "Häufige Fragen",
    "close": "Schließen",
    "intro": "Hallo 👋 Wähle eine Frage oder schreib uns auf WhatsApp.",
    "back": "Alle Fragen",
    "chat": "Auf WhatsApp schreiben",
    "hours": "Täglich von 7 bis 23 Uhr",
    "message": "Hallo WinPulse, ich habe eine Frage.",
    "payment": "Hallo, bitte prüft meine WinPulse-Zahlung.",
    "remove": "Hallo, ich möchte mein WinPulse-Konto löschen.",
    "plans": "Wie bezahle ich mein Abo?",
    "plansAnswer": "Auf der Abo-Seite findest du Preise und Zahlungsarten für dein Land. Sind Zahlungen deaktiviert, kannst du das kostenlose Angebot weiter nutzen.",
    "plansLink": "Abos ansehen",
    "activation": "Wann wird Pro freigeschaltet?",
    "activationAnswer": "Der Zugang wird nach Zahlungsbestätigung freigeschaltet. Falls er gesperrt bleibt, sende dem Support deine Zahlungsreferenz.",
    "activationLink": "Zahlung prüfen",
    "record": "Wie prüfe ich die Ergebnisse?",
    "recordAnswer": "Die offizielle Bilanz zählt den ersten vor Spielbeginn veröffentlichten Tipp. Die Trefferquote berücksichtigt Siege und Niederlagen. Alternativen zählen nicht mit. Frühere Ergebnisse garantieren keine Gewinne.",
    "recordLink": "Offizielle Bilanz ansehen",
    "compare": "Was bietet Pro?",
    "compareAnswer": "Kostenlos siehst du ausgewählte Tipps und die öffentliche Bilanz. Pro erweitert den Zugang zu Tipps, Analysen und Kombiwerkzeugen.",
    "compareLink": "Angebote vergleichen",
    "refund": "Welche Erstattungsbedingungen gelten?",
    "refundAnswer": "Lies vor dem Abschluss die Verkaufsbedingungen. Bei Fragen zu deinem Abo hilft der Support.",
    "refundLink": "Verkaufsbedingungen lesen",
    "referral": "Wie werbe ich Freunde an?",
    "referralAnswer": "Auf der Empfehlungsseite findest du deinen Code, kannst ihn teilen und deine Prämien verfolgen.",
    "referralLink": "Meinen Code anzeigen",
    "sports": "Welche Sportarten gibt es?",
    "sportsAnswer": "Das Angebot richtet sich nach dem Spielplan. Filtere die heutigen Spiele nach Sportart.",
    "sportsLink": "Spiele ansehen",
    "age": "Wer kann WinPulse nutzen?",
    "ageAnswer": "WinPulse ist ab 18 Jahren. Die Plattform bietet Sportanalysen und nimmt keine Wetten an.",
    "ageLink": "Bedingungen lesen",
    "delete": "Wie lösche ich mein Konto?",
    "deleteAnswer": "Schreibe an contact@wnpulse.com oder kontaktiere den Support über WhatsApp.",
    "deleteLink": "Support kontaktieren",
    "login": "Wie melde ich mich ohne WhatsApp an?",
    "loginAnswer": "Nutze E-Mail und Passwort. Die WhatsApp-Nummer ist freiwillig. Falls du dein Passwort vergessen hast, fordere einen Link zum Zurücksetzen an.",
    "loginLink": "Passwort vergessen"
  },
  "ar": {
    "open": "فتح محادثة واتساب",
    "help": "تحتاج إلى مساعدة؟",
    "name": "دعم WinPulse",
    "info": "الأسئلة الشائعة",
    "close": "إغلاق",
    "intro": "مرحبًا 👋 اختر سؤالًا أو راسلنا مباشرة عبر واتساب.",
    "back": "كل الأسئلة",
    "chat": "الدردشة عبر واتساب",
    "hours": "يوميًا من 7 صباحًا إلى 11 مساءً",
    "message": "مرحبًا WinPulse، لدي سؤال.",
    "payment": "مرحبًا، أود التحقق من دفعتي في WinPulse.",
    "remove": "مرحبًا، أرغب في حذف حسابي على WinPulse.",
    "plans": "كيف أدفع اشتراكي؟",
    "plansAnswer": "راجع صفحة الاشتراك لمعرفة السعر وطرق الدفع المتاحة في بلدك. إذا كان الدفع معطّلًا يمكنك مواصلة استخدام الخطة المجانية.",
    "plansLink": "عرض الاشتراكات",
    "activation": "متى يتم تفعيل اشتراك Pro؟",
    "activationAnswer": "يعتمد التفعيل على تأكيد الدفع. إذا تعذّر الوصول بعد التأكيد، تواصل مع الدعم مع ذكر مرجع الدفع.",
    "activationLink": "التحقق من الدفع",
    "record": "كيف أتحقق من النتائج؟",
    "recordAnswer": "يعتمد السجل الرسمي على أول اختيار منشور قبل المباراة. تُحسب نسبة النجاح من الاختيارات الرابحة والخاسرة دون البدائل. النتائج السابقة لا تضمن أي ربح.",
    "recordLink": "عرض السجل الرسمي",
    "compare": "ماذا تشمل خطة Pro؟",
    "compareAnswer": "تشمل الخطة المجانية بعض الاختيارات والنتائج العامة. توفّر Pro وصولًا أوسع إلى التوقعات والتحليلات وأدوات الرهانات المركّبة.",
    "compareLink": "مقارنة الخطط",
    "refund": "ما شروط استرداد المبلغ؟",
    "refundAnswer": "راجع شروط البيع قبل الاشتراك وتواصل مع الدعم للاستفسار عن اشتراكك.",
    "refundLink": "قراءة شروط البيع",
    "referral": "كيف أدعو أصدقائي؟",
    "referralAnswer": "افتح صفحة الإحالة للعثور على رمزك ومشاركته مع أصدقائك ومتابعة مكافآتك.",
    "referralLink": "عرض رمزي",
    "sports": "ما الرياضات المتاحة؟",
    "sportsAnswer": "تختلف المباريات حسب الجدول. استخدم فلاتر الرياضة لرؤية مباريات اليوم.",
    "sportsLink": "عرض المباريات",
    "age": "من يمكنه استخدام WinPulse؟",
    "ageAnswer": "WinPulse مخصّص لمن بلغوا 18 عامًا. يقدّم تحليلات رياضية ولا يقبل الرهانات.",
    "ageLink": "قراءة الشروط",
    "delete": "كيف أحذف حسابي؟",
    "deleteAnswer": "أرسل طلبك إلى contact@wnpulse.com أو تواصل مع الدعم عبر واتساب.",
    "deleteLink": "التواصل مع الدعم",
    "login": "كيف أسجّل الدخول دون واتساب؟",
    "loginAnswer": "استخدم بريدك الإلكتروني وكلمة المرور. رقم واتساب اختياري. إذا نسيت كلمة المرور، اطلب رابطًا لإعادة تعيينها.",
    "loginLink": "نسيت كلمة المرور"
  }
};

const links = [
  ["plans", "/app/abonnement"],
  ["activation", null, "payment"],
  ["record", "/resultats"],
  ["compare", "/app/abonnement"],
  ["refund", "/legal/cgv"],
  ["referral", "/app/parrainage"],
  ["sports", "/app"],
  ["age", "/legal/cgv"],
  ["delete", null, "remove"],
  ["login", "/forgot-password"],
];

export default function WhatsAppWidget({inline=false}) {
  const { language } = useLanguage();
  const copy = COPY[language] || COPY.fr;
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const FAQ = links.map(([key, href, message]) => ({
    q: copy[key], a: copy[key + "Answer"], cta: copy[key + "Link"],
    cta_link: href || `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(copy[message])}`,
    external: Boolean(message),
  }));

  const openWhatsApp = () => {
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(copy.message)}`, "_blank", "noopener");
  };

  const handleQuestionClick = (idx) => {
    setSelected(idx);
  };

  // Body scroll lock when chat is open on mobile
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  return (
    <>

      {inline && <button aria-expanded={open} aria-label={copy.open} onClick={()=>setOpen(true)}
        className="me-auto inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-sm font-semibold text-emerald-800">
        <MessageCircle className="h-5 w-5" />WhatsApp
      </button>}
      {!inline && !open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-6 lg:right-6 h-14 w-14 rounded-full bg-[#25D366] hover:bg-[#1ebe5c] grid place-items-center text-white shadow-2xl shadow-emerald-600/40 transition-transform hover:scale-110 active:scale-95 group"
          style={{ animation: "wpPulse 2s infinite", zIndex: 10001 }}
          data-testid="whatsapp-floating-btn"
          aria-label={copy.open}
        >
          <MessageCircle className="h-7 w-7" fill="white" strokeWidth={1.8} />
          <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-rose-500 ring-2 ring-white animate-pulse" />
          <span className="absolute right-full mr-3 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
            {copy.help}
          </span>
        </button>
      )}

      <style>{`
        @keyframes wpPulse {
          0%, 100% { box-shadow: 0 8px 24px rgba(37, 211, 102, 0.4), 0 0 0 0 rgba(37, 211, 102, 0.6); }
          50% { box-shadow: 0 8px 24px rgba(37, 211, 102, 0.4), 0 0 0 14px rgba(37, 211, 102, 0); }
        }
      `}</style>

      {/* Chat panel */}
      {open && (
        <div
          className="fixed inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[600px] sm:w-[380px] sm:max-h-[calc(100vh-2.5rem)] bg-white sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in"
          style={{ zIndex: 10000 }}
          data-testid="whatsapp-chat-panel"
        >
          {/* Header */}
          <div className="relative bg-gradient-to-br from-[#1ebe5c] via-[#25D366] to-emerald-400 text-white px-4 py-4 flex items-center justify-between">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.18),transparent_60%)]" />
            <div className="relative flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-white/15 backdrop-blur-sm ring-2 ring-white/30 grid place-items-center">
                <MessageCircle className="h-5 w-5" fill="white" strokeWidth={1.5} />
              </div>
              <div>
                <div className="font-heading font-extrabold text-base leading-tight">{copy.name}</div>
                <div className="text-[11px] opacity-90 flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-pulse" />
                  {copy.info}
                </div>
              </div>
            </div>
            <button
              onClick={() => { setOpen(false); setSelected(null); }}
              className="relative h-8 w-8 rounded-full hover:bg-white/15 grid place-items-center"
              data-testid="whatsapp-close-btn"
              aria-label={copy.close}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto bg-slate-50">
            {/* Bot greeting */}
            <div className="p-4 space-y-3">
              <div className="flex items-start gap-2">
                <div className="h-7 w-7 rounded-full bg-emerald-100 grid place-items-center flex-shrink-0">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                </div>
                <div className="bg-white rounded-2xl rounded-tl-sm px-3.5 py-2.5 shadow-sm text-sm text-slate-700 max-w-[85%]">
                  {copy.intro}
                </div>
              </div>

              {/* Selected answer or FAQ list */}
              {selected === null ? (
                <div className="space-y-2 pt-1">
                  {FAQ.map((item, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleQuestionClick(idx)}
                      className="w-full text-start bg-white rounded-xl px-3 py-2.5 text-sm text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 transition-colors border border-slate-200 hover:border-emerald-200 flex items-center justify-between gap-2 group"
                      data-testid={`faq-question-${idx}`}
                    >
                      <span className="line-clamp-2">{item.q}</span>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-emerald-600 flex-shrink-0" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  {/* User question bubble */}
                  <div className="flex justify-end">
                    <div className="bg-emerald-500 text-white rounded-2xl rounded-tr-sm px-3.5 py-2 shadow-sm text-sm max-w-[85%]">
                      {FAQ[selected].q}
                    </div>
                  </div>
                  {/* Bot answer */}
                  <div className="flex items-start gap-2">
                    <div className="h-7 w-7 rounded-full bg-emerald-100 grid place-items-center flex-shrink-0">
                      <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                    </div>
                    <div
                      className="bg-white rounded-2xl rounded-tl-sm px-3.5 py-2.5 shadow-sm text-sm text-slate-700 max-w-[85%] leading-relaxed"
                      data-testid={`faq-answer-${selected}`}
                    >{FAQ[selected].a}</div>
                  </div>
                  {/* Inline CTA */}
                  {FAQ[selected].cta && (
                    <div className="flex justify-start ml-9">
                      {FAQ[selected].external ? (
                        <a
                          href={FAQ[selected].cta_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 transition-colors"
                          data-testid={`faq-cta-${selected}`}
                        >
                          {FAQ[selected].cta} <ChevronRight className="h-3 w-3" />
                        </a>
                      ) : (
                        <a
                          href={FAQ[selected].cta_link}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold px-3 py-1.5 transition-colors"
                          data-testid={`faq-cta-${selected}`}
                        >
                          {FAQ[selected].cta} <ChevronRight className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                  {/* Back button */}
                  <div className="pt-1">
                    <button
                      onClick={() => setSelected(null)}
                      className="text-xs text-slate-500 hover:text-emerald-600 font-semibold"
                      data-testid="faq-back-btn"
                    >
                      {copy.back}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer CTA — direct WhatsApp */}
          <div className="border-t border-slate-200 bg-white p-3">
            <Button
              onClick={() => openWhatsApp()}
              className="w-full bg-[#25D366] hover:bg-[#1ebe5c] text-white border-0 font-bold h-11 shadow-md hover:shadow-lg transition-shadow"
              data-testid="whatsapp-direct-btn"
            >
              <Send className="h-4 w-4 mr-2" /> {copy.chat}
            </Button>
            <div className="text-center text-[10px] text-slate-400 mt-1.5">
              {copy.hours}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

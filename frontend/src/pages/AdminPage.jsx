import DailySelections from "@/components/DailySelections";
import TicketAdmin from "@/components/tickets/TicketAdmin";
import ReviewAdmin from "@/components/reviews/ReviewAdmin";
import FootballTrial from "@/components/FootballTrial";
import ForecastAudit, {ClosingTrial} from "@/components/ForecastAudit";
import CampaignReport from "@/components/CampaignReport";
import { useEffect, useState, useRef, useCallback } from "react";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Input } from "@/components/ui/input";
import AppLayout, { usePageLanguage } from "@/components/AppLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle2, XCircle, Send, Users, Wallet, Clock, Mail, Loader2, ShieldCheck, Sunrise, Copy, MessageCircle, Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import dayjs from "dayjs";
import { cn } from "@/lib/utils";

const STATUS_CLS = {
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
};

// Petits helpers défensifs : le backend a déjà eu un historique de noms de
// champs incohérents (ex: price vs price_fcfa). On tente plusieurs clés
// possibles et on retombe sur 0 plutôt que de planter le composant.
function safeNumber(...candidates) {
  for (const c of candidates) {
    if (typeof c === "number" && !Number.isNaN(c)) return c;
  }
  return 0;
}

function formatFcfa(...candidates) {
  return safeNumber(...candidates).toLocaleString();
}

function useAdminData(path, enabled = true, autoRefresh = false) {
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let busy = false;
    const load = async () => {
      if (busy || controller.signal.aborted) return;
      busy = true;
      try {
        const { data } = await api.get(path, { signal: controller.signal, timeout: 20000 });
        if (!controller.signal.aborted) setResult({ path, revision, data });
      } catch {
        if (!controller.signal.aborted) setResult(previous => ({
          path, revision, error: true,
          data: path === "/admin/daily-selections" && previous?.path === path ? previous.data : undefined
        }));
      } finally {
        busy = false;
      }
    };
    load();
    if (!autoRefresh) return () => controller.abort();
    const refreshVisible = () => { if (!document.hidden) load(); };
    const timer = window.setInterval(refreshVisible, 45000);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [enabled, path, revision, autoRefresh]);
  const current = result?.path === path && result.revision === revision ? result : null;
  const retained = enabled && path === "/admin/daily-selections" && result?.path === path ? result.data : undefined;
  return { data: current?.data ?? retained, loading: enabled && !current, error: Boolean(current?.error), reload };
}

const ADMIN_TEXT = {
  "Nouveaux clients payants": ["First-time buyers","Nuevos clientes de pago","Novos clientes pagantes","Erstkäufer","عملاء جدد دفعوا لأول مرة"],
  "Premier achat confirmé par compte, hors remboursements.": ["First confirmed purchase per account, excluding refunds.","Primera compra confirmada por cuenta, sin reembolsos.","Primeira compra confirmada por conta, sem reembolsos.","Erster bestätigter Kauf pro Konto, ohne Erstattungen.","أول شراء مؤكد لكل حساب باستثناء المبالغ المستردة."],
  "Panneau admin": ["Admin panel", "Panel de administración", "Painel de administração", "Verwaltung", "لوحة الإدارة"],
  "Validation paiements · utilisateurs · contacts WhatsApp": ["Payment approvals · users · WhatsApp contacts", "Validación de pagos · usuarios · contactos de WhatsApp", "Validação de pagamentos · utilizadores · contactos WhatsApp", "Zahlungsfreigaben · Nutzer · WhatsApp-Kontakte", "التحقق من المدفوعات · المستخدمون · جهات اتصال واتساب"],
  "Pilotage": ["Overview", "Resumen", "Visão geral", "Übersicht", "نظرة عامة"],
  "Parcours visiteurs": ["Visitor journey", "Recorrido de visitantes", "Percurso dos visitantes", "Besucherverlauf", "مسار الزوار"],
  "Comparatif des pronostics": ["Prediction comparison", "Comparación de pronósticos", "Comparação de prognósticos", "Tippvergleich", "مقارنة التوقعات"],
  "Paiements": ["Payments", "Pagos", "Pagamentos", "Zahlungen", "المدفوعات"],
  "Utilisateurs": ["Users", "Usuarios", "Utilizadores", "Nutzer", "المستخدمون"],
  "Contacts WhatsApp": ["WhatsApp contacts", "Contactos de WhatsApp", "Contactos WhatsApp", "WhatsApp-Kontakte", "جهات اتصال واتساب"],
  "Envoi emails": ["Send emails", "Enviar correos", "Enviar e-mails", "E-Mail-Versand", "إرسال البريد الإلكتروني"],
  "Suiveur 7h": ["7 am update", "Informe de las 7 h", "Resumo das 7h", "7-Uhr-Bericht", "تقرير السابعة صباحًا"],
  "Demandes d’abonnement": ["Subscription requests", "Solicitudes de suscripción", "Pedidos de assinatura", "Abo-Anfragen", "طلبات الاشتراك"],
  "Confirmés": ["Confirmed", "Confirmados", "Confirmados", "Bestätigt", "المؤكدة"],
  "Rejetés": ["Rejected", "Rechazados", "Rejeitados", "Abgelehnt", "المرفوضة"],
  "Chiffres clés indisponibles.": ["Key figures unavailable.", "Indicadores no disponibles.", "Indicadores indisponíveis.", "Kennzahlen nicht verfügbar.", "المؤشرات غير متاحة."],
  "Paiements en attente": ["Pending payments", "Pagos pendientes", "Pagamentos pendentes", "Offene Zahlungen", "مدفوعات معلّقة"],
  "Paiement validé": ["Payment confirmed", "Pago confirmado", "Pagamento confirmado", "Zahlung bestätigt", "تم تأكيد الدفع"],
  "Actualiser les paiements": ["Refresh payments", "Actualizar pagos", "Atualizar pagamentos", "Zahlungen aktualisieren", "تحديث المدفوعات"],
  "Paiements validés": ["Approved payments", "Pagos validados", "Pagamentos validados", "Bestätigte Zahlungen", "مدفوعات معتمدة"],
  "Matchs en cache": ["Cached matches", "Partidos en caché", "Jogos em cache", "Spiele im Cache", "المباريات المخزّنة مؤقتًا"],
  "Paiements indisponibles.": ["Payments unavailable.", "Pagos no disponibles.", "Pagamentos indisponíveis.", "Zahlungen nicht verfügbar.", "المدفوعات غير متاحة."],
  "Utilisateurs indisponibles.": ["Users unavailable.", "Usuarios no disponibles.", "Utilizadores indisponíveis.", "Nutzer nicht verfügbar.", "المستخدمون غير متاحين."],
  "Aucun paiement": ["No payments", "No hay pagos", "Sem pagamentos", "Keine Zahlungen", "لا توجد مدفوعات"],
  "Aperçu WhatsApp indisponible.": ["WhatsApp preview unavailable.", "Vista previa de WhatsApp no disponible.", "Pré-visualização do WhatsApp indisponível.", "WhatsApp-Vorschau nicht verfügbar.", "معاينة واتساب غير متاحة."],
  "Date locale": ["Local date", "Fecha local", "Data local", "Lokales Datum", "التاريخ المحلي"],
  "Abonnés actifs": ["Active subscribers", "Suscriptores activos", "Assinantes ativos", "Aktive Abonnenten", "المشتركون النشطون"],
  "Cote du jour": ["Today’s odds", "Cuota del día", "Cota do dia", "Tagesquote", "معامل اليوم"],
  "Picks": ["Picks", "Selecciones", "Seleções", "Tipps", "الاختيارات"],
  "Envoyer les picks du jour aux abonnés": ["Email today’s picks to subscribers", "Enviar las selecciones de hoy a los suscriptores", "Enviar as seleções de hoje aos assinantes", "Heutige Tipps an Abonnenten senden", "إرسال اختيارات اليوم للمشتركين"],
  "Type de combiné": ["Accumulator type", "Tipo de combinada", "Tipo de múltipla", "Kombiart", "نوع الرهان المركّب"],
  "Sécurité (3 picks)": ["Cautious (3 picks)", "Prudente (3 selecciones)", "Prudente (3 seleções)", "Vorsichtig (3 Tipps)", "حذر (3 اختيارات)"],
  "Équilibre (4 picks)": ["Balanced (4 picks)", "Equilibrada (4 selecciones)", "Equilibrada (4 seleções)", "Ausgewogen (4 Tipps)", "متوازن (4 اختيارات)"],
  "Jackpot (5 picks)": ["Jackpot (5 picks)", "Jackpot (5 selecciones)", "Jackpot (5 seleções)", "Jackpot (5 Tipps)", "الجائزة الكبرى (5 اختيارات)"],
  "Pari de la semaine — Vendredi": ["Weekly pick — Friday", "Apuesta semanal — viernes", "Aposta semanal — sexta-feira", "Wochentipp — Freitag", "اختيار الأسبوع — الجمعة"],
  "Suiveur automatique — 7h Bénin": ["Automatic update — 7 am in Benin", "Informe automático — 7 h de Benín", "Resumo automático — 7h no Benim", "Automatischer Bericht — 7 Uhr in Benin", "تقرير تلقائي — السابعة صباحًا بتوقيت بنين"],
  "Message WhatsApp à blaster": ["WhatsApp broadcast message", "Mensaje de difusión de WhatsApp", "Mensagem de difusão no WhatsApp", "WhatsApp-Rundnachricht", "رسالة بث واتساب"],
  "Numéros des inscrits, autorisations de contact et invitations à ta communauté.": ["Registered numbers, contact permissions and community invitations.", "Números registrados, permisos de contacto e invitaciones a la comunidad.", "Números registados, permissões de contacto e convites para a comunidade.", "Registrierte Nummern, Einwilligungen und Einladungen zur Community.", "أرقام المسجّلين وأذونات التواصل ودعوات المجتمع."],
  "Tous les contacts": ["All contacts", "Todos los contactos", "Todos os contactos", "Alle Kontakte", "كل جهات الاتصال"],
  "Tous les inscrits": ["All registered users", "Todos los registrados", "Todos os inscritos", "Alle registrierten Nutzer", "كل المسجّلين"],
  "Contact autorisé": ["Contact allowed", "Contacto autorizado", "Contacto autorizado", "Kontakt erlaubt", "التواصل مسموح"],
  "Contact non autorisé": ["Contact not allowed", "Contacto no autorizado", "Contacto não autorizado", "Kontakt nicht erlaubt", "التواصل غير مسموح"],
  "Numéro absent ou invalide": ["Missing or invalid number", "Número ausente o no válido", "Número ausente ou inválido", "Nummer fehlt oder ist ungültig", "رقم مفقود أو غير صالح"],
  "Rechercher": ["Search", "Buscar", "Pesquisar", "Suchen", "بحث"],
  "Utilisateur": ["User", "Usuario", "Utilizador", "Nutzer", "المستخدم"],
  "Autorisation": ["Permission", "Permiso", "Permissão", "Einwilligung", "الإذن"],
  "Actions": ["Actions", "Acciones", "Ações", "Aktionen", "الإجراءات"],
  "Contacter / inviter": ["Contact / invite", "Contactar / invitar", "Contactar / convidar", "Kontaktieren / einladen", "تواصل أو دعوة"],
  "Aucun inscrit ne correspond à ces critères.": ["No users match these filters.", "Ningún usuario cumple estos criterios.", "Nenhum utilizador corresponde aos critérios.", "Keine passenden Nutzer gefunden.", "لا يطابق أي مستخدم هذه المعايير."],
  "Liste de contacts": ["Contact list", "Lista de contactos", "Lista de contactos", "Kontaktliste", "قائمة جهات الاتصال"],
  "Nom, email ou numéro": ["Name, email or number", "Nombre, correo o número", "Nome, e-mail ou número", "Name, E-Mail oder Nummer", "الاسم أو البريد أو الرقم"],
  "Non renseigné": ["Not provided", "Sin indicar", "Não indicado", "Nicht angegeben", "غير مسجّل"],
  "Aucune autorisation active": ["No active consent", "Sin autorización activa", "Sem autorização ativa", "Keine aktive Einwilligung", "لا يوجد إذن سارٍ"],
  "Sans nom": ["No name", "Sin nombre", "Sem nome", "Ohne Namen", "بلا اسم"],
  "Chargement des contacts…": ["Loading contacts…", "Cargando contactos…", "A carregar contactos…", "Kontakte werden geladen…", "جارٍ تحميل جهات الاتصال…"],
  "Exporter les contacts autorisés": ["Export opted-in contacts", "Exportar contactos autorizados", "Exportar contactos autorizados", "Kontakte mit Einwilligung exportieren", "تصدير جهات الاتصال المصرّح بها"],
  "Message à préparer dans WhatsApp": ["Draft WhatsApp message", "Borrador de WhatsApp", "Rascunho do WhatsApp", "WhatsApp-Entwurf", "مسودة رسالة واتساب"],
  "Message WhatsApp à préparer": ["WhatsApp draft", "Borrador de WhatsApp", "Rascunho do WhatsApp", "WhatsApp-Entwurf", "مسودة واتساب"],
  "Contact WhatsApp autorisé": ["WhatsApp contact allowed", "Contacto por WhatsApp autorizado", "Contacto WhatsApp autorizado", "WhatsApp-Kontakt erlaubt", "التواصل عبر واتساب مسموح"],
  "Contact WhatsApp non autorisé ou absent": ["WhatsApp contact not allowed or unavailable", "WhatsApp no autorizado o no disponible", "WhatsApp não autorizado ou indisponível", "WhatsApp-Kontakt nicht erlaubt oder nicht verfügbar", "التواصل عبر واتساب غير مسموح أو غير متاح"],
  "Virement attendu": ["Awaiting transfer", "Esperando transferencia", "A aguardar transferência", "Überweisung ausstehend", "بانتظار التحويل"],
  "Vérifier le justificatif WhatsApp et le virement": ["Reported payment awaiting bank account verification", "Pago declarado pendiente de verificar en la cuenta bancaria", "Pagamento comunicado por verificar na conta bancária", "Gemeldete Zahlung auf dem Bankkonto prüfen", "دفعة مُبلّغ عنها تتطلب التحقق في الحساب المصرفي"],
  "Envoyer aux abonnés Pro/Elite": ["Send to Pro/Elite subscribers", "Enviar a suscriptores Pro/Elite", "Enviar aos assinantes Pro/Elite", "An Pro/Elite-Abonnenten senden", "إرسال لمشتركي Pro/Elite"],
  "Test email (à moi)": ["Send test email to myself", "Enviarme un correo de prueba", "Enviar-me um e-mail de teste", "Testmail an mich senden", "إرسال رسالة اختبار لي"],
  "Envoyer le pari de la semaine aux Free": ["Send the weekly pick to free users", "Enviar la apuesta semanal a usuarios gratuitos", "Enviar a aposta semanal aos utilizadores gratuitos", "Wochentipp an Free-Nutzer senden", "إرسال اختيار الأسبوع للمستخدمين المجانيين"],
  "Aperçu (sans envoi)": ["Preview without sending", "Vista previa sin enviar", "Pré-visualizar sem enviar", "Vorschau ohne Versand", "معاينة دون إرسال"],
  "Envoyer maintenant aux abonnés": ["Send to subscribers now", "Enviar ahora a los suscriptores", "Enviar agora aos assinantes", "Jetzt an Abonnenten senden", "إرسال الآن للمشتركين"],
  "Rafraîchir": ["Refresh", "Actualizar", "Atualizar", "Aktualisieren", "تحديث"],
  "Ouvrir WhatsApp": ["Open WhatsApp", "Abrir WhatsApp", "Abrir WhatsApp", "WhatsApp öffnen", "فتح واتساب"],
  "Inscrit le": ["Registered on", "Registrado el", "Registado em", "Registriert am", "تاريخ التسجيل"],
  "Accord le": ["Consent given on", "Aceptado el", "Consentimento em", "Zugestimmt am", "تاريخ الموافقة"],
  "Retirée le": ["Withdrawn on", "Retirado el", "Retirado em", "Widerrufen am", "تاريخ السحب"],
  "Transactions": ["Transactions", "Transacciones", "Transações", "Transaktionen", "المعاملات"],
  "Tentatives": ["Attempts", "Intentos", "Tentativas", "Versuche", "المحاولات"],
  "Dossiers": ["Cases", "Expedientes", "Processos", "Vorgänge", "الملفات"],
  "Numéro copié.": ["Number copied.", "Número copiado.", "Número copiado.", "Nummer kopiert.", "تم نسخ الرقم."],
  "La copie automatique est indisponible. Sélectionne et copie le numéro affiché.": ["Automatic copying is unavailable. Select and copy the displayed number.", "Copia automática no disponible. Selecciona y copia el número.", "Cópia automática indisponível. Seleciona e copia o número.", "Automatisches Kopieren nicht verfügbar. Markiere und kopiere die Nummer.", "النسخ التلقائي غير متاح. حدّد الرقم وانسخه."],
  "Clients ayant une demande de paiement en attente, regroupés par compte. Les autorisations de contact sont les mêmes que dans la liste générale.": ["Pending payments grouped by account. The same contact permissions apply as in the main list.", "Pagos pendientes agrupados por cuenta. Se aplican los permisos de la lista general.", "Pagamentos pendentes por conta. Aplicam-se as permissões da lista geral.", "Offene Zahlungen je Konto. Es gelten dieselben Einwilligungen wie in der Gesamtliste.", "المدفوعات المعلقة حسب الحساب. تسري أذونات القائمة العامة نفسها."],
  "Le bouton ouvre une conversation avec un brouillon. Tu décides de l’envoyer. Une invitation laisse la personne choisir de rejoindre le groupe.": ["The button opens a draft. You decide whether to send it. Recipients choose whether to join the group.", "El botón abre un borrador. Tú decides si enviarlo. La persona decide si se une al grupo.", "O botão abre um rascunho. Tu decides se o envias. A pessoa decide se entra no grupo.", "Der Button öffnet einen Entwurf. Du entscheidest über den Versand. Eingeladene entscheiden selbst über den Beitritt.", "يفتح الزر مسودة وتقرّر أنت إرسالها. يختار المدعو ما إذا كان سينضم للمجموعة."],
  "L’export suit la recherche et l’onglet sélectionné. Il inclut uniquement les numéros ayant une autorisation active. Les anciens comptes sans numéro restent accessibles.": ["The export uses your search and selected tab. Only numbers with active consent are included. Accounts without a number remain accessible.", "Se exportan solo números autorizados según la búsqueda y la pestaña activa. Las cuentas sin número siguen accesibles.", "A exportação usa a pesquisa e o separador ativo. Só inclui números com autorização em vigor. As contas sem número continuam acessíveis.", "Der Export berücksichtigt Suche und Tab. Nur Nummern mit aktiver Einwilligung werden exportiert. Konten ohne Nummer bleiben zugänglich.", "يعتمد التصدير على البحث والتبويب ويشمل الأرقام ذات الإذن الساري فقط. تظل الحسابات بلا رقم متاحة."],
  "Le classement sélectif à l’essai": ["Selective ranking test", "Prueba de clasificación selectiva", "Teste de classificação seletiva", "Test der selektiven Rangfolge", "اختبار الترتيب الانتقائي"],
  "Chargement de la comparaison…": ["Loading comparison…", "Cargando comparación…", "A carregar comparação…", "Vergleich wird geladen…", "جارٍ تحميل المقارنة…"],
  "Le rapport est temporairement indisponible.": ["Report temporarily unavailable.", "Informe no disponible temporalmente.", "Relatório temporariamente indisponível.", "Bericht vorübergehend nicht verfügbar.", "التقرير غير متاح مؤقتًا."],
  "Le rapport est limité aux 10 000 observations les plus récentes.": ["Report limited to the latest 10,000 observations.", "Informe limitado a las últimas 10 000 observaciones.", "Relatório limitado às últimas 10 000 observações.", "Bericht auf die letzten 10.000 Beobachtungen beschränkt.", "التقرير يقتصر على آخر 10000 مشاهدة."],
  "Par championnat · mêmes matchs joués": ["By league · same matches", "Por liga · mismos partidos", "Por liga · mesmos jogos", "Nach Liga · gleiche Spiele", "حسب الدوري · المباريات نفسها"],
  "Autre test : modèle de scores indépendant": ["Independent score model test", "Prueba del modelo de marcadores independiente", "Teste do modelo de resultados independente", "Test des unabhängigen Ergebnismodells", "اختبار نموذج النتائج المستقل"],
  "Test du classement par cote et probabilité": ["Odds and probability ranking test", "Prueba de clasificación por cuota y probabilidad", "Teste de classificação por cota e probabilidade", "Rangfolge nach Quote und Wahrscheinlichkeit im Test", "اختبار الترتيب حسب المعامل والاحتمال"],
  "Qualité des données football": ["Football data quality", "Calidad de los datos de fútbol", "Qualidade dos dados de futebol", "Qualität der Fußballdaten", "جودة بيانات كرة القدم"],
  "Matchs à venir · données du cache, aucun appel fournisseur supplémentaire.": ["Upcoming matches · cached data with no extra provider requests.", "Próximos partidos · datos en caché sin consultas adicionales.", "Próximos jogos · dados em cache sem pedidos adicionais.", "Kommende Spiele · Daten aus dem Cache ohne zusätzliche Anfragen.", "المباريات المقبلة · بيانات مخزّنة مؤقتًا دون طلبات إضافية."],
  "Le catalogue est en cours de préparation. Réactualisez après son chargement.": ["Catalogue loading. Refresh when ready.", "Catálogo en preparación. Actualiza tras la carga.", "Catálogo em preparação. Atualiza após o carregamento.", "Katalog wird vorbereitet. Nach dem Laden aktualisieren.", "الكتالوج قيد الإعداد. حدّث بعد التحميل."],
  "Consommation des fournisseurs": ["Provider usage", "Uso de proveedores", "Utilização dos fornecedores", "Anbieternutzung", "استهلاك المزوّدين"],
  "Compteurs indisponibles.": ["Counters unavailable.", "Contadores no disponibles.", "Contadores indisponíveis.", "Zähler nicht verfügbar.", "العدادات غير متاحة."],
  "Marchés de football par championnat": ["Football markets by league", "Mercados de fútbol por liga", "Mercados de futebol por liga", "Fußballmärkte nach Liga", "أسواق كرة القدم حسب الدوري"],
  "Catalogue courant. Les totaux regroupent tous les seuils de buts.": ["Current catalogue. Totals include all goal lines.", "Catálogo actual. Los totales incluyen todas las líneas de goles.", "Catálogo atual. Os totais incluem todas as linhas de golos.", "Aktueller Katalog. Summen umfassen alle Torlinien.", "الكتالوج الحالي. تشمل المجاميع جميع حدود الأهداف."],
  "Diagnostic indisponible.": ["Diagnostics unavailable.", "Diagnóstico no disponible.", "Diagnóstico indisponível.", "Diagnose nicht verfügbar.", "التشخيص غير متاح."],
  "Aucun match couvert dans le catalogue courant.": ["No matches covered in the current catalogue.", "Ningún partido cubierto en el catálogo actual.", "Sem jogos cobertos no catálogo atual.", "Keine erfassten Spiele im aktuellen Katalog.", "لا توجد مباريات مشمولة في الكتالوج الحالي."],
  "De la première visite à Pro": ["From first visit to Pro", "De la primera visita a Pro", "Da primeira visita ao Pro", "Vom ersten Besuch bis Pro", "من أول زيارة إلى Pro"],
  "Mesures indisponibles pour le moment.": ["Metrics currently unavailable.", "Métricas no disponibles.", "Métricas indisponíveis.", "Messwerte derzeit nicht verfügbar.", "القياسات غير متاحة حاليًا."],
  "Aucune visite mesurée sur cette période.": ["No visits measured in this period.", "Sin visitas medidas en este periodo.", "Sem visitas medidas neste período.", "Keine erfassten Besuche in diesem Zeitraum.", "لم تسجل زيارات خلال الفترة."],
  "Origine": ["Source", "Origen", "Origem", "Herkunft", "المصدر"],
  "Le rapport a atteint sa limite de données.": ["Report data limit reached.", "Se alcanzó el límite de datos del informe.", "Limite de dados do relatório atingido.", "Datenlimit des Berichts erreicht.", "بلغ التقرير الحد الأقصى للبيانات."],
  "Visites": ["Visits", "Visitas", "Visitas", "Besuche", "الزيارات"],
  "Aperçu vu": ["Preview viewed", "Vista previa consultada", "Prévia vista", "Vorschau angesehen", "عرض المعاينة"],
  "Inscription terminée": ["Signup completed", "Registro completado", "Registo concluído", "Registrierung abgeschlossen", "اكتمال التسجيل"],
  "Retour J+1 à J+7": ["Returned on days 1–7", "Regreso en días 1–7", "Regresso nos dias 1–7", "Rückkehr an Tag 1–7", "العودة خلال الأيام 1–7"],
  "Clic Telegram": ["Telegram click", "Clic en Telegram", "Clique no Telegram", "Telegram-Klick", "نقرة تيليغرام"],
  "Offre Pro": ["Pro plan", "Plan Pro", "Plano Pro", "Pro-Angebot", "عرض Pro"],
  "Paiement demandé": ["Payment requested", "Pago solicitado", "Pagamento solicitado", "Zahlung angefordert", "طلب الدفع"],
  "Paiement confirmé": ["Payment confirmed", "Pago confirmado", "Pagamento confirmado", "Zahlung bestätigt", "تأكيد الدفع"],
  "Championnat": ["League", "Liga", "Liga", "Liga", "الدوري"],
  "Matchs": ["Matches", "Partidos", "Jogos", "Spiele", "المباريات"],
  "Historique complet": ["Full history", "Historial completo", "Histórico completo", "Vollständiger Verlauf", "السجل الكامل"],
  "Calcul indépendant": ["Independent calculation", "Cálculo independiente", "Cálculo independente", "Unabhängige Berechnung", "حساب مستقل"],
  "Cote fraîche": ["Recent odds", "Cuota reciente", "Cota recente", "Aktuelle Quote", "معامل حديث"],
  "Sans sélection": ["No pick", "Sin selección", "Sem seleção", "Ohne Tipp", "دون اختيار"],
  "Cote reçue": ["Odds received", "Cuota recibida", "Cota recebida", "Quote erhalten", "معامل مستلم"],
  "Analysé": ["Analysed", "Analizado", "Analisado", "Analysiert", "تم تحليله"],
  "Retenu": ["Selected", "Seleccionado", "Selecionado", "Ausgewählt", "تم اختياره"],
  "Comparaison": ["Comparison", "Comparación", "Comparação", "Vergleich", "المقارنة"],
  "Réussite": ["Win rate", "Aciertos", "Taxa de acerto", "Trefferquote", "نسبة النجاح"],
  "Rendement": ["Return", "Rentabilidad", "Rendimento", "Rendite", "العائد"],
  "Unités nettes / 100 matchs": ["Net units / 100 matches", "Unidades netas / 100 partidos", "Unidades líquidas / 100 jogos", "Nettoeinheiten / 100 Spiele", "صافي الوحدات لكل 100 مباراة"],
  "Réussite publiée": ["Published win rate", "Aciertos publicados", "Taxa publicada", "Veröffentlichte Trefferquote", "نسبة النجاح المنشورة"],
  "Réussite sélective": ["Selective win rate", "Aciertos selectivos", "Taxa seletiva", "Selektive Trefferquote", "نسبة النجاح الانتقائية"],
  "Rendement publié": ["Published return", "Rentabilidad publicada", "Rendimento publicado", "Veröffentlichte Rendite", "العائد المنشور"],
  "Rendement sélectif": ["Selective return", "Rentabilidad selectiva", "Rendimento seletivo", "Selektive Rendite", "العائد الانتقائي"],
  "Pronostic publié": ["Published pick", "Pronóstico publicado", "Prognóstico publicado", "Veröffentlichter Tipp", "التوقع المنشور"],
  "Classement sélectif": ["Selective ranking", "Clasificación selectiva", "Classificação seletiva", "Selektive Rangfolge", "الترتيب الانتقائي"],
  "Publié · mêmes matchs joués": ["Published · same matches", "Publicado · mismos partidos", "Publicado · mesmos jogos", "Veröffentlicht · gleiche Spiele", "المنشور · المباريات نفسها"],
  "Sélectif · mêmes matchs joués": ["Selective · same matches", "Selectivo · mismos partidos", "Seletivo · mesmos jogos", "Selektiv · gleiche Spiele", "الانتقائي · المباريات نفسها"],
  "Matchs suivis": ["Tracked matches", "Partidos seguidos", "Jogos seguidos", "Verfolgte Spiele", "المباريات المتابعة"],
  "Résultats confirmés": ["Confirmed results", "Resultados confirmados", "Resultados confirmados", "Bestätigte Ergebnisse", "النتائج المؤكدة"],
  "Matchs écartés par le test": ["Matches excluded by test", "Partidos excluidos de la prueba", "Jogos excluídos do teste", "Im Test ausgeschlossene Spiele", "المباريات المستبعدة من الاختبار"],
  "Envoie un email HTML aux abonnés Pro & Elite avec le combiné du jour de ton choix.": ["Send today’s chosen accumulator to Pro and Elite subscribers by email.", "Envía la combinada elegida a suscriptores Pro y Elite por correo.", "Envia a múltipla escolhida por e-mail aos assinantes Pro e Elite.", "Sende die ausgewählte Tageskombi per E-Mail an Pro- und Elite-Abonnenten.", "إرسال الرهان المركّب المختار بالبريد لمشتركي Pro وElite."],
  "Envoie aux utilisateurs Free un teaser hebdomadaire montrant le 1er pick gratuit + les autres floutés. Levier de conversion idéal le vendredi.": ["Send Free users a weekly preview with one visible pick and the rest blurred.", "Envía a los usuarios Free una vista semanal con un pronóstico visible y los demás difuminados.", "Envia aos utilizadores Free uma prévia semanal com uma seleção visível e as restantes desfocadas.", "Sende Free-Nutzern eine Wochenvorschau mit einem sichtbaren Tipp und den übrigen unscharf.", "إرسال معاينة أسبوعية لمستخدمي Free تظهر اختيارًا واحدًا وتخفي البقية."],
  "Chaque matin à 7h00 (UTC+1), un email avec le combiné Équilibre du jour est envoyé automatiquement à tous les abonnés Pro/Elite ayant activé l'option. En parallèle, on prépare ici le message WhatsApp à blaster manuellement sur ton numéro support.": ["At 07:00 UTC+1, eligible Pro and Elite subscribers who opted in receive the balanced accumulator by email. The WhatsApp draft is sent manually.", "A las 7 h UTC+1 los suscriptores Pro y Elite que aceptaron reciben la combinada equilibrada por correo. El borrador de WhatsApp se envía manualmente.", "Às 7h UTC+1 os assinantes Pro e Elite que aceitaram recebem a múltipla equilibrada por e-mail. O envio no WhatsApp é manual.", "Um 7 Uhr UTC+1 erhalten angemeldete Pro- und Elite-Abonnenten die ausgewogene Kombi per E-Mail. Die WhatsApp-Nachricht wird manuell versendet.", "يتلقى مشتركو Pro وElite الذين وافقوا الرهان المتوازن بالبريد عند السابعة بالتوقيت UTC+1. تُرسل مسودة واتساب يدويًا."],
  "💡 Astuce : crée une liste de diffusion WhatsApp avec les personnes ayant accepté les messages. Consulte l’onglet Contacts WhatsApp pour vérifier leurs autorisations et préparer une invitation à ta communauté.": ["Only include contacts who opted in. Check their permission in WhatsApp contacts before preparing an invitation.", "Incluye solo contactos que hayan aceptado. Verifica los permisos en Contactos de WhatsApp antes de preparar una invitación.", "Inclui apenas contactos que aceitaram. Verifica a autorização nos contactos WhatsApp antes de preparar o convite.", "Nutze nur Kontakte mit Einwilligung. Prüfe die Freigabe vor einer Einladung unter WhatsApp-Kontakte.", "أضف فقط جهات الاتصال التي وافقت وتحقق من الإذن قبل إعداد الدعوة."],
  "Football · 30 derniers jours. Les deux choix sont enregistrés avant le coup d’envoi. Le site continue à publier ses pronostics habituels pendant la comparaison.": ["Football · last 30 days. Both picks are recorded before kickoff. The usual predictions remain in publication during the test.", "Fútbol · últimos 30 días. Ambos pronósticos se registran antes del inicio. Se siguen publicando los habituales.", "Futebol · últimos 30 dias. Ambas as seleções são registadas antes do início. Os prognósticos habituais continuam a ser publicados.", "Fußball · letzte 30 Tage. Beide Tipps werden vor Anpfiff erfasst. Während des Tests erscheinen die üblichen Tipps.", "كرة القدم · آخر 30 يومًا. يُسجَّل الاختياران قبل البداية ويستمر نشر التوقعات المعتادة."],
  "Rendement simulé à une unité par sélection aux cotes enregistrées. Les remboursements ne comptent pas comme des victoires. Le résultat par 100 matchs inclut les matchs écartés, avec un résultat net de zéro pour ces matchs.": ["Simulated returns use one unit per pick at recorded odds. Refunds are excluded from wins. The result per 100 matches counts skipped matches as zero.", "Rendimiento simulado con una unidad por selección a las cuotas registradas. Los reembolsos no son aciertos. Los partidos descartados cuentan como cero en el resultado por 100 partidos.", "Rendimento simulado com uma unidade por seleção às cotas registadas. Reembolsos não são vitórias. Os jogos excluídos valem zero no resultado por 100 jogos.", "Simulierte Rendite mit einer Einheit pro Tipp zur erfassten Quote. Erstattungen zählen nicht als Siege. Ausgelassene Spiele zählen pro 100 Spiele mit null.", "العائد المحاكى بوحدة لكل اختيار بالمعامل المسجّل. المبالغ المستردة لا تُحسب فوزًا. تُسجّل المباريات المستبعدة بصفر لكل 100 مباراة."],
  "30 jours · visites ayant accepté la mesure. Un clic Telegram n’indique pas que le visiteur a rejoint le canal.": ["30 days · visits with consent to measurement. A Telegram click does not confirm channel membership.", "30 días · visitas con consentimiento. Un clic en Telegram no confirma la adhesión al canal.", "30 dias · visitas com consentimento. Um clique no Telegram não confirma adesão ao canal.", "30 Tage · Besuche mit Einwilligung. Ein Telegram-Klick bestätigt keinen Kanalbeitritt.", "30 يومًا · الزيارات التي وافقت على القياس. النقر على تيليغرام لا يؤكد الانضمام."],
  "Les étapes sont comptées une fois par visite. Le retour est mesuré sur le même navigateur, entre 24 heures et 7 jours après l’inscription. Les colonnes ne sont pas des étapes obligatoires. Les paiements de test et les paiements annulés ne comptent pas comme confirmés.": ["Each step counts once per visit. Returns are measured in the same browser 24 hours to 7 days after signup. Steps are optional. Test and cancelled payments are excluded from confirmed payments.", "Cada paso cuenta una vez por visita. El regreso se mide en el mismo navegador entre 24 horas y 7 días tras el registro. Los pasos son opcionales. Se excluyen pagos de prueba y cancelados.", "Cada etapa conta uma vez por visita. O regresso é medido no mesmo navegador entre 24 horas e 7 dias após o registo. As etapas são opcionais. Pagamentos de teste e cancelados não contam.", "Jeder Schritt zählt einmal pro Besuch. Die Rückkehr wird im selben Browser 24 Stunden bis 7 Tage nach Anmeldung gemessen. Die Schritte sind freiwillig. Testzahlungen und Stornos zählen nicht.", "تُحسب كل مرحلة مرة لكل زيارة وتُقاس العودة في المتصفح نفسه بين 24 ساعة و7 أيام من التسجيل. المراحل اختيارية ولا تشمل التأكيدات مدفوعات الاختبار والملغاة."]
};

function useAdminText() {
  const page = usePageLanguage();
  const index = ["en", "es", "pt", "de", "ar"].indexOf(page.language);
  return source => ADMIN_TEXT[source]?.[index] ?? page.t(source);
}

function AdminLoadState({ resource, label }) {
  const ui = useAdminText();
  if (resource.loading) return <p className="p-4 text-sm text-slate-500" role="status">{ui("Chargement…")}</p>;
  if (!resource.error) return null;
  return <div className="flex flex-wrap items-center gap-3 p-4 text-sm text-slate-600" role="alert">
    {label}
    <Button variant="outline" size="sm" onClick={resource.reload}>{ui("Réessayer")}</Button>
  </div>;
}

const FREE_FAILURES = {
  insufficient_funds: "Solde insuffisant", funds: "Solde à vérifier", validation: "Validation du paiement",
  wallet: "Compte Mobile Money", phone: "Numéro de téléphone", availability: "Service indisponible",
  timeout: "Délai dépassé", limit: "Plafond", operator: "Opérateur", rejected: "Refus",
  processing: "Traitement technique", invalid: "Données invalides",
};

function FreePaymentStatus({payment, ui}) {
  const state = payment.payment_status;
  const canceled = ["declined", "canceled", "cancelled"].includes(state);
  const title = payment.activation_applied && payment.status === "approved" ? ui("Paiement validé")
    : canceled ? ui(state === "declined" ? "Refusé" : "Annulé")
    : state === "provider_error" ? ui("Lien non créé")
    : state === "pending" ? ui("En attente") : state;
  const reason = canceled && payment.fedapay_failure_mode === "free_sn" && FREE_FAILURES[payment.fedapay_failure];
  return <Badge variant="outline" data-testid="free-payment-status" className="whitespace-normal">
    FedaPay · Free Sénégal · {title}{reason ? " · " + ui(reason) : ""}
  </Badge>;
}

function groupPaymentRequests(payments, statusFilter) {
  const groups = new Map();
  for (const [index, payment] of (Array.isArray(payments) ? payments : []).entries()) {
    const key = statusFilter === "pending" && payment.user_id ? "user:" + payment.user_id : "request:" + (payment.reference || payment.id || index);
    if (!groups.has(key)) groups.set(key, {key, rows:[], contact:null});
    const group = groups.get(key);
    group.rows.push(payment);
    if (!group.contact && canContact(payment.whatsapp_contact)) group.contact = payment.whatsapp_contact;
  }
  return [...groups.values()];
}

const PAYMENT_SUPPORT_MESSAGE = "Bonjour, ici le support WinPulse. Nous souhaitons vérifier si tu as rencontré une difficulté lors de ta récente tentative de paiement. As-tu besoin d’aide ? Si tu ne souhaites plus être contacté, il suffit de nous le signaler.";

export default function AdminPage() {
  const ui = useAdminText();
  const [activeTab, setActiveTab] = useState(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    return ["gallery", "reviews", "daily"].includes(tab) ? tab : "quality";
  });
  const [statusFilter, setStatusFilter] = useState("pending");
  const [comboTier, setComboTier] = useState("balanced");
  const [broadcasting, setBroadcasting] = useState(false);
  const [actionLoading, setActionLoading] = useState(null);
  const [autoFollowerRunning, setAutoFollowerRunning] = useState(false);

  const dailyRequest = useAdminData("/admin/daily-selections", activeTab === "daily", true);
  const statsRequest = useAdminData("/admin/stats", true, activeTab === "payments");
  const [referenceFilter, setReferenceFilter] = useState("");
  const ref = referenceFilter.trim().toUpperCase();
  const validRef = /^PE-[A-F0-9]{8}$/.test(ref);
  const paymentsRequest = useAdminData(`/admin/subscription-requests?status_filter=${statusFilter}${validRef ? "&reference=" + ref : ""}`, activeTab === "payments", true);
  const usersRequest = useAdminData("/admin/users", activeTab === "users");
  const blastRequest = useAdminData("/admin/whatsapp-blast", activeTab === "auto-follower");
  const { data: stats } = statsRequest;
  const { data: payments = [] } = paymentsRequest;
  const { data: users = [] } = usersRequest;
  const paymentGroups = groupPaymentRequests(payments,statusFilter);
  const [paymentContactMessage,setPaymentContactMessage] = useState(PAYMENT_SUPPORT_MESSAGE);
  const { data: blast, reload: loadBlast } = blastRequest;

  const confirmPayment = async (payment) => {
    const ref = payment.reference;
    if (payment.payment_provider === "manual_wero") {
      const amount = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(payment.amount_minor / 100);
      if (!window.confirm(`Wero · ${ref} · ${payment.plan_name}\n${payment.user_email}\n\nAs-tu vérifié sur le compte bancaire la réception de ${amount} pour cette référence ? Une capture seule ne suffit pas. Confirmer activera l’accès Pro.`)) return;
    }
    setActionLoading(ref);
    try {
      const confirmation = payment.payment_provider === "manual_wero" ? "?bank_receipt_confirmed=true" : "";
      await api.post(`/admin/subscription-requests/${ref}/approve${confirmation}`);
      toast.success("Paiement confirmé · utilisateur upgradé");
      paymentsRequest.reload();
      statsRequest.reload();
      usersRequest.reload();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Échec confirmation");
    } finally {
      setActionLoading(null);
    }
  };

  const rejectPayment = async (ref) => {
    setActionLoading(ref);
    try {
      await api.post(`/admin/subscription-requests/${ref}/reject`);
      toast.success("Paiement rejeté");
      paymentsRequest.reload();
      statsRequest.reload();
      usersRequest.reload();
    } catch (e) {
      toast.error("Échec rejet");
    } finally {
      setActionLoading(null);
    }
  };

  const broadcastPicks = async () => {
    setBroadcasting(true);
    try {
      const { data } = await api.post("/admin/broadcast/picks", { tier: "pro", combo_tier: comboTier });
      toast.success(`Envoyé : ${data.sent} email(s) · ${data.drafted} brouillon(s) · ${data.errors} erreur(s)`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Échec envoi");
    } finally {
      setBroadcasting(false);
    }
  };

  const broadcastFreeTeaser = async () => {
    setBroadcasting(true);
    try {
      const { data } = await api.post("/admin/broadcast/free-weekly-teaser");
      toast.success(`Teaser envoyé aux ${data.users} Free · ${data.sent} delivered · ${data.errors} erreurs`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Échec envoi");
    } finally {
      setBroadcasting(false);
    }
  };

  const testEmail = async () => {
    setBroadcasting(true);
    try {
      const { data } = await api.post("/admin/test-email");
      if (data.status === "sent") toast.success(`Email test envoyé (id: ${data.email_id?.slice(0, 8)}...)`);
      else if (data.status === "draft") toast.info("Mode draft (clé Resend absente)");
      else toast.error(data.error || "Erreur");
    } catch (e) {
      toast.error("Erreur test email");
    } finally {
      setBroadcasting(false);
    }
  };

  const runAutoFollower = async (dryRun = false) => {
    setAutoFollowerRunning(true);
    try {
      const { data } = await api.post(`/admin/auto-follower/run?dry_run=${dryRun}`);
      if (data.no_picks) {
        toast.warning("Pas de combiné disponible aujourd'hui");
      } else if (dryRun) {
        toast.info(`Dry-run : ${data.sent} abonnés recevront l'email`);
      } else {
        toast.success(`Suiveur 7h envoyé · ${data.sent} email(s) · ${data.skipped_already_sent} déjà reçu · ${data.errors} erreur(s)`);
      }
      loadBlast();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Échec du Suiveur");
    } finally {
      setAutoFollowerRunning(false);
    }
  };

  const copyBlast = () => {
    if (!blast?.blast_text) return;
    navigator.clipboard?.writeText(blast.blast_text);
    toast.success("Message WhatsApp copié dans le presse-papier");
  };

  const whatsappBlastUrl = blast?.blast_text
    ? `https://wa.me/?text=${encodeURIComponent(blast.blast_text)}`
    : null;

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl wp-gradient-warm grid place-items-center text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-3xl font-extrabold text-slate-900">{ui("Panneau admin")}</h1>
            <p className="text-sm text-slate-500">{ui("Validation paiements · utilisateurs · contacts WhatsApp")}</p>
          </div>
        </div>

        {/* Stats KPI */}
        {statsRequest.error ? <AdminLoadState resource={statsRequest} label={ui("Chiffres clés indisponibles.")} /> : !stats ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            {[1,2,3,4].map(i => <Skeleton key={i} className="h-24" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8" data-testid="admin-stats">
            <Kpi icon={Users} label={ui("Utilisateurs")} value={safeNumber(stats.total_users)} sub={`${safeNumber(stats.paid_users)} Pro · ${safeNumber(stats.free_users)} Free`} accent="orange" />
            <Kpi icon={Clock} label={ui("Paiements en attente")} value={safeNumber(stats.pending_payments)} accent="amber" />
            <div className="relative grid">
              <Kpi icon={CheckCircle2} label={ui("Paiements validés")} value={safeNumber(stats.approved_payments)} accent="emerald" />
              <button type="button" className="absolute inset-0 rounded-xl hover:ring-2 hover:ring-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-600"
                data-testid="show-approved-payments" aria-label={ui("Paiements validés")} onClick={()=>{
                  setReferenceFilter(""); setStatusFilter("approved"); setActiveTab("payments");
                  paymentsRequest.reload();
                  requestAnimationFrame(()=>document.querySelector('[data-testid="payment-status-filter"]')?.scrollIntoView({block:"center"}));
                }} />
            </div>
            <Kpi
              icon={Wallet}
              label={ui("Matchs en cache")}
              value={safeNumber(stats.matches_in_cache)}
              accent="rose"
              mono
            />
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="h-auto flex flex-wrap justify-start gap-1 bg-neutral-100">
            <TabsTrigger value="quality" data-testid="tab-quality"><ShieldCheck className="mr-1.5 h-3.5 w-3.5" />{ui("Pilotage")}</TabsTrigger>
            <TabsTrigger value="daily" data-testid="tab-daily">Combinés du jour</TabsTrigger>
            <TabsTrigger value="journey" data-testid="tab-journey">{ui("Parcours visiteurs")}</TabsTrigger>
            <TabsTrigger value="ranking" data-testid="tab-ranking">{ui("Comparatif des pronostics")}</TabsTrigger>
            <TabsTrigger value="enrichment" data-testid="tab-enrichment"><EnrichmentTabLabel /></TabsTrigger>
            <TabsTrigger value="payments" data-testid="tab-payments">{ui("Paiements")}</TabsTrigger>
            <TabsTrigger value="gallery" data-testid="tab-gallery">Galerie</TabsTrigger>
            <TabsTrigger value="reviews" data-testid="tab-reviews">Avis clients</TabsTrigger>
            <TabsTrigger value="users" data-testid="tab-users">{ui("Utilisateurs")}</TabsTrigger>
            <TabsTrigger value="whatsapp-contacts" data-testid="tab-whatsapp-contacts"><MessageCircle className="mr-1.5 h-3.5 w-3.5" />{ui("Contacts WhatsApp")}</TabsTrigger>
            <TabsTrigger value="broadcast" data-testid="tab-broadcast">{ui("Envoi emails")}</TabsTrigger>
            <TabsTrigger value="auto-follower" data-testid="tab-auto-follower">
              <Sunrise className="h-3.5 w-3.5 mr-1.5" />{ui("Suiveur 7h")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="quality"><QualityControlPanel /></TabsContent>

          <TabsContent value="daily"><DailySelections request={dailyRequest} /></TabsContent>
          <TabsContent value="journey"><JourneyReport /></TabsContent>

          <TabsContent value="ranking"><RankingEvaluationPanel /></TabsContent>

          <TabsContent value="enrichment"><VisualAssetsPanel /><EnrichmentPanel /></TabsContent>
          <TabsContent value="payments">
            <Card className="bg-white border-neutral-200">
              <div className="px-5 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-heading font-bold text-slate-900">{ui("Demandes d’abonnement")}</h2>
                <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {ui("Référence")}
                  <input type="search" dir="ltr" placeholder="PE-1234ABCD" value={referenceFilter}
                    onChange={event => setReferenceFilter(event.target.value)} data-testid="payment-reference-filter"
                    className="min-h-10 w-44 rounded-lg border border-slate-300 px-3 font-mono uppercase" />
                </label>
                <Button type="button" variant="outline" data-testid="refresh-payments" disabled={paymentsRequest.loading}
                  onClick={()=>{ paymentsRequest.reload(); statsRequest.reload(); }}>
                  <RefreshCw className="me-2 h-4 w-4" />{ui("Actualiser les paiements")}
                </Button>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-40" data-testid="payment-status-filter">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">{ui("En attente")}</SelectItem>
                    <SelectItem value="approved">{ui("Confirmés")}</SelectItem>
                    <SelectItem value="rejected">{ui("Rejetés")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {statusFilter === "pending" && !paymentsRequest.loading && !paymentsRequest.error && <div className="space-y-3 border-b border-neutral-200 bg-slate-50 px-5 py-4"><p className="text-sm font-semibold">{paymentGroups.length} {ui("Dossiers")} · {payments.length} {ui("Tentatives")} · {paymentGroups.filter(g=>canContact(g.contact)).length} {ui("Contact autorisé")}</p><label className="block text-xs font-semibold text-slate-600">{ui("Message WhatsApp à préparer")}<textarea value={paymentContactMessage} onChange={e=>setPaymentContactMessage(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm" rows={3} /></label></div>}
              <div className="divide-y divide-neutral-100">
                {ref && !validRef ? <p className="p-5 text-sm text-slate-600">{ui("Référence")} · PE-1234ABCD</p> : paymentsRequest.loading || paymentsRequest.error ? <AdminLoadState resource={paymentsRequest} label={ui("Paiements indisponibles.")} /> : payments.length === 0 ? (
                  <div className="px-5 py-12 text-center text-slate-500">{ui("Aucun paiement")}</div>
                ) : paymentGroups.map(group => (
                  <section key={group.key} data-testid="payment-contact-group" className="px-3 py-2">
                    {statusFilter === "pending" && <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-2">
                      <div className="min-w-0"><p className="break-all text-sm font-bold text-slate-900">{group.rows[0]?.user_email || ui("Utilisateur")}</p><p className="text-xs text-slate-500">{group.rows.length} {ui("Tentatives")} · {canContact(group.contact) ? ui("Contact WhatsApp autorisé") : ui("Contact WhatsApp non autorisé ou absent")}</p></div>
                      {canContact(group.contact) && paymentContactMessage.trim() && <a data-testid="payment-whatsapp-contact" href={whatsappLink(group.contact,paymentContactMessage.trim())} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-700"><MessageCircle className="h-4 w-4"/> {ui("WhatsApp")}</a>}
                    </div>}
                    <details open={group.rows.length === 1 || statusFilter !== "pending" ? true : undefined}><summary className="cursor-pointer px-2 py-2 text-xs text-slate-600">{ui("Transactions")} · {group.rows.length}</summary>
                    {group.rows.map((p) => (
                  <div key={p.reference || p.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4" data-testid={`payment-row-${p.reference}`}>
                    <div className="min-w-0 basis-full break-words md:flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono font-bold text-sm text-slate-900">{p.reference}</span>
                        {p.payment_provider === "fedapay" && p.country === "SN" && p.requested_method === "free_sn"
                          ? <FreePaymentStatus payment={p} ui={ui} />
                          : p.payment_provider !== "stripe" && <Badge className={cn("border", STATUS_CLS[p.status])}>{p.status === "approved" ? ui("Paiement validé") : p.status}</Badge>}
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.user_email} · {p.created_at ? dayjs(p.created_at).format("DD MMM HH:mm") : "—"}
                      </div>
                    </div>
                    {p.payment_provider === "stripe" && <Badge variant="outline" className={STATUS_CLS[p.status]} data-testid="stripe-payment-status">
                      Stripe · {p.status === "approved" && p.activation_applied && p.stripe_verified_at
                        ? ui("Paiement validé") + " · " + dayjs(p.stripe_verified_at).format("DD/MM HH:mm")
                        : p.payment_status}
                    </Badge>}
                    {p.payment_provider === "manual_wero" && <div className="text-xs text-slate-600"><p>Wero · {p.status === "approved" ? ui("Confirmé") : p.status === "rejected" ? ui("Refusé") : p.customer_declared_at ? ui("Vérifier le justificatif WhatsApp et le virement") : ui("Virement attendu")}</p>{p.payer_name && <p>{p.payer_name} {p.payer_phone}</p>}</div>}
                    <div className="font-bold text-slate-900 font-mono">
                      {p.currency === "EUR" ? new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(Number(p.amount_minor || 0) / 100) : `${formatFcfa(p.amount_fcfa, p.amount_xof, p.amount)} FCFA`}
                    </div>
                    <Badge variant="outline" className="font-semibold">{(p.plan_name || p.plan_id || "").toUpperCase()}</Badge>
                    {p.status === "pending" && p.payment_provider !== "stripe" && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-700"
                          onClick={() => confirmPayment(p)}
                          disabled={actionLoading === p.reference}
                          title={p.payment_provider === "manual_wero" ? "Confirmer après vérification de la réception du montant sur le compte bancaire" : undefined}
                          data-testid={`confirm-btn-${p.reference}`}
                        >
                          {actionLoading === p.reference ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                          {p.payment_provider === "manual_wero" && <span className="ms-1">{ui("Confirmer")}</span>}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-rose-300 text-rose-700 hover:bg-rose-50"
                          onClick={() => rejectPayment(p.reference)}
                          disabled={actionLoading === p.reference}
                          data-testid={`reject-btn-${p.reference}`}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                    ))}</details>
                  </section>
                ))}
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="gallery"><TicketAdmin /></TabsContent>
          <TabsContent value="reviews"><ReviewAdmin /></TabsContent>
          <TabsContent value="users">
            <Card className="bg-white border-neutral-200">
              <div className="px-5 py-4 border-b border-neutral-200">
                <h2 className="font-heading font-bold text-slate-900">Utilisateurs{usersRequest.data ? ` (${users.length})` : ""}</h2>
              </div>
              <div className="divide-y divide-neutral-100 max-h-[600px] overflow-y-auto scrollbar-thin">
                <AdminLoadState resource={usersRequest} label={ui("Utilisateurs indisponibles.")} />
                {users.map((u) => (
                  <div key={u.id} className="px-5 py-3 flex items-center justify-between gap-4" data-testid={`user-row-${u.id}`}>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm text-slate-900 truncate">{u.name} {u.is_admin && <Badge className="ml-1 bg-orange-100 text-orange-700">admin</Badge>}</div>
                      <div className="text-xs text-slate-500 truncate">{u.email}</div>
                      <div className="mt-1 text-xs text-slate-500">WhatsApp : <span className="font-mono">{u.whatsapp_number || ui("Non renseigné")}</span> · {canContact(u) ? ui("Contact autorisé") : ui("Contact non autorisé")}</div>
                    </div>
                    <Badge variant="outline" className="font-semibold">{(u.subscription || "free").toUpperCase()}</Badge>
                    <div className="text-xs text-slate-400 hidden sm:block">{u.created_at ? dayjs(u.created_at).format("DD MMM YYYY") : "—"}</div>
                  </div>
                ))}
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="whatsapp-contacts">
            <AdminWhatsAppContacts />
          </TabsContent>

          <TabsContent value="broadcast">
            <Card className="bg-white border-neutral-200 p-6">
              <div className="flex items-center gap-2 mb-4">
                <Mail className="h-5 w-5 text-orange-600" />
                <h2 className="font-heading font-bold text-slate-900">{ui("Envoyer les picks du jour aux abonnés")}</h2>
              </div>
              <p className="text-sm text-slate-600 mb-6">
                  {ui("Envoie un email HTML aux abonnés Pro & Elite avec le combiné du jour de ton choix.")}
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="text-xs uppercase tracking-wider text-slate-600 font-bold mb-1.5 block">{ui("Type de combiné")}</label>
                  <Select value={comboTier} onValueChange={setComboTier}>
                    <SelectTrigger className="w-48" data-testid="broadcast-combo-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="safe">{ui("Sécurité (3 picks)")}</SelectItem>
                      <SelectItem value="balanced">{ui("Équilibre (4 picks)")}</SelectItem>
                      <SelectItem value="jackpot">{ui("Jackpot (5 picks)")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  onClick={broadcastPicks}
                  disabled={broadcasting}
                  className="wp-gradient-warm text-white border-0"
                  data-testid="broadcast-btn"
                >
                  {broadcasting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
                  {ui("Envoyer aux abonnés Pro/Elite")}
                </Button>
                <Button
                  onClick={testEmail}
                  variant="outline"
                  disabled={broadcasting}
                  data-testid="test-email-btn"
                >
                  {ui("Test email (à moi)")}
                </Button>
              </div>

              <div className="mt-8 pt-6 border-t border-neutral-200">
                <div className="flex items-center gap-2 mb-2">
                  <Mail className="h-5 w-5 text-emerald-600" />
                  <h3 className="font-heading font-bold text-slate-900">{ui("Pari de la semaine — Vendredi")}</h3>
                </div>
                <p className="text-sm text-slate-600 mb-4">
                  {ui("Envoie aux utilisateurs Free un teaser hebdomadaire montrant le 1er pick gratuit + les autres floutés. Levier de conversion idéal le vendredi.")}
                </p>
                <Button
                  onClick={broadcastFreeTeaser}
                  disabled={broadcasting}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  data-testid="broadcast-weekly-teaser-btn"
                >
                  {broadcasting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
                  {ui("Envoyer le pari de la semaine aux Free")}
                </Button>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="auto-follower">
            <Card className="bg-white border-neutral-200 p-6" data-testid="auto-follower-panel">
              <div className="flex items-center gap-2 mb-2">
                <Sunrise className="h-5 w-5 text-orange-600" />
                <h2 className="font-heading font-bold text-slate-900">{ui("Suiveur automatique — 7h Bénin")}</h2>
              </div>
              <p className="text-sm text-slate-600 mb-6">
                  {ui("Chaque matin à 7h00 (UTC+1), un email avec le combiné Équilibre du jour est envoyé automatiquement à tous les abonnés Pro/Elite ayant activé l'option. En parallèle, on prépare ici le message WhatsApp à blaster manuellement sur ton numéro support.")}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                <MiniStat label={ui("Date locale")} value={blast?.date || "—"} />
                <MiniStat label={ui("Abonnés actifs")} value={blast?.active_subscribers ?? "—"} accent="emerald" />
                <MiniStat label={ui("Cote du jour")} value={blast?.combo_total_odds || "—"} mono />
                <MiniStat label={ui("Picks")} value={blast?.legs_count || 0} />
              </div>

              <div className="flex flex-wrap gap-2 mb-6">
                <Button
                  onClick={() => runAutoFollower(true)}
                  variant="outline"
                  disabled={autoFollowerRunning}
                  data-testid="auto-follower-preview-btn"
                >
                  {autoFollowerRunning ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  {ui("Aperçu (sans envoi)")}
                </Button>
                <Button
                  onClick={() => runAutoFollower(false)}
                  className="wp-gradient-warm text-white border-0"
                  disabled={autoFollowerRunning}
                  data-testid="auto-follower-run-btn"
                >
                  {autoFollowerRunning ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
                  {ui("Envoyer maintenant aux abonnés")}
                </Button>
                <Button
                  onClick={loadBlast}
                  variant="ghost"
                  size="sm"
                  data-testid="auto-follower-refresh-btn"
                >
                  {ui("Rafraîchir")}
                </Button>
              </div>

              <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/60 p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="h-4 w-4 text-emerald-700" />
                    <span className="font-heading font-bold text-emerald-900 text-sm">{ui("Message WhatsApp à blaster")}</span>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={copyBlast}
                      disabled={!blast?.blast_text}
                      data-testid="auto-follower-copy-btn"
                    >
                      <Copy className="h-3.5 w-3.5 mr-1" /> {ui("Copier")}
                    </Button>
                    {whatsappBlastUrl ? (
                      <a href={whatsappBlastUrl} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" className="bg-[#25D366] hover:bg-[#1ebe5c] text-white" data-testid="auto-follower-whatsapp-btn">
                          <MessageCircle className="h-3.5 w-3.5 mr-1" /> {ui("Ouvrir WhatsApp")}
                        </Button>
                      </a>
                    ) : (
                      <Button
                        size="sm"
                        className="bg-slate-200 text-slate-400"
                        disabled
                        data-testid="auto-follower-whatsapp-btn"
                      >
                        <MessageCircle className="h-3.5 w-3.5 mr-1" /> {ui("Ouvrir WhatsApp")}
                      </Button>
                    )}
                  </div>
                </div>
                <AdminLoadState resource={blastRequest} label={ui("Aperçu WhatsApp indisponible.")} />
                {!blastRequest.loading && !blastRequest.error && <pre className="whitespace-pre-wrap text-xs text-slate-800 font-mono bg-white/70 border border-emerald-200 rounded-lg p-3 max-h-72 overflow-y-auto" data-testid="auto-follower-blast-text">
{blast?.blast_text || "Aperçu non encore généré. Clique sur \"Aperçu\" pour préparer le message du jour."}
                </pre>}
                <p className="text-[11px] text-emerald-800/80 mt-2">
                  {ui("💡 Astuce : crée une liste de diffusion WhatsApp avec les personnes ayant accepté les messages. Consulte l’onglet Contacts WhatsApp pour vérifier leurs autorisations et préparer une invitation à ta communauté.")}
                </p>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

function MiniStat({ label, value, accent, mono }) {
  const cls = {
    emerald: "text-emerald-700",
    orange: "text-orange-700",
  }[accent] || "text-slate-900";
  return (
    <div className="rounded-lg border border-neutral-200 bg-slate-50/60 p-3">
      <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">{label}</div>
      <div className={cn("font-heading font-extrabold text-lg mt-0.5", cls, mono && "font-mono")}>{value}</div>
    </div>
  );
}

function Kpi({ icon: Icon, label, value, sub, accent, mono }) {
  const cls = {
    orange: "bg-orange-50 text-orange-700 border-orange-200",
    rose: "bg-rose-50 text-rose-700 border-rose-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  }[accent];
  return (
    <Card className="bg-white border-neutral-200 p-4">
      <div className={cn("h-8 w-8 rounded-lg grid place-items-center border mb-3", cls)}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-0.5">{label}</div>
      <div className={cn("font-heading text-2xl font-extrabold text-slate-900", mono && "font-mono text-xl")}>{value}</div>
      {sub && <div className="text-xs text-slate-500 mt-0.5">{sub}</div>}
    </Card>
  );
}

function canContact(contact) {
  return contact?.whatsapp_marketing_opt_in === true && /^\+[1-9]\d{7,14}$/.test(contact?.whatsapp_number || "");
}

function whatsappLink(contact, message) {
  if (!canContact(contact)) return null;
  return `https://wa.me/${contact.whatsapp_number.slice(1)}?text=${encodeURIComponent(message)}`;
}

function dateLabel(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date.toLocaleDateString("fr-FR") : "—";
}

function AdminWhatsAppContacts() {
  const ui = useAdminText();
  const { user } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [pendingOnly,setPendingOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [message, setMessage] = useState("Bonjour ! Tu as accepté les messages WhatsApp de WinPulse. Souhaites-tu découvrir notre offre Pro ou recevoir une invitation à notre communauté privée ? Tu peux retirer cette autorisation depuis ton profil WinPulse.");

  useEffect(() => {
    let active = true;
    setData(null);
    if (!user?.is_admin) return () => { active = false; };
    setLoading(true);
    setError("");
    api.get("/admin/whatsapp-contacts", { params: { page, per_page: 50, search, contact_filter: filter, pending_only: pendingOnly } })
      .then(({ data: response }) => {
        if (!active) return;
        if (!Array.isArray(response?.items) || !Number.isSafeInteger(response?.total) || !Number.isSafeInteger(response?.total_pages)) {
          throw new Error("Réponse de contacts invalide.");
        }
        if (page > response.total_pages) {
          setPage(Math.max(1, response.total_pages));
          return;
        }
        setData(response);
      })
      .catch(err => {
        if (active) setError(typeof err?.response?.data?.detail === "string" ? err.response.data.detail : "Impossible de charger les contacts WhatsApp. Vérifie que le serveur a été mis à jour.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.id, user?.is_admin, page, search, filter, revision, pendingOnly]);

  async function copyNumber(number) {
    setNotice("");
    try {
      await navigator.clipboard.writeText(number);
      setNotice("Numéro copié.");
    } catch {
      setNotice("La copie automatique est indisponible. Sélectionne et copie le numéro affiché.");
    }
  }

  async function exportContacts() {
    if (exporting || !user?.is_admin) return;
    setExporting(true);
    setNotice("");
    setError("");
    let url;
    try {
      const response = await api.get("/admin/whatsapp-contacts/export", { params: { search, pending_only: pendingOnly }, responseType: "blob" });
      if (!String(response.headers?.["content-type"] || "").toLowerCase().includes("text/csv")) {
        throw new Error("Le serveur n’a pas renvoyé un CSV.");
      }
      url = URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `winpulse-contacts-whatsapp-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setNotice("Export téléchargé : uniquement les contacts autorisés correspondant à la recherche, sur toutes les pages.");
    } catch {
      setError("L’export a échoué. Vérifie ton accès administrateur et réessaie.");
    } finally {
      if (url) window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExporting(false);
    }
  }

  if (!user?.is_admin) return null;

  return (
    <Card className="space-y-5 border-neutral-200 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><MessageCircle className="h-5 w-5 text-emerald-600" />{ui("Contacts WhatsApp")}</h2>
          <p className="mt-1 text-sm text-slate-500">{ui("Numéros des inscrits, autorisations de contact et invitations à ta communauté.")}</p>
        </div>
        <Button type="button" variant="outline" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />{ui("Actualiser")}</Button>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label={ui("Liste de contacts")}>
        <Button type="button" variant={!pendingOnly?"default":"outline"} aria-pressed={!pendingOnly} onClick={()=>{setPendingOnly(false);setPage(1);setFilter("all");}}>{ui("Tous les contacts")}</Button>
        <Button type="button" data-testid="whatsapp-pending-payments-tab" variant={pendingOnly?"default":"outline"} aria-pressed={pendingOnly} onClick={()=>{setPendingOnly(true);setPage(1);setFilter("authorized");setMessage(PAYMENT_SUPPORT_MESSAGE);}}>{ui("Paiements en attente")}</Button>
      </div>
      {pendingOnly && <p className="text-sm text-slate-600">{ui("Clients ayant une demande de paiement en attente, regroupés par compte. Les autorisations de contact sont les mêmes que dans la liste générale.")}</p>}
      <form onSubmit={event => { event.preventDefault(); setSearch(searchInput.trim()); setPage(1); setRevision(value => value + 1); }} className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 text-xs font-semibold text-slate-600">{ui("Rechercher")}
          <Input className="mt-1 min-w-48" value={searchInput} onChange={event => setSearchInput(event.target.value)} maxLength={120} placeholder={ui("Nom, email ou numéro")} />
        </label>
        <label className="text-xs font-semibold text-slate-600">{ui("Autorisation")}
          <select className="mt-1 block h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={filter} onChange={event => { setFilter(event.target.value); setPage(1); }}>
            <option value="all">{ui("Tous les inscrits")}</option>
            <option value="authorized">{ui("Contact autorisé")}</option>
            <option value="not_authorized">{ui("Contact non autorisé")}</option>
            <option value="missing">{ui("Numéro absent ou invalide")}</option>
          </select>
        </label>
        <Button type="submit">{ui("Rechercher")}</Button>
      </form>

      <div className="rounded-lg bg-slate-50 p-3">
        <label className="block text-xs font-semibold text-slate-600">{ui("Message à préparer dans WhatsApp")}
          <textarea rows={3} maxLength={2000} className="mt-2 w-full rounded-md border border-slate-200 bg-white p-2 text-sm font-normal text-slate-700" value={message} onChange={event => setMessage(event.target.value)} />
        </label>
        <p className="mt-1 text-xs text-slate-500">{ui("Le bouton ouvre une conversation avec un brouillon. Tu décides de l’envoyer. Une invitation laisse la personne choisir de rejoindre le groupe.")}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">{data ? `${ui("Utilisateurs")} · ${data.total}` : ui("Chargement des contacts…")}</p>
        <Button type="button" variant="outline" onClick={exportContacts} disabled={loading || exporting || !data}><Download className="mr-2 h-4 w-4" />{exporting ? "Export…" : ui("Exporter les contacts autorisés")}</Button>
      </div>
      <p className="text-xs text-slate-500">{ui("L’export suit la recherche et l’onglet sélectionné. Il inclut uniquement les numéros ayant une autorisation active. Les anciens comptes sans numéro restent accessibles.")}</p>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{ui(notice)}</p>}
      {loading ? <p role="status" className="py-5 text-center text-sm text-slate-500">{ui("Chargement…")}</p> : data && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3">{ui("Utilisateur")}</th><th className="p-3">{ui("WhatsApp")}</th><th className="p-3">{ui("Autorisation")}</th><th className="p-3">{ui("Actions")}</th></tr></thead>
              <tbody>{data.items.map(contact => {
                const allowed = canContact(contact);
                const link = whatsappLink(contact, message.trim());
                return <tr key={contact.id} className="border-b border-slate-100 align-top">
                  <td className="p-3"><div className="font-semibold text-slate-800">{contact.name || ui("Sans nom")}</div><div className="break-all text-xs text-slate-500">{contact.email}</div><div className="mt-1 text-xs text-slate-500">{contact.subscription || "free"} · {ui("Inscrit le")} {dateLabel(contact.created_at)}</div></td>
                  <td className="whitespace-nowrap p-3 font-mono text-xs">{contact.whatsapp_number || ui("Non renseigné")}</td>
                  <td className="p-3"><span className={`inline-block rounded-full px-2 py-1 text-xs font-semibold ${allowed ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{allowed ? ui("Contact autorisé") : ui("Contact non autorisé")}</span><div className="mt-1 text-xs text-slate-500">{allowed ? `${ui("Accord le")} ${dateLabel(contact.whatsapp_opt_in_at)}` : contact.whatsapp_opt_out_at ? `${ui("Retirée le")} ${dateLabel(contact.whatsapp_opt_out_at)}` : ui("Aucune autorisation active")}</div></td>
                  <td className="p-3"><div className="flex flex-wrap gap-2">
                    {contact.whatsapp_number && <Button type="button" variant="outline" size="sm" aria-label={`${ui("Copier")} · ${contact.name || contact.email}`} onClick={() => copyNumber(contact.whatsapp_number)}><Copy className="mr-1 h-3.5 w-3.5" />{ui("Copier")}</Button>}
                    {link && message.trim() && <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"><MessageCircle className="h-3.5 w-3.5" />{ui("Contacter / inviter")}</a>}
                  </div></td>
                </tr>;
              })}</tbody>
            </table>
            {data.items.length === 0 && <p className="py-6 text-center text-sm text-slate-500">{ui("Aucun inscrit ne correspond à ces critères.")}</p>}
          </div>
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>{ui("Précédent")}</Button>
            <span className="text-xs text-slate-500">Page {data.page} / {data.total_pages}</span>
            <Button type="button" variant="outline" disabled={page >= data.total_pages} onClick={() => setPage(value => value + 1)}>{ui("Suivant")}</Button>
          </div>
        </>
      )}
    </Card>
  );
}

const QUALITY_ADMIN_COPY = {"fr": ["Pilotage de WinPulse", "Fiabilité et abonnements, à partir des données réellement enregistrées.", "Actualiser", "Contrôle léger", "Contrôle en cours…", "État du service", "Dernier contrôle", "Aucun contrôle disponible", "Rapport ancien : relance un contrôle.", "Automatisation désactivée sur le serveur.", "Audit quotidien", "Chargement…", "Indisponible. Réessaie.", "jours", "Demandes de paiement", "Paiements validés", "Montants validés dans l’application", "Premiers acheteurs", "Achats répétés", "Renouvellements observables", "Inscriptions → premier paiement", "Demandes → paiement validé", "Nouvelles inscriptions", "Inscriptions devenues payantes", "Lecture des chiffres", "Les ouvertures de la fenêtre de paiement ne sont pas des paiements. Le ratio des demandes concerne les demandes créées sur la période ; les paiements sont comptés à leur date de validation.", "Ces montants ne sont pas un rapprochement bancaire ni un bénéfice net. Les paiements manuels restent distingués de FedaPay.", "Les cohortes récentes évoluent encore. Sans dénominateur, aucun pourcentage n’est inventé.", "Renouvellements : fenêtre de même durée, décalée de 7 jours pour observer chaque échéance jusqu’au bout. Paiements avant expiration inclus.", "Paiements sans échéance historique connue", "FedaPay historique sans environnement enregistré", "FedaPay vérifiés", "Validations manuelles", "Aucune alerte détectée par ce contrôle.", "Les signaux navigateur sont des compteurs agrégés des utilisateurs connectés, pas un test complet de toutes les pages.", "Sain", "Attention", "Critique", "Inconnu", "Le contrôle est en cours ou temporairement indisponible.", "Échéances évaluées", "Renouvelées", "Paiements sans montant exploitable", "Gagnants et perdants restent dans l’historique public.", "La surveillance légère fonctionne toutes les 5 minutes lorsque le scheduler interne est actif. Elle ne contacte pas les bookmakers.", "Consultations de l’offre Pro", "Ouvertures du paiement", "Navigation : compteurs par jours UTC, avec visites répétées possibles. Ce ne sont pas des visiteurs uniques.", "Fenêtre des échéances"], "en": ["WinPulse control centre", "Reliability and subscriptions from recorded data.", "Refresh", "Lightweight check", "Checking…", "Service status", "Last check", "No check available", "Old report: run another check.", "Server automation is disabled.", "Daily audit", "Loading…", "Unavailable. Try again.", "days", "Payment requests", "Confirmed payments", "Amounts validated in the app", "First buyers", "Repeat purchases", "Observable renewals", "Signups → first payment", "Requests → confirmed payment", "New signups", "Signups that paid", "Reading the figures", "Opening checkout is not a payment. Request conversion uses requests created in the period; payments use their approval date.", "These amounts are not bank reconciliation or net profit. Manual approvals are separated from FedaPay.", "Recent cohorts are still evolving. No percentage is invented without a denominator.", "Renewals use a window of the same length shifted back seven days, giving every expiry a full grace period. Early payments count.", "Payments without a known historical expiry", "Historical FedaPay payments without recorded environment", "Verified FedaPay", "Manual approvals", "No alert detected by this check.", "Browser signals aggregate signed-in users; they are not a full test of every page.", "Healthy", "Warning", "Critical", "Unknown", "Check running or temporarily unavailable.", "Evaluated expiry cycles", "Renewed", "Payments without a usable amount", "Wins and losses remain in the public record.", "Lightweight monitoring runs every five minutes when the internal scheduler is active. It does not contact bookmakers.", "Pro offer views", "Checkout openings", "Navigation counts use UTC calendar days and may include repeat visits. These are not unique visitors.", "Expiry window"], "es": ["Control de WinPulse", "Fiabilidad y suscripciones según datos registrados.", "Actualizar", "Control ligero", "Comprobando…", "Estado del servicio", "Último control", "Sin controles disponibles", "Informe antiguo: ejecuta otro control.", "La automatización está desactivada.", "Auditoría diaria", "Cargando…", "No disponible. Reintenta.", "días", "Solicitudes de pago", "Pagos validados", "Importes validados en la aplicación", "Primeros compradores", "Compras repetidas", "Renovaciones observables", "Inscripciones → primer pago", "Solicitudes → pago validado", "Nuevas inscripciones", "Inscripciones que pagaron", "Interpretar cifras", "Abrir el pago no es pagar. La conversión usa las solicitudes creadas en el periodo; los pagos usan la fecha de validación.", "No es una conciliación bancaria ni un beneficio neto. Las aprobaciones manuales se separan de FedaPay.", "Las cohortes recientes siguen cambiando. Sin denominador no se inventa un porcentaje.", "Renovaciones: ventana de igual duración desplazada siete días para completar el margen de cada vencimiento. Incluye pagos anticipados.", "Pagos sin vencimiento histórico conocido", "FedaPay histórico sin entorno registrado", "FedaPay verificados", "Validaciones manuales", "Sin alertas detectadas por este control.", "Los errores del navegador se agregan para usuarios conectados; no prueban todas las páginas.", "Correcto", "Atención", "Crítico", "Desconocido", "Control en curso o no disponible.", "Vencimientos evaluados", "Renovados", "Pagos sin importe utilizable", "Ganados y perdidos permanecen en el historial público.", "Control cada cinco minutos con el planificador activo, sin contactar a las casas.", "Visitas a la oferta Pro", "Aperturas del pago", "Contadores por días UTC; pueden incluir visitas repetidas. No son visitantes únicos.", "Ventana de vencimientos"], "pt": ["Controlo WinPulse", "Fiabilidade e subscrições com dados registados.", "Atualizar", "Controlo ligeiro", "A verificar…", "Estado do serviço", "Último controlo", "Sem controlo disponível", "Relatório antigo: executa novo controlo.", "Automatização desativada.", "Auditoria diária", "A carregar…", "Indisponível. Tenta novamente.", "dias", "Pedidos de pagamento", "Pagamentos validados", "Montantes validados na aplicação", "Primeiros compradores", "Compras repetidas", "Renovações observáveis", "Inscrições → primeiro pagamento", "Pedidos → pagamento validado", "Novas inscrições", "Inscrições que pagaram", "Interpretar os números", "Abrir o pagamento não equivale a pagar. A conversão usa pedidos criados no período; os pagamentos usam a data de validação.", "Não é reconciliação bancária nem lucro líquido. As validações manuais são separadas da FedaPay.", "As coortes recentes ainda evoluem. Sem denominador não se inventa uma percentagem.", "Renovações: janela da mesma duração recuada sete dias para completar a margem de cada validade. Inclui pagamentos antecipados.", "Pagamentos sem validade histórica conhecida", "FedaPay histórico sem ambiente registado", "FedaPay verificados", "Validações manuais", "Sem alerta detetado neste controlo.", "Os sinais agregam utilizadores ligados; não são um teste completo de todas as páginas.", "Saudável", "Atenção", "Crítico", "Desconhecido", "Controlo em curso ou indisponível.", "Validades avaliadas", "Renovadas", "Pagamentos sem montante utilizável", "Ganhos e perdas continuam no histórico público.", "Controlo a cada cinco minutos com o agendador ativo, sem contactar casas.", "Visitas à oferta Pro", "Aberturas do pagamento", "Contadores por dias UTC com possíveis visitas repetidas. Não são visitantes únicos.", "Janela de validades"], "de": ["WinPulse-Steuerung", "Zuverlässigkeit und Abonnements aus erfassten Daten.", "Aktualisieren", "Leichte Prüfung", "Wird geprüft…", "Dienststatus", "Letzte Prüfung", "Keine Prüfung verfügbar", "Alter Bericht: erneut prüfen.", "Serverautomatisierung deaktiviert.", "Tägliche Prüfung", "Wird geladen…", "Nicht verfügbar. Erneut versuchen.", "Tage", "Zahlungsanfragen", "Bestätigte Zahlungen", "In der App bestätigte Beträge", "Erstkäufer", "Wiederholte Käufe", "Beobachtbare Verlängerungen", "Anmeldungen → erste Zahlung", "Anfragen → bestätigte Zahlung", "Neue Anmeldungen", "Anmeldungen mit Zahlung", "Zahlen verstehen", "Ein geöffnetes Zahlungsfenster ist keine Zahlung. Die Anfragenquote betrifft im Zeitraum erstellte Anfragen; Zahlungen zählen nach Bestätigungsdatum.", "Kein Bankabgleich und kein Nettogewinn. Manuelle Freigaben werden von FedaPay getrennt.", "Jüngere Kohorten verändern sich noch. Ohne Nenner wird keine Quote erfunden.", "Verlängerungen: gleich langes Fenster, um sieben Tage zurückversetzt für eine vollständige Nachfrist. Frühzahlungen zählen.", "Zahlungen ohne bekanntes historisches Ablaufdatum", "Historische FedaPay-Zahlungen ohne Umgebung", "Verifizierte FedaPay", "Manuelle Freigaben", "Keine Warnung bei dieser Prüfung.", "Browsersignale aggregieren angemeldete Nutzer und testen nicht jede Seite.", "Gesund", "Warnung", "Kritisch", "Unbekannt", "Prüfung läuft oder ist nicht verfügbar.", "Bewertete Ablaufzyklen", "Verlängert", "Zahlungen ohne nutzbaren Betrag", "Siege und Niederlagen bleiben öffentlich sichtbar.", "Leichte Prüfung alle fünf Minuten bei aktivem Scheduler, ohne Buchmacheraufrufe.", "Pro-Angebotsaufrufe", "Geöffnete Zahlungen", "Zähler nach UTC-Kalendertagen, möglicherweise mit Wiederholungen. Keine eindeutigen Besucher.", "Ablauffenster"], "ar": ["مركز تحكم WinPulse", "موثوقية واشتراكات بناءً على بيانات مسجلة.", "تحديث", "فحص خفيف", "جارٍ الفحص…", "حالة الخدمة", "آخر فحص", "لا يوجد فحص", "تقرير قديم: أعد الفحص.", "الأتمتة متوقفة على الخادم.", "الفحص اليومي", "جارٍ التحميل…", "غير متاح. أعد المحاولة.", "أيام", "طلبات الدفع", "مدفوعات مؤكدة", "مبالغ مؤكدة داخل التطبيق", "مشترون جدد", "مشتريات متكررة", "تجديدات قابلة للرصد", "التسجيل → أول دفع", "الطلبات → دفع مؤكد", "تسجيلات جديدة", "تسجيلات دفعت", "قراءة الأرقام", "فتح نافذة الدفع ليس دفعاً. النسبة تخص الطلبات المنشأة خلال الفترة؛ وتُحسب المدفوعات بتاريخ تأكيدها.", "ليست مطابقة مصرفية أو ربحاً صافياً. تُفصل الموافقات اليدوية عن FedaPay.", "الدفعات الحديثة لا تزال تتغير. لا تُختلق نسبة دون مقام.", "التجديدات ضمن نافذة مساوية المدة مؤخرة سبعة أيام لإكمال مهلة كل انتهاء. يشمل الدفع المبكر.", "مدفوعات بلا تاريخ انتهاء سابق معروف", "مدفوعات FedaPay سابقة بلا بيئة مسجلة", "FedaPay موثق", "موافقات يدوية", "لم يرصد الفحص تنبيهاً.", "إشارات المتصفح مجمعة للمستخدمين المتصلين وليست اختباراً لكل الصفحات.", "سليم", "تنبيه", "حرج", "غير معروف", "الفحص جارٍ أو غير متاح.", "دورات انتهاء مقيمة", "مجددة", "مدفوعات بلا مبلغ صالح", "تبقى النتائج الفائزة والخاسرة في السجل العام.", "فحص كل خمس دقائق عند تشغيل المجدول دون الاتصال بشركات المراهنة.", "مشاهدات عرض Pro", "مرات فتح الدفع", "عدادات حسب أيام UTC وقد تتكرر الزيارات. ليست زواراً فريدين.", "نافذة تواريخ الانتهاء"]};
const DIAGNOSTIC_LABELS = {
  fr: ["comptes touchés", "création", "lien", "dernier lot", "sans score archivé", "Réseau", "Stockage", "Fichiers", "Non classées"],
  en: ["affected accounts", "creation", "link", "last batch", "no archived score", "Network", "Storage", "Assets", "Unclassified"],
  de: ["betroffene Konten", "Erstellung", "Link", "letzte Prüfung", "ohne archiviertes Ergebnis", "Netzwerk", "Speicher", "Dateien", "Nicht zugeordnet"],
  es: ["cuentas afectadas", "creación", "enlace", "último lote", "sin marcador archivado", "Red", "Almacenamiento", "Archivos", "Sin clasificar"],
  pt: ["contas afetadas", "criação", "link", "último lote", "sem resultado arquivado", "Rede", "Armazenamento", "Ficheiros", "Sem classificação"],
  ar: ["حسابات متأثرة", "إنشاء", "رابط", "آخر دفعة", "بدون نتيجة مؤرشفة", "الشبكة", "التخزين", "الملفات", "غير مصنف"]
};
function QualityDetails({check, language}) {
  const d = check.details;
  if (!d || !check.value) return null;
  const w = DIAGNOSTIC_LABELS[language] || DIAGNOSTIC_LABELS.en;
  const lines = [];
  if (check.code === "payment_provider_errors" && d.affected_accounts) {
    lines.push(`FedaPay · 24 h · ${w[0]} ${d.affected_accounts}`);
    for (const [key, count] of Object.entries(d)) {
      const match = key.match(/^([A-Z]{2}|other)_(?:network|hosted)_(create|token)_(\d{3}|unknown)_/);
      if (match) lines.push([match[1], match[2] === "create" ? w[1] : w[2],
        match[3] !== "unknown" && "HTTP " + match[3], "× " + count].filter(Boolean).join(" · "));
    }
  } else if (check.code === "results_overdue" && d.checked > 0 && d.outside_provider_window != null) {
    lines.push(`${w[3]} · ${w[4]} ${d.outside_provider_window}/${d.checked}`);
  } else if (check.code === "browser_errors_today") {
    const labels = {network:w[5], storage:w[6], chunk:w[7], type_error:"TypeError", reference_error:"ReferenceError", syntax_error:"SyntaxError", unclassified:w[8]};
    for (const [key,label] of Object.entries(labels)) if (d[key]) lines.push(label+" × "+d[key]);
    const old = check.value - Object.keys(labels).reduce((sum,k)=>sum+(d[k]||0),0);
    if (old > 0) lines.push(w[8]+" × "+old);
  }
  return lines.map((line,i)=><span className="mt-1 block text-xs text-slate-600" key={i}>{line}</span>);
}

const QUALITY_CHECK_COPY = {"fr": ["Base de données", "Fraîcheur des cotes", "Erreurs de paiement récentes", "Activation de paiement à vérifier", "Résultats en attente depuis plus de 12 h", "Planificateur automatique", "Erreurs navigateur signalées aujourd’hui (UTC)"], "en": ["Database", "Odds freshness", "Recent payment errors", "Payment activation needs review", "Results pending over 12 hours", "Automatic scheduler", "Browser errors reported today (UTC)"], "es": ["Base de datos", "Actualidad de cuotas", "Errores de pago recientes", "Revisar activación de pago", "Resultados pendientes más de 12 h", "Planificador automático", "Errores del navegador de hoy (UTC)"], "pt": ["Base de dados", "Atualidade das cotas", "Erros de pagamento recentes", "Rever ativação do pagamento", "Resultados pendentes há mais de 12 h", "Agendador automático", "Erros do navegador hoje (UTC)"], "de": ["Datenbank", "Quotenaktualität", "Jüngste Zahlungsfehler", "Zahlungsaktivierung prüfen", "Ergebnisse über 12 Stunden ausstehend", "Automatischer Scheduler", "Heute gemeldete Browserfehler (UTC)"], "ar": ["قاعدة البيانات", "حداثة المعاملات", "أخطاء دفع حديثة", "تفعيل دفع يحتاج مراجعة", "نتائج معلقة أكثر من 12 ساعة", "المجدول الآلي", "أخطاء المتصفح المبلغة اليوم (UTC)"]};

function QualityControlPanel() {
  const {
    user
  } = useAuth();
  const i18n = usePageLanguage();
  const w = QUALITY_ADMIN_COPY[i18n.language] || QUALITY_ADMIN_COPY.fr;
  const names = QUALITY_CHECK_COPY[i18n.language] || QUALITY_CHECK_COPY.fr;
  const [days, setDays] = useState(30),
    [retry, setRetry] = useState(0),
    [checking, setChecking] = useState(false);
  const [state, setState] = useState({
    key: null,
    loading: true
  });
  const alive = useRef(false);
  const key = `${user?.id}:${days}`;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!user?.is_admin) return undefined;
    let active = true;
    let flight = null;
    const load = async () => {
      if (flight || document.hidden) return;
      const controller = new AbortController();
      flight = controller;
      setState(old => ({
        ...old,
        key,
        loading: true
      }));
      const results = await Promise.allSettled([api.get(`/admin/quality/status`, {
        signal: controller.signal,
        timeout: 8000
      }), api.get(`/admin/quality/business?days=${days}`, {
        signal: controller.signal,
        timeout: 25000
      }), api.get('/admin/health-monitor/latest', {
        signal: controller.signal,
        timeout: 8000
      })]);
      if (active && !controller.signal.aborted) setState({
        key,
        loading: false,
        status: results[0].status === 'fulfilled' ? results[0].value.data : null,
        business: results[1].status === 'fulfilled' ? results[1].value.data : null,
        audit: results[2].status === 'fulfilled' ? results[2].value.data : null
      });
      flight = null;
    };
    load();
    const timer = window.setInterval(load, 60000);
    document.addEventListener('visibilitychange', load);
    return () => {
      active = false;
      flight?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [key, days, retry, user?.is_admin]);
  if (!user?.is_admin) return null;
  const visible = state.key === key ? state : {};
  const data = visible.business;
  const report = visible.status;
  const audit = visible.audit;
  const number = value => value !== null && value !== undefined && Number.isFinite(Number(value)) ? i18n.formatNumber(Number(value), {
    maximumFractionDigits: 2
  }) : '—';
  const percent = value => value == null ? '—' : `${number(value)} %`;
  const date = value => value && Number.isFinite(new Date(value).getTime()) ? i18n.formatDate(value, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  }) : '—';
  const statuses = {
    healthy: w[35],
    warning: w[36],
    critical: w[37],
    unknown: w[38],
    never_run: w[7]
  };
  const codes = ['database', 'odds_freshness', 'payment_provider_errors', 'activation_pending', 'results_overdue', 'scheduler', 'browser_errors_today'];
  const metric = (label, value, sub) => <div key={label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs leading-5 text-slate-500">{label}</p><strong className="mt-2 block break-words font-mono text-2xl text-slate-900">{value}</strong>{sub && <p className="mt-2 text-xs leading-5 text-slate-500">{sub}</p>}</div>;
  return <section data-testid="quality-control" className="space-y-6" dir={i18n.direction}>
  <header className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-2xl font-bold text-slate-900">{w[0]}</h2><p className="mt-2 text-sm text-slate-500">{w[1]}</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={visible.loading} onClick={() => setRetry(n => n + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${visible.loading ? 'animate-spin' : ''}`} />{w[2]}</button><button type="button" data-testid="quality-check" disabled={checking} onClick={async () => {
          setChecking(true);
          try {
            await api.post('/admin/quality/check', {}, {
              timeout: 55000
            });
            if (alive.current) setRetry(n => n + 1);
          } catch {
            if (alive.current) toast.error(w[39]);
          } finally {
            if (alive.current) setChecking(false);
          }
        }} className="min-h-11 rounded-xl bg-orange-600 px-4 text-sm font-bold text-white disabled:opacity-50">{checking ? w[4] : w[3]}</button></div></header>
  <ResultSyncPanel onUpdated={() => setRetry(n => n + 1)} />
  <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" data-testid="quality-status"><div className="flex flex-wrap justify-between gap-2"><h3 className="text-xl font-bold">{w[5]}</h3><span className="text-sm text-slate-500">{w[6]} : {date(report?.checked_at)}</span></div>
   {!report ? <p className="mt-3 text-sm" role="status">{visible.loading ? w[11] : w[12]}</p> : <><p className={`mt-3 text-sm font-bold ${report.status === 'healthy' && !report.stale ? 'text-emerald-700' : 'text-amber-800'}`}>{statuses[report.stale ? "unknown" : report.status] || w[38]}{report.stale && ` · ${w[8]}`}</p>{report.scheduler_enabled === false && <p className="mt-2 text-sm text-amber-800">{w[9]}</p>}<div className="mt-4 grid gap-2 sm:grid-cols-2">{(report.checks || []).map(check => <div key={check.code} className="flex min-w-0 items-start justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm"><span className="min-w-0 break-words">{names[codes.indexOf(check.code)] || w[38]}{check.value != null && <bdi className="ms-2 font-mono font-bold">{number(check.value)}</bdi>}<QualityDetails check={check} language={i18n.language} /></span><span className={`text-xs font-bold ${check.status === 'healthy' ? 'text-emerald-700' : check.status === 'critical' ? 'text-rose-700' : 'text-amber-800'}`}>{statuses[check.status] || w[38]}</span></div>)}</div></>}
   <p className="mt-4 text-xs leading-6 text-slate-500">{w[44]}<br />{w[34]}</p><p className="mt-3 border-t border-slate-200 pt-3 text-xs leading-6 text-slate-500">{w[10]} : {date(audit?.started_at)} · {audit?.overall_status ? statuses[audit.overall_status] || w[38] : w[7]}</p></div>
  <div className="flex flex-wrap gap-2">{[7, 30, 90].map(n => <button type="button" key={n} aria-pressed={days === n} onClick={() => setDays(n)} className={`min-h-11 rounded-xl border px-4 text-sm font-bold ${days === n ? 'border-orange-300 bg-orange-50 text-orange-800' : 'border-slate-200 text-slate-600'}`}>{n} {w[13]}</button>)}</div>
  {!data ? <p role="status" className="text-sm text-slate-500">{visible.loading ? w[11] : w[12]}</p> : <><div className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="quality-business">
   {metric(w[45], number(data.navigation?.pro_views))}{metric(w[46], number(data.navigation?.checkout_openings))}{metric(w[14], number(data.checkout_requests))}{metric(w[15], number(data.confirmed_payments), `${w[31]} : ${number(data.verified_fedapay)} · ${w[32]} : ${number(data.manual_approved)}`)}{metric(w[16], `${number(data.confirmed_amount_xof)} XOF`, data.confirmed_amount_eur ? `${number(data.confirmed_amount_eur)} EUR` : undefined)}{metric(w[17], number(data.first_buyers))}{metric(w[18], number(data.repeat_purchases))}{metric(w[19], percent(data.renewal_percent), `${w[40]} : ${number(data.renewal_cycles_due)} · ${w[41]} : ${number(data.renewal_cycles_renewed)}`)}{metric(i18n.t("Premier renouvellement après 30 jours"), percent(data.first_30d_renewal_percent), `${number(data.first_30d_renewed)} / ${number(data.first_30d_due)} · ${i18n.t("Fenêtre de 7 jours terminée")}`)}{metric(w[20], percent(data.signup_to_paid_percent), `${w[22]} : ${number(data.new_registrations)} · ${w[23]} : ${number(data.new_registrations_paid)}`)}{metric(w[21], percent(data.checkout_to_paid_percent), `${number(data.checkout_requests_paid)} / ${number(data.checkout_requests)}`)}
  </div><div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-6 text-slate-500"><h3 className="mb-2 text-base font-bold text-slate-900">{w[24]}</h3><p>{w[25]}</p><p className="mt-2">{w[47]}</p><p className="mt-2">{w[26]}</p><p className="mt-2">{w[27]}</p><p className="mt-2">{w[28]}<br />{w[48]} : {date(data.renewal_from)} → {date(data.renewal_to)}</p><p className="mt-3">{w[29]} : {number(data.payments_missing_expiry)}<br />{w[30]} : {number(data.fedapay_unknown_environment)}<br />{w[42]} : {number(data.payments_missing_amount)}</p></div></>}
 </section>;
}

const ENRICHMENT_COPY = {"fr": ["Sources et modèles", "Actualiser", "Collecter et entraîner en observation", "Lancement demandé. Les quotas restent respectés.", "Un traitement est déjà actif.", "Source indisponible. Réessaie.", "Résultats observés", "Portraits avec licence vérifiée", "Dernière collecte", "Clé API-Sports configurée", "Clé tennis optionnelle configurée", "Oui", "Non", "Les sources sont indépendantes du catalogue : une donnée manquante ne retire aucun match.", "Modèles en observation", "Aucun modèle entraîné pour le moment. Le moteur actuel reste utilisé.", "Matchs d’entraînement", "Échantillon de test rétrospectif", "Brier du modèle", "Brier du marché", "Comparaison prospective", "Aucune comparaison prospective disponible pour ce modèle.", "Les tests rétrospectifs supposent les résultats disponibles le lendemain UTC. Ils ne prouvent pas que le modèle bat les bookmakers. Les probabilités en observation ne remplacent aucun pronostic public.", "Les mesures prospectives utilisent une première prévision figée avant le début du match, puis le résultat confirmé.", "Historique insuffisant", "Prêt en observation", "Échec d’entraînement", "Automatisation désactivée : utilise le bouton de collecte.", "Consommation locale du quota aujourd’hui (UTC)", "Chargement…", "Source", "État", "Des statistiques avancées peuvent rester absentes selon les droits du fournisseur. La clé tennis optionnelle utilise le plan choisi chez ce fournisseur ; ce site ne souscrit aucun abonnement.", "Non mesuré"], "en": ["Sources and models", "Refresh", "Collect and train in shadow mode", "Run requested. Provider quotas still apply.", "A job is already active.", "Source unavailable. Try again.", "Observed results", "Portraits with verified licences", "Last collection", "API-Sports key configured", "Optional tennis key configured", "Yes", "No", "Sources are independent of the catalogue: missing data never removes a match.", "Models in shadow mode", "No trained model yet. The current engine remains in use.", "Training fixtures", "Retrospective test sample", "Model Brier", "Market Brier", "Prospective comparison", "No prospective comparison for this model yet.", "Retrospective tests assume results available the following UTC day. They do not prove bookmaker outperformance. Shadow probabilities do not replace public picks.", "Prospective measures use a first forecast frozen before kickoff and a confirmed result.", "Insufficient history", "Shadow ready", "Training failed", "Automation disabled: use the collection button.", "Local quota usage today (UTC)", "Loading…", "Source", "Status", "Advanced statistics may remain unavailable under provider access rules. The optional tennis key uses your selected provider plan; this site purchases no subscription.", "Not measured"], "es": ["Fuentes y modelos", "Actualizar", "Recopilar y entrenar en observación", "Ejecución solicitada. Se respetan las cuotas.", "Ya hay un proceso activo.", "Fuente no disponible. Reintenta.", "Resultados observados", "Retratos con licencia verificada", "Última recopilación", "Clave API-Sports configurada", "Clave opcional de tenis configurada", "Sí", "No", "Las fuentes son independientes del catálogo: la falta de datos no elimina partidos.", "Modelos en observación", "Aún no hay modelo entrenado. Se mantiene el motor actual.", "Partidos de entrenamiento", "Muestra de prueba retrospectiva", "Brier del modelo", "Brier del mercado", "Comparación prospectiva", "Aún no hay comparación prospectiva para este modelo.", "Las pruebas retrospectivas suponen resultados disponibles al día siguiente UTC. No demuestran superar a las casas. No reemplazan los pronósticos públicos.", "Las medidas prospectivas usan la primera previsión registrada antes del inicio y el resultado confirmado.", "Historial insuficiente", "Listo en observación", "Entrenamiento fallido", "Automatización desactivada: usa el botón.", "Consumo local de cuota hoy (UTC)", "Cargando…", "Fuente", "Estado", "Las estadísticas avanzadas dependen del acceso del proveedor. La clave opcional de tenis usa tu plan; el sitio no contrata ninguna suscripción.", "Sin medir"], "pt": ["Fontes e modelos", "Atualizar", "Recolher e treinar em observação", "Execução pedida. As cotas mantêm-se.", "Já existe um processo ativo.", "Fonte indisponível. Tenta novamente.", "Resultados observados", "Retratos com licença verificada", "Última recolha", "Chave API-Sports configurada", "Chave opcional de ténis configurada", "Sim", "Não", "As fontes são independentes do catálogo: dados em falta não retiram jogos.", "Modelos em observação", "Ainda sem modelo treinado. Mantém-se o motor atual.", "Jogos de treino", "Amostra de teste retrospetivo", "Brier do modelo", "Brier do mercado", "Comparação prospetiva", "Sem comparação prospetiva para este modelo.", "Os testes retrospetivos assumem resultados disponíveis no dia seguinte UTC. Não provam superioridade às casas. Não substituem os palpites públicos.", "As medidas prospetivas usam a primeira previsão registada antes do jogo e o resultado confirmado.", "Histórico insuficiente", "Pronto em observação", "Falha no treino", "Automatização desativada: usa o botão.", "Consumo local da cota hoje (UTC)", "A carregar…", "Fonte", "Estado", "Estatísticas avançadas dependem do acesso do fornecedor. A chave de ténis usa o teu plano; o site não contrata subscrições.", "Não medido"], "de": ["Quellen und Modelle", "Aktualisieren", "Daten sammeln und im Schattenmodus trainieren", "Lauf angefordert. Kontingente gelten weiterhin.", "Ein Vorgang läuft bereits.", "Quelle nicht verfügbar. Erneut versuchen.", "Beobachtete Ergebnisse", "Porträts mit geprüfter Lizenz", "Letzte Erfassung", "API-Sports-Schlüssel konfiguriert", "Optionaler Tennisschlüssel konfiguriert", "Ja", "Nein", "Quellen sind vom Katalog getrennt: fehlende Daten entfernen kein Spiel.", "Modelle im Schattenmodus", "Noch kein trainiertes Modell. Das bisherige System bleibt aktiv.", "Trainingsspiele", "Retrospektive Teststichprobe", "Modell-Brier", "Markt-Brier", "Prospektiver Vergleich", "Noch kein prospektiver Vergleich für dieses Modell.", "Retrospektive Tests nehmen Ergebnisse am folgenden UTC-Tag an. Kein Nachweis einer Überlegenheit gegenüber Buchmachern. Keine öffentlichen Tipps werden ersetzt.", "Prospektive Messungen nutzen die erste vor Spielbeginn gespeicherte Prognose und ein bestätigtes Ergebnis.", "Historie unzureichend", "Im Schattenmodus bereit", "Training fehlgeschlagen", "Automatisierung deaktiviert: Schaltfläche verwenden.", "Lokaler Kontingentverbrauch heute (UTC)", "Wird geladen…", "Quelle", "Status", "Erweiterte Statistiken hängen von den Zugriffsrechten ab. Der optionale Tennisschlüssel nutzt deinen Tarif; die Seite schließt kein Abonnement ab.", "Nicht gemessen"], "ar": ["المصادر والنماذج", "تحديث", "جمع البيانات والتدريب في وضع المراقبة", "طُلب التشغيل مع احترام الحصص.", "توجد عملية نشطة بالفعل.", "المصدر غير متاح. أعد المحاولة.", "نتائج مرصودة", "صور بتراخيص موثقة", "آخر جمع", "مفتاح API-Sports مضبوط", "مفتاح التنس الاختياري مضبوط", "نعم", "لا", "المصادر مستقلة عن الكتالوج: نقص البيانات لا يحذف مباراة.", "نماذج في وضع المراقبة", "لا يوجد نموذج مدرب بعد. يبقى المحرك الحالي.", "مباريات التدريب", "عينة اختبار بأثر رجعي", "Brier للنموذج", "Brier للسوق", "مقارنة مستقبلية", "لا توجد مقارنة مستقبلية لهذا النموذج بعد.", "تفترض الاختبارات الرجعية توفر النتيجة في اليوم التالي UTC. لا تثبت التفوق على الشركات ولا تستبدل التوقعات العامة.", "تستخدم القياسات المستقبلية أول توقع محفوظ قبل البداية ونتيجة مؤكدة.", "السجل غير كاف", "جاهز للمراقبة", "فشل التدريب", "الأتمتة متوقفة: استخدم زر الجمع.", "استخدام الحصة المحلي اليوم (UTC)", "جارٍ التحميل…", "المصدر", "الحالة", "تعتمد الإحصاءات المتقدمة على صلاحيات المزود. يستخدم مفتاح التنس خطتك المختارة ولا يشترك الموقع في أي خدمة.", "غير مقاس"]};

function EnrichmentTabLabel(){const {language}=usePageLanguage();return (ENRICHMENT_COPY[language]||ENRICHMENT_COPY.fr)[0];}
function EnrichmentPanel(){
 const {user}=useAuth();const i18n=usePageLanguage();const w=ENRICHMENT_COPY[i18n.language]||ENRICHMENT_COPY.fr;
 const [state,setState]=useState({owner:null,data:null,error:false});const [retry,setRetry]=useState(0);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');
 useEffect(()=>{if(!user?.is_admin)return undefined;let active=true;const controller=new AbortController();
  api.get('/admin/enrichment/status',{signal:controller.signal,timeout:15000}).then(({data})=>{if(active)setState({owner:user.id,data,error:false});}).catch(()=>{if(active)setState({owner:user.id,data:null,error:true});});
  return()=>{active=false;controller.abort();};},[user?.id,user?.is_admin,retry]);
 if(!user?.is_admin)return null;
 const data=state.owner===user.id?state.data:null;const failed=state.owner===user.id&&state.error;const sources=Array.isArray(data?.sources)?data.sources:[];
 const capabilities=sources.find(s=>s._id==='capabilities');const cycle=sources.find(s=>s._id==='last_cycle');
 const number=value=>value!=null&&Number.isFinite(Number(value))?i18n.formatNumber(Number(value),{maximumFractionDigits:4}):'—';
 const date=value=>value&&Number.isFinite(new Date(value).getTime())?i18n.formatDate(value,{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
 const flag=value=>value===true?w[11]:value===false?w[12]:'—';
 return <section className="space-y-5" data-testid="enrichment-panel" dir={i18n.direction}>
  <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold">{w[0]}</h2><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setRetry(n=>n+1)} className="min-h-11 rounded-xl border px-4 text-sm font-bold">{w[1]}</button><button type="button" disabled={busy} onClick={async()=>{setBusy(true);try{const {data}=await api.post('/admin/enrichment/refresh',{}, {timeout:10000});setNotice(data.queued?w[3]:w[4]);}catch{setNotice(w[5]);}finally{setBusy(false);}}} className="min-h-11 rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" data-testid="enrichment-run">{w[2]}</button></div></header>
  <p className="text-sm leading-6 text-slate-500">{w[13]}</p>{notice&&<p role="status" className="rounded-xl bg-orange-50 p-3 text-sm text-orange-800">{notice}</p>}
  {!data?<p role="status" className="text-sm">{failed?w[5]:w[29]}</p>:<>
   <div className="grid grid-cols-2 gap-3"><div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">{w[6]}</p><strong className="mt-2 block font-mono text-2xl">{number(data.results)}</strong></div><div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">{w[7]}</p><strong className="mt-2 block font-mono text-2xl">{number(data.media)}</strong></div></div>
   <div className="rounded-2xl border bg-white p-4 text-sm leading-7"><p>{w[8]} : {date(cycle?.finished_at)}</p><p>{w[9]} : {flag(capabilities?.apisports_key_configured)}</p><p>{w[10]} : {flag(capabilities?.tennis_key_configured)}</p>{data.scheduler_enabled===false&&<p className="mt-2 text-amber-800">{w[27]}</p>}<p className="mt-3 text-xs leading-6 text-slate-500">{w[32]}</p></div>
   <div className="grid gap-3 sm:grid-cols-2">{(data.provider_status||[]).map(provider=><div key={provider._id} className="min-w-0 rounded-xl border p-3 text-xs leading-6 text-slate-500"><p className="break-words font-bold text-slate-900">{provider._id.replace('source:','')}</p><p>{w[31]} : {provider.status} {provider.http_status?`(HTTP ${provider.http_status})`:''}</p><p>{date(provider.checked_at)}</p></div>)}</div>
   <details className="rounded-xl border p-4"><summary className="min-h-11 cursor-pointer text-sm font-bold">{w[28]}</summary>{(data.usage||[]).map(row=><p key={row._id} className="break-words text-xs leading-6 text-slate-500">{row._id.replace(/:\d{4}-\d{2}-\d{2}$/,'')} : {number(row.calls)}</p>)}</details>
   <h3 className="text-xl font-bold">{w[14]}</h3><p className="text-xs leading-6 text-slate-500">{w[22]}</p>
   {!data.models?.length?<p className="rounded-xl border p-4 text-sm">{w[15]}</p>:<div className="grid gap-4 lg:grid-cols-2">{data.models.map(model=>{const prospective=(data.prospective||[]).find(r=>r._id===model._id);return <article key={model._id} className="min-w-0 rounded-2xl border bg-white p-4"><h4 className="break-words text-lg font-bold">{model.sport_key}</h4><p className="mt-1 text-xs text-orange-700">{model.status==='shadow_ready'?w[25]:model.status==='training_failed'?w[26]:w[24]} · {model.model_type||'—'}</p><p className="mt-3 text-sm">{w[16]} : {number(model.fixtures)}</p><p className="mt-1 text-xs text-slate-500">{w[17]} : {number(model.retrospective?.n)}</p><div className="mt-4 border-t pt-3 text-xs leading-6"><h5 className="font-bold">{w[20]}</h5>{prospective?<><p>n = {number(prospective.n)}</p><p>{w[18]} : {number(prospective.model_brier)}</p><p>{w[19]} : {number(prospective.market_brier)}</p></>:<p className="text-slate-500">{w[21]}</p>}</div><p className="mt-3 text-xs text-slate-500">{date(model.as_of)}</p></article>;})}</div>}
   <p className="text-xs leading-6 text-slate-500">{w[23]}</p>
  </>}
 </section>;
}

const RESULT_SYNC_COPY = {"fr": {"title": "Synchronisation des résultats", "intro": "Le contrôle léger vérifie l’alerte. Ce bouton recherche les scores et confirme les résultats récupérables.", "start": "Synchroniser les résultats", "refresh": "Actualiser le bilan", "requesting": "Demande en cours…", "loading": "Chargement…", "queued": "Demande envoyée. Le traitement se poursuit en arrière-plan.", "already": "Un traitement est déjà demandé. Consulte le bilan.", "unknownRequest": "Demande non confirmée. Actualise le bilan avant de réessayer.", "missingRoute": "Les routes de synchronisation sont absentes. Déploie le dernier server.py sur Railway.", "access": "Accès administrateur requis. Reconnecte-toi.", "error": "Bilan indisponible. Vérifie les journaux Railway.", "rate": "Trop de demandes. Patiente cinq minutes avant de relancer.", "overdue": "Pronostics en attente > 12 h", "matches": "Matchs distincts concernés", "old": "Pronostics en attente > 3 jours", "last": "Dernier passage", "checked": "Vérifiés dans le dernier lot", "updated": "Résultats confirmés dans le lot", "noScore": "Sans score final dans le lot", "outside": "Hors fenêtre API, sans archive trouvée dans le lot", "unsupported": "Marchés non évaluables dans le lot", "errors": "Erreurs dans le lot", "never": "Pas encore enregistré", "running": "Traitement en cours sur cette instance", "idle": "Aucun traitement local en cours", "polling": "Bilan actualisé toutes les 15 secondes pendant cinq minutes après une demande.", "honest": "Un pronostic sans résultat vérifiable reste en attente. Aucun gagnant ou perdant n’est inventé et aucun ancien pari n’est supprimé.", "providers": "Diagnostic des compétitions", "provider": "Compétition", "state": "État de la dernière tentative", "http": "HTTP", "available": "Disponible", "provider_error": "Erreur fournisseur", "network_error": "Erreur réseau", "invalid_response": "Réponse invalide", "local_budget_reached": "Plafond local atteint", "quotaHelp": "Un plafond local ou fournisseur atteint peut retarder la récupération. Les réglages du rattrapage figurent dans la notice backend.", "timeout_retry_next_batch": "Temps maximal atteint : reprise au prochain lot", "already_running": "Déjà en cours", "already_running_elsewhere": "Déjà en cours sur une autre instance", "noReport": "Aucun bilan de synchronisation enregistré.", "next": "Le total compte les pronostics ; plusieurs marchés peuvent appartenir au même match. Les autres chiffres concernent le dernier lot.", "notCompleted": "Matchs pas encore confirmés terminés", "batch": "Taille maximale d’un lot", "stale": "Dernier bilan indisponible : les chiffres ci-dessous sont les derniers reçus.", "retryDate": "Prochaine tentative au plus tôt", "fresh": "Bilan reçu"}, "en": {"title": "Result synchronisation", "intro": "The lightweight check reads the alert. This button retrieves scores and confirms recoverable results.", "start": "Synchronise results", "refresh": "Refresh report", "requesting": "Requesting…", "loading": "Loading…", "queued": "Request sent. Processing continues in the background.", "already": "Processing has already been requested. Check the report.", "unknownRequest": "Request not confirmed. Refresh the report before retrying.", "missingRoute": "Synchronisation routes are missing. Deploy the latest server.py on Railway.", "access": "Administrator access required. Sign in again.", "error": "Report unavailable. Check Railway logs.", "rate": "Too many requests. Wait five minutes before retrying.", "overdue": "Predictions pending > 12 h", "matches": "Distinct affected matches", "old": "Predictions pending > 3 days", "last": "Last run", "checked": "Checked in last batch", "updated": "Confirmed in last batch", "noScore": "No final score in batch", "outside": "Outside API window, no archive found in batch", "unsupported": "Unsupported markets in batch", "errors": "Errors in batch", "never": "Not recorded yet", "running": "Processing on this instance", "idle": "No local processing running", "polling": "Report refreshes every 15 seconds for five minutes after a request.", "honest": "Unverifiable results remain pending. Wins and losses are never invented and old picks are never deleted.", "providers": "Competition diagnostics", "provider": "Competition", "state": "Last attempt status", "http": "HTTP", "available": "Available", "provider_error": "Provider error", "network_error": "Network error", "invalid_response": "Invalid response", "local_budget_reached": "Local limit reached", "quotaHelp": "A local or provider limit can delay recovery. See the backend instructions for recovery settings.", "timeout_retry_next_batch": "Timed out: retry in next batch", "already_running": "Already running", "already_running_elsewhere": "Running on another instance", "noReport": "No synchronisation report recorded.", "next": "The total counts predictions; several markets may belong to one match. Other figures describe the last batch.", "notCompleted": "Not confirmed finished yet", "batch": "Maximum batch size", "stale": "Latest report unavailable: figures below are the last received.", "retryDate": "Next attempt no earlier than", "fresh": "Report received"}, "es": {"title": "Sincronización de resultados", "intro": "La comprobación ligera lee la alerta. Este botón busca marcadores y confirma resultados recuperables.", "start": "Sincronizar resultados", "refresh": "Actualizar informe", "requesting": "Solicitando…", "loading": "Cargando…", "queued": "Solicitud enviada. El proceso continúa en segundo plano.", "already": "Ya hay una solicitud. Consulta el informe.", "unknownRequest": "Solicitud sin confirmar. Actualiza el informe antes de reintentar.", "missingRoute": "Faltan las rutas de sincronización. Despliega el último server.py en Railway.", "access": "Acceso de administrador requerido. Vuelve a iniciar sesión.", "error": "Informe no disponible. Consulta los registros de Railway.", "rate": "Demasiadas solicitudes. Espera cinco minutos.", "overdue": "Pronósticos pendientes > 12 h", "matches": "Partidos distintos afectados", "old": "Pronósticos pendientes > 3 días", "last": "Última ejecución", "checked": "Revisados en el último lote", "updated": "Confirmados en el último lote", "noScore": "Sin marcador final en el lote", "outside": "Fuera de la ventana API, sin archivo en el lote", "unsupported": "Mercados no evaluables en el lote", "errors": "Errores en el lote", "never": "Aún no registrado", "running": "Proceso en esta instancia", "idle": "Sin proceso local activo", "polling": "Informe actualizado cada 15 segundos durante cinco minutos tras una solicitud.", "honest": "Los resultados no verificables siguen pendientes. No se inventan victorias o derrotas ni se borran pronósticos antiguos.", "providers": "Diagnóstico de competiciones", "provider": "Competición", "state": "Estado del último intento", "http": "HTTP", "available": "Disponible", "provider_error": "Error del proveedor", "network_error": "Error de red", "invalid_response": "Respuesta inválida", "local_budget_reached": "Límite local alcanzado", "quotaHelp": "Un límite local o del proveedor puede retrasar la recuperación. Consulta la guía del backend.", "timeout_retry_next_batch": "Tiempo agotado: reintento en el próximo lote", "already_running": "Ya en curso", "already_running_elsewhere": "En curso en otra instancia", "noReport": "Sin informe de sincronización registrado.", "next": "El total cuenta pronósticos; un partido puede tener varios mercados. Las otras cifras corresponden al último lote.", "notCompleted": "Sin final confirmado", "batch": "Tamaño máximo del lote", "stale": "Informe reciente no disponible: se muestran los últimos datos recibidos.", "retryDate": "Próximo intento no antes de", "fresh": "Informe recibido"}, "pt": {"title": "Sincronização de resultados", "intro": "A verificação leve lê o alerta. Este botão procura resultados finais e confirma os recuperáveis.", "start": "Sincronizar resultados", "refresh": "Atualizar relatório", "requesting": "A solicitar…", "loading": "A carregar…", "queued": "Pedido enviado. O processamento continua em segundo plano.", "already": "Já existe um pedido. Consulta o relatório.", "unknownRequest": "Pedido não confirmado. Atualiza o relatório antes de tentar novamente.", "missingRoute": "Faltam as rotas de sincronização. Publica o server.py mais recente no Railway.", "access": "É necessário acesso de administrador. Inicia sessão novamente.", "error": "Relatório indisponível. Consulta os registos do Railway.", "rate": "Demasiados pedidos. Aguarda cinco minutos.", "overdue": "Prognósticos pendentes > 12 h", "matches": "Jogos distintos afetados", "old": "Prognósticos pendentes > 3 dias", "last": "Última execução", "checked": "Verificados no último lote", "updated": "Confirmados no último lote", "noScore": "Sem resultado final no lote", "outside": "Fora da janela API, sem arquivo no lote", "unsupported": "Mercados não avaliáveis no lote", "errors": "Erros no lote", "never": "Ainda não registado", "running": "A processar nesta instância", "idle": "Sem processamento local ativo", "polling": "Relatório atualizado a cada 15 segundos durante cinco minutos após um pedido.", "honest": "Resultados não verificáveis continuam pendentes. Não são inventadas vitórias ou derrotas nem apagados prognósticos antigos.", "providers": "Diagnóstico das competições", "provider": "Competição", "state": "Estado da última tentativa", "http": "HTTP", "available": "Disponível", "provider_error": "Erro do fornecedor", "network_error": "Erro de rede", "invalid_response": "Resposta inválida", "local_budget_reached": "Limite local atingido", "quotaHelp": "Um limite local ou do fornecedor pode atrasar a recuperação. Consulta as instruções do backend.", "timeout_retry_next_batch": "Tempo esgotado: nova tentativa no próximo lote", "already_running": "Já em curso", "already_running_elsewhere": "Em curso noutra instância", "noReport": "Sem relatório de sincronização registado.", "next": "O total conta prognósticos; um jogo pode ter vários mercados. As outras métricas são do último lote.", "notCompleted": "Fim ainda não confirmado", "batch": "Tamanho máximo do lote", "stale": "Relatório recente indisponível: são mostrados os últimos dados recebidos.", "retryDate": "Próxima tentativa não antes de", "fresh": "Relatório recebido"}, "de": {"title": "Ergebnisse synchronisieren", "intro": "Die leichte Prüfung liest die Warnung. Diese Schaltfläche ruft Spielstände ab und bestätigt verfügbare Ergebnisse.", "start": "Ergebnisse synchronisieren", "refresh": "Bericht aktualisieren", "requesting": "Anfrage läuft…", "loading": "Wird geladen…", "queued": "Anfrage gesendet. Die Verarbeitung läuft im Hintergrund weiter.", "already": "Eine Anfrage liegt bereits vor. Bericht prüfen.", "unknownRequest": "Anfrage nicht bestätigt. Vor einem neuen Versuch den Bericht aktualisieren.", "missingRoute": "Synchronisationsrouten fehlen. Aktuelle server.py auf Railway bereitstellen.", "access": "Administratorzugang erforderlich. Erneut anmelden.", "error": "Bericht nicht verfügbar. Railway-Protokolle prüfen.", "rate": "Zu viele Anfragen. Fünf Minuten warten.", "overdue": "Tipps ausstehend > 12 Std.", "matches": "Verschiedene betroffene Spiele", "old": "Tipps ausstehend > 3 Tage", "last": "Letzter Durchlauf", "checked": "Im letzten Stapel geprüft", "updated": "Im letzten Stapel bestätigt", "noScore": "Kein Endstand im Stapel", "outside": "Außerhalb des API-Fensters, kein Archivfund im Stapel", "unsupported": "Nicht auswertbare Märkte im Stapel", "errors": "Fehler im Stapel", "never": "Noch nicht erfasst", "running": "Verarbeitung auf dieser Instanz", "idle": "Keine lokale Verarbeitung aktiv", "polling": "Bericht nach einer Anfrage fünf Minuten lang alle 15 Sekunden aktualisiert.", "honest": "Nicht überprüfbare Ergebnisse bleiben offen. Gewinne und Verluste werden nicht erfunden, alte Tipps nicht gelöscht.", "providers": "Wettbewerbsdiagnose", "provider": "Wettbewerb", "state": "Status des letzten Versuchs", "http": "HTTP", "available": "Verfügbar", "provider_error": "Anbieterfehler", "network_error": "Netzwerkfehler", "invalid_response": "Ungültige Antwort", "local_budget_reached": "Lokales Limit erreicht", "quotaHelp": "Ein lokales oder Anbieterlimit kann den Abruf verzögern. Einstellungen stehen in der Backend-Anleitung.", "timeout_retry_next_batch": "Zeitlimit: neuer Versuch im nächsten Stapel", "already_running": "Bereits aktiv", "already_running_elsewhere": "Auf anderer Instanz aktiv", "noReport": "Noch kein Synchronisationsbericht erfasst.", "next": "Die Summe zählt Tipps; mehrere Märkte können zu einem Spiel gehören. Andere Werte beziehen sich auf den letzten Stapel.", "notCompleted": "Spielende noch nicht bestätigt", "batch": "Maximale Stapelgröße", "stale": "Aktueller Bericht nicht verfügbar: letzte empfangene Werte werden angezeigt.", "retryDate": "Nächster Versuch frühestens", "fresh": "Bericht empfangen"}, "ar": {"title": "مزامنة النتائج", "intro": "الفحص الخفيف يقرأ التنبيه. هذا الزر يجلب النتائج ويؤكد ما يمكن التحقق منه.", "start": "مزامنة النتائج", "refresh": "تحديث التقرير", "requesting": "جارٍ إرسال الطلب…", "loading": "جارٍ التحميل…", "queued": "أُرسل الطلب. تستمر المعالجة في الخلفية.", "already": "يوجد طلب معالجة بالفعل. راجع التقرير.", "unknownRequest": "لم يتأكد الطلب. حدّث التقرير قبل المحاولة مجدداً.", "missingRoute": "مسارات المزامنة غير متاحة. انشر أحدث server.py على Railway.", "access": "يلزم دخول المسؤول. سجّل الدخول مجدداً.", "error": "التقرير غير متاح. راجع سجلات Railway.", "rate": "طلبات كثيرة. انتظر خمس دقائق.", "overdue": "توقعات معلقة لأكثر من 12 ساعة", "matches": "مباريات مختلفة متأثرة", "old": "توقعات معلقة لأكثر من 3 أيام", "last": "آخر معالجة", "checked": "فُحصت في آخر دفعة", "updated": "تأكدت في آخر دفعة", "noScore": "بلا نتيجة نهائية في الدفعة", "outside": "خارج نافذة API دون أرشيف في الدفعة", "unsupported": "أسواق لا يمكن تقييمها في الدفعة", "errors": "أخطاء الدفعة", "never": "لم يُسجل بعد", "running": "المعالجة جارية على هذه النسخة", "idle": "لا توجد معالجة محلية جارية", "polling": "يُحدث التقرير كل 15 ثانية لمدة خمس دقائق بعد الطلب.", "honest": "تبقى النتائج غير القابلة للتحقق معلقة. لا تُختلق انتصارات أو خسائر ولا تُحذف التوقعات القديمة.", "providers": "تشخيص البطولات", "provider": "البطولة", "state": "حالة آخر محاولة", "http": "HTTP", "available": "متاح", "provider_error": "خطأ المزود", "network_error": "خطأ الشبكة", "invalid_response": "استجابة غير صالحة", "local_budget_reached": "بلوغ الحد المحلي", "quotaHelp": "قد يؤخر حد محلي أو حد المزود الاسترجاع. راجع دليل الخادم للإعدادات.", "timeout_retry_next_batch": "انتهت المهلة: المحاولة في الدفعة التالية", "already_running": "جارٍ بالفعل", "already_running_elsewhere": "جارٍ على نسخة أخرى", "noReport": "لم يُسجل تقرير مزامنة بعد.", "next": "المجموع يحسب التوقعات؛ قد تضم المباراة عدة أسواق. الأرقام الأخرى تخص آخر دفعة.", "notCompleted": "لم يتأكد انتهاء المباراة", "batch": "الحد الأقصى لحجم الدفعة", "stale": "التقرير الأخير غير متاح: تُعرض آخر الأرقام المستلمة.", "retryDate": "المحاولة التالية ليست قبل", "fresh": "استُلم التقرير"}};

function resultSyncErrorKind(error) {
    const status = error?.response?.status;
    return status === 404 || status === 405 ? "missingRoute" : status === 401 || status === 403 ? "access" : status === 429 ? "rate" : "error";
}

function ResultSyncPanel({ onUpdated }) {
  const { user } = useAuth();
  const i18n = usePageLanguage();
  const words = RESULT_SYNC_COPY[i18n.language] || RESULT_SYNC_COPY.fr;
  const owner = user?.is_admin && user?.id ? String(user.id) : "";
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const onUpdatedRef = useRef(onUpdated); onUpdatedRef.current = onUpdated;
  const mounted = useRef(false), postController = useRef(null), posting = useRef(false);
  const [report, setReport] = useState({ owner: "", data: null, error: null, loading: false });
  const [notice, setNotice] = useState(null), [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0), [monitor, setMonitor] = useState(0);
  const lastRun = useRef(null), monitorDeadline = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; postController.current?.abort(); };
  }, []);
  useEffect(() => {
    postController.current?.abort(); posting.current = false;
    setBusy(false); setNotice(null); setMonitor(0); lastRun.current = null;
  }, [owner]);
  useEffect(() => {
    if (!owner) return undefined;
    let active = true, inFlight = false;
    const controller = new AbortController();
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      setReport(previous => ({ owner, data: previous.owner === owner ? previous.data : null, error: null, loading: true }));
      try {
        const { data } = await api.get("/admin/results-sync/status", { signal: controller.signal, timeout: 15000 });
        if (!data || !data.last_run || typeof data.last_run !== "object") throw new Error("Invalid result report");
        if (!active || controller.signal.aborted) return;
        setReport({ owner, data, error: null, loading: false });
        const stamp = data.last_run.last_run_at || null;
        if (stamp && lastRun.current !== stamp) onUpdatedRef.current?.();
        lastRun.current = stamp;
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setReport(previous => ({ owner, data: previous.owner === owner ? previous.data : null, error: resultSyncErrorKind(error), loading: false }));
      } finally { inFlight = false; }
    };
    load();
    const timer = monitor ? setInterval(() => {
      if (Date.now() >= monitorDeadline.current) { setMonitor(0); return; }
      load();
    }, 15000) : null;
    return () => { active = false; controller.abort(); if (timer) clearInterval(timer); };
  }, [owner, retry, monitor]);
  if (!owner) return null;
  const visible = report.owner === owner ? report : { data: null, loading: true, error: null };
  const data = visible.data, batch = data?.last_run;
  const number = value => value == null || !Number.isFinite(Number(value)) ? "—" : new Intl.NumberFormat(i18n.locale || "fr-FR").format(Number(value));
  const date = value => { const parsed = new Date(value); return !value || !Number.isFinite(parsed.getTime()) ? words.never : new Intl.DateTimeFormat(i18n.locale || "fr-FR", { dateStyle: "short", timeStyle: "short" }).format(parsed); };
  const metric = (label, value) => <div key={label} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"><p className="break-words text-sm leading-6 text-slate-600">{label}</p><p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">{number(value)}</p></div>;
  const start = async () => {
    if (posting.current || ownerRef.current !== owner) return;
    posting.current = true; setBusy(true); setNotice(null);
    const controller = new AbortController(); postController.current = controller;
    try {
      const { data: response } = await api.post("/admin/results-sync", {}, { signal: controller.signal, timeout: 15000 });
      if (typeof response?.queued !== "boolean") throw new Error("Unconfirmed request");
      if (!mounted.current || ownerRef.current !== owner) return;
      setNotice(response.queued ? "queued" : "already");
      monitorDeadline.current = Date.now() + 300000;
      setMonitor(value => value + 1); setRetry(value => value + 1);
    } catch (error) {
      if (mounted.current && ownerRef.current === owner && !controller.signal.aborted) {
        const kind = resultSyncErrorKind(error);
        setNotice(kind === "error" ? "unknownRequest" : kind);
      }
    } finally {
      if (mounted.current && ownerRef.current === owner) { posting.current = false; setBusy(false); }
    }
  };
  return <section dir={i18n.direction} className="min-w-0 rounded-2xl border border-orange-200 bg-orange-50/40 p-4 sm:p-6" data-testid="results-sync-panel">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 flex-1"><h3 className="text-xl font-extrabold text-slate-900">{words.title}</h3><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{words.intro}</p></div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <button type="button" data-testid="results-sync-refresh" onClick={() => { setRetry(value => value + 1); onUpdatedRef.current?.(); }} disabled={visible.loading} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 disabled:opacity-50 sm:flex-none"><RefreshCw className={`h-4 w-4 shrink-0 ${visible.loading ? "animate-spin" : ""}`} />{words.refresh}</button>
        <button type="button" data-testid="results-sync-start" onClick={start} disabled={busy || data?.running || visible.loading || visible.error === "access" || visible.error === "missingRoute"} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50 sm:flex-none">{busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <RefreshCw className="h-4 w-4 shrink-0" />}{busy ? words.requesting : words.start}</button>
      </div>
    </header>
    {notice && <p role="status" className={`mt-4 rounded-xl border p-3 text-sm leading-6 ${notice === "queued" || notice === "already" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{words[notice]}</p>}
    {visible.error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm leading-6 text-rose-900">{words[visible.error]}{data && <span className="mt-1 block">{words.stale}</span>}</p>}
    {!data ? <p className="mt-4 text-sm text-slate-500" role="status">{visible.loading ? words.loading : words.noReport}</p> : <>
      <div className="mt-5 grid gap-3 sm:grid-cols-3" data-testid="results-sync-totals">{metric(words.overdue, data.pending_over_12h)}{metric(words.matches, data.distinct_matches_over_12h)}{metric(words.old, data.pending_over_3days)}</div>
      <p className="mt-3 text-sm leading-6 text-slate-600">{words.next}</p>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm leading-6 text-slate-600"><p><strong>{words.last} :</strong> {date(batch?.last_run_at)}</p><p className={data.running ? "font-semibold text-orange-800" : "text-slate-500"}>{data.running ? words.running : words.idle}</p><p>{words.batch} : {number(data.batch_limit)}</p></div>
      {batch?.status && <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{words[batch.status] || batch.status}</p>}
      {batch?.last_run_at ? <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="results-sync-last-batch">{[["checked", "checked"], ["updated", "updated"], ["noScore", "no_score"], ["outside", "outside_provider_window"], ["notCompleted", "not_completed"], ["unsupported", "unsupported_market"], ["errors", "errors"]].map(([label, key]) => metric(words[label], batch[key]))}</div> : <p className="mt-4 text-sm text-slate-500">{words.noReport}</p>}
      {Object.keys(data.providers || {}).length > 0 && <details className="mt-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"><summary className="min-h-8 cursor-pointer text-sm font-bold text-slate-800">{words.providers}</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">{Object.entries(data.providers).map(([key, provider]) => <article key={key} className="min-w-0 rounded-xl bg-slate-50 p-3 text-sm leading-6"><p className="break-all font-semibold text-slate-900">{words.provider} : {key}</p><p>{words.state} : {words[provider.status] || provider.status || "—"}</p>{provider.http_status != null && <p>{words.http} : {provider.http_status}</p>}{provider.retry_at && <p>{words.retryDate} : {date(provider.retry_at)}</p>}</article>)}</div><p className="mt-3 text-xs leading-6 text-slate-500">{words.quotaHelp}</p></details>}
    </>}
    {!!monitor && <p role="status" className="mt-4 text-xs leading-6 text-slate-500">{words.polling}</p>}
    <p className="mt-4 border-t border-orange-200 pt-3 text-sm leading-6 text-slate-600">{words.honest}</p>
  </section>;
}


const VISUAL_ASSETS_COPY={
 fr:["Logos et portraits","Actualiser le bilan","Synchroniser les images","La recherche est lancée en arrière-plan. Actualise le bilan dans quelques instants.","Une synchronisation est déjà en cours.","Impossible de charger les images. Réessaie.","Sport","Disponibles","À rechercher","Aucune rencontre dans la fenêtre de synchronisation.","Images manquantes ou ambiguës","La couverture dépend des sources. Aucune image incertaine n’est attribuée à un joueur.","football","basket","tennis","hockey","baseball","football américain","Synchronisation automatique désactivée : vérifie la configuration du serveur.","Dernier passage"],
 en:["Logos and portraits","Refresh report","Sync images","Search started in the background. Refresh the report shortly.","A sync is already running.","Images could not be loaded. Try again.","Sport","Available","To find","No matches in the sync window.","Missing or ambiguous images","Coverage depends on providers. Uncertain images are never assigned to a player.","football","basketball","tennis","hockey","baseball","American football","Automatic sync is disabled: check server configuration.","Last run"],
 es:["Logotipos y retratos","Actualizar informe","Sincronizar imágenes","Búsqueda iniciada en segundo plano. Actualiza el informe en unos instantes.","Ya hay una sincronización en curso.","No se pudieron cargar las imágenes. Reintenta.","Deporte","Disponibles","Por buscar","No hay partidos en la ventana de sincronización.","Imágenes ausentes o ambiguas","La cobertura depende de los proveedores. No se asignan imágenes dudosas a un jugador.","fútbol","baloncesto","tenis","hockey","béisbol","fútbol americano","Sincronización automática desactivada: revisa la configuración.","Última ejecución"],
 pt:["Logos e retratos","Atualizar relatório","Sincronizar imagens","Pesquisa iniciada em segundo plano. Atualize o relatório em instantes.","Já existe uma sincronização em curso.","Não foi possível carregar as imagens. Tente novamente.","Desporto","Disponíveis","Por pesquisar","Sem jogos na janela de sincronização.","Imagens ausentes ou ambíguas","A cobertura depende dos fornecedores. Não são atribuídas imagens duvidosas a um jogador.","futebol","basquetebol","ténis","hóquei","basebol","futebol americano","Sincronização automática desativada: verifique a configuração.","Última execução"],
 de:["Logos und Porträts","Bericht aktualisieren","Bilder synchronisieren","Suche im Hintergrund gestartet. Aktualisiere den Bericht in Kürze.","Eine Synchronisierung läuft bereits.","Bilder konnten nicht geladen werden. Erneut versuchen.","Sport","Verfügbar","Zu suchen","Keine Spiele im Synchronisierungsfenster.","Fehlende oder mehrdeutige Bilder","Die Abdeckung hängt von den Anbietern ab. Unsichere Bilder werden keinem Spieler zugeordnet.","Fußball","Basketball","Tennis","Eishockey","Baseball","American Football","Automatische Synchronisierung deaktiviert: Serverkonfiguration prüfen.","Letzter Lauf"],
 ar:["الشعارات والصور","تحديث التقرير","مزامنة الصور","بدأ البحث في الخلفية. حدّث التقرير بعد قليل.","المزامنة قيد التنفيذ بالفعل.","تعذر تحميل الصور. حاول مجدداً.","الرياضة","متاحة","قيد البحث","لا توجد مباريات ضمن نافذة المزامنة.","صور مفقودة أو غير مؤكدة","تعتمد التغطية على المصادر. لا تنسب صورة غير مؤكدة إلى لاعب.","كرة القدم","كرة السلة","التنس","الهوكي","البيسبول","كرة القدم الأمريكية","المزامنة التلقائية معطلة: تحقق من إعدادات الخادم.","آخر تشغيل"]
};
function VisualAssetsPanel(){
 const i18n=usePageLanguage();const w=VISUAL_ASSETS_COPY[i18n.language]||VISUAL_ASSETS_COPY.fr;
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const requestRef=useRef(null);
 const sports={football:w[12],basketball:w[13],tennis:w[14],hockey:w[15],baseball:w[16],american_football:w[17]};
 const load=useCallback(async()=>{
   requestRef.current?.abort();const request=new AbortController();requestRef.current=request;
   setBusy(true);setMessage("");
   try{const r=await api.get('/admin/media/status',{signal:request.signal,timeout:15000});if(!request.signal.aborted)setData(r.data);}
   catch{if(!request.signal.aborted)setMessage(w[5]);}
   finally{if(!request.signal.aborted)setBusy(false);}
 },[w]);
 useEffect(()=>{load();return()=>requestRef.current?.abort();},[load]);
 const sync=async()=>{
   if(busy)return;
   const request=new AbortController();requestRef.current=request;
   setBusy(true);setMessage("");
   try{const r=await api.post('/admin/media/refresh',null,{signal:request.signal,timeout:15000});
     if(!request.signal.aborted)setMessage(r.data?.queued?w[3]:r.data?.status==='already_running'?w[4]:r.data?.status==='disabled'?w[18]:w[5]);}
   catch{if(!request.signal.aborted)setMessage(w[5]);}
   finally{if(!request.signal.aborted)setBusy(false);}
 };
 return <Card className="mb-6 min-w-0 rounded-2xl border-orange-200 p-4 sm:p-6" data-testid="visual-assets-admin">
  <h2 className="text-lg font-extrabold text-slate-900">{w[0]}</h2><p className="mt-2 text-sm leading-6 text-slate-500">{w[11]}</p>
  <div className="mt-4 flex flex-wrap gap-3"><Button onClick={load} disabled={busy} variant="outline" className="min-h-11"><RefreshCw className={cn("me-2 h-4 w-4",busy&&"animate-spin")}/>{w[1]}</Button><Button onClick={sync} disabled={busy||data?.running} className="min-h-11 bg-orange-600 text-white hover:bg-orange-700">{w[2]}</Button></div>
  {message&&<p role="status" className="mt-3 text-sm text-slate-600">{message}</p>}
  {data&&(!data.enabled||!data.scheduler_enabled)&&<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{w[18]}</p>}
  {data&&<div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(data.sports||{}).map(([sport,row])=><div key={sport} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4"><h3 className="font-bold text-slate-900">{sports[sport]||sport}</h3><p className="mt-2 text-sm text-emerald-700">{w[7]} : <b>{row.available} / {row.total}</b></p><p className="mt-1 text-sm text-slate-500">{w[8]} : <b>{row.missing}</b></p></div>)}</div>}
  {data&&Object.keys(data.sports||{}).length===0&&<p className="mt-4 text-sm text-slate-500">{w[9]}</p>}
  {data?.last_run?.checked_at&&<p className="mt-3 text-xs text-slate-500">{w[19]} : {new Intl.DateTimeFormat(i18n.locale,{dateStyle:'short',timeStyle:'short'}).format(new Date(data.last_run.checked_at))}</p>}
  {data?.missing_sample?.length>0&&<details className="mt-4 rounded-xl border border-slate-200 p-3"><summary className="min-h-8 cursor-pointer text-sm font-semibold text-slate-700">{w[10]}</summary><ul className="mt-3 space-y-2 text-sm text-slate-500">{data.missing_sample.map(row=><li key={row.key} className="break-words"><bdi>{row.name}</bdi> · {sports[row.sport]||row.sport}</li>)}</ul></details>}
 </Card>;
}


function RankingEvaluationPanel() {
  const ui = useAdminText();
  const [report, setReport] = useState(null);
  const [previous, setPrevious] = useState(null);
  const [formTrial, setFormTrial] = useState(null);
  const [priceRanking, setPriceRanking] = useState(null);
  const [marketCoverage, setMarketCoverage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const request = path => api.get(path, { signal: controller.signal, timeout: 14000 }).then(r => r.data);
    Promise.allSettled([
      request("/admin/prediction-comparison/ranking?days=30"),
      request("/admin/prediction-comparison/status?days=30"),
      request("/admin/predictions/football-market-coverage"),
      request("/admin/prediction-comparison/ranking?days=30&price_first=true"),
      request("/admin/prediction-comparison/form"),
    ]).then(([current, legacy, coverage, price, trial]) => {
      if (!controller.signal.aborted) setFormTrial(trial.status === "fulfilled" ? trial.value : null);
      if (controller.signal.aborted) return;
      setReport(current.status === "fulfilled" ? current.value : null);
      setPrevious(legacy.status === "fulfilled" ? legacy.value : null);
      setMarketCoverage(coverage.status === "fulfilled" ? coverage.value ?? null : null);
      setPriceRanking(price.status === "fulfilled" ? price.value : null);
      setLoading(false);
    });
    return () => controller.abort();
  }, [revision]);
  const number = value => value == null ? "—" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value);
  const percent = value => value == null ? "—" : `${number(value)} %`;
  const cells = data => [number(data?.bets), percent(data?.win_rate), percent(data?.roi), number(data?.net_per_100_events)];
  const rows = report ? [
    ["Pronostic publié", report.arms.baseline],
    ["Classement sélectif", report.arms.challenger],
    ["Publié · mêmes matchs joués", report.same_event_arms.baseline],
    ["Sélectif · mêmes matchs joués", report.same_event_arms.challenger],
  ] : [];
  return <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7" data-testid="ranking-evaluation">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h2 className="text-xl font-bold text-slate-900">{ui("Le classement sélectif à l’essai")}</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{ui("Football · 30 derniers jours. Les deux choix sont enregistrés avant le coup d’envoi. Le site continue à publier ses pronostics habituels pendant la comparaison.")}</p></div>
      <Button variant="outline" disabled={loading} onClick={() => setRevision(n => n+1)}>{ui("Actualiser")}</Button>
    </div>
    <ForecastAudit revision={revision} />
    <FootballTrial revision={revision} />
    {formTrial && <section data-testid="form-trial" className="mt-4 rounded-2xl border border-slate-200 p-4 text-sm">
      <h3 className="font-bold">Forme des équipes · suivi sur 30 jours</h3>
      <p className="my-2">Bzzoiro · {formTrial.forms} fiches avec forme récente · {formTrial.squads} avec infos sur les effectifs</p>
      <p className="text-xs text-slate-500">{formTrial.checked_at ? new Date(formTrial.checked_at).toLocaleString("fr-FR") : "Collecte en attente"}{formTrial.paused && " · Collecte en pause"}</p>
      <p className="mt-3">{formTrial.tracked} matchs suivis · {formTrial.all.n} scores confirmés · {formTrial.reported.n} avec absences signalées</p>
      {formTrial.all.n > 0 && <div className="my-3 grid gap-2 sm:grid-cols-3">
        {[["Marché","market"],["Forme","form"],["Marché 80 % + forme 20 %","blend"]].map(([label,key])=>
          <div className="rounded-xl bg-slate-50 p-3" key={key}>{label}<strong className="block text-lg">{formTrial.all[key].toLocaleString("fr-FR",{minimumFractionDigits:4})}</strong></div>)}
      </div>}
      <p className="mt-2 text-xs leading-5 text-slate-600">Score de Brier sur les probabilités de victoire, de nul et de défaite. Plus il est bas, plus les prévisions sont précises. Les trois estimations sont enregistrées avant le coup d’envoi sur les mêmes matchs. Les absences servent au suivi et ne modifient pas les pronostics.</p>
      <ClosingTrial data={formTrial.closing} />
    </section>}
    {loading ? <p role="status" className="mt-5 text-sm text-slate-600">{ui("Chargement de la comparaison…")}</p>
      : !report ? <p role="alert" className="mt-5 text-sm text-slate-600">{ui("Le rapport est temporairement indisponible.")}</p>
      : <>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[["Matchs suivis", report.observed], ["Résultats confirmés", report.resolved], ["Matchs écartés par le test", report.passed]].map(([label, value]) =>
            <div key={label} className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><p className="text-sm text-slate-600">{ui(label)}</p><strong className="mt-1 block text-2xl text-slate-900">{number(value)}</strong></div>)}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-600">Couverture sur les résultats confirmés : <strong>{percent(report.coverage)}</strong> · {number(report.different_choices)} choix différents. {report.paired < report.min_review_pairs ? `Premier examen après ${report.min_review_pairs} matchs comparables ; l’échantillon est encore insuffisant.` : "Échantillon disponible pour examen ; aucun changement automatique."}</p>
        {report.paired_roi_interval && <p className="mt-3 text-sm text-slate-600">
          Écart de rendement sélectif − publié sur les mêmes matchs, intervalle estimé à 95 % :
          <strong> {number(report.paired_roi_interval.low)} à {number(report.paired_roi_interval.high)} points</strong>
          {" "}sur {number(report.paired_roi_interval.days)} jours. Si l’intervalle recouvre zéro, l’avantage reste incertain.
        </p>}
        {report.truncated && <p className="mt-3 text-sm text-amber-800">{ui("Le rapport est limité aux 10 000 observations les plus récentes.")}</p>}
        <div className="mt-5 overflow-x-auto">
          <table className="min-w-[39rem] w-full text-left text-sm">
            <thead className="text-slate-500"><tr>{["Comparaison", "Sélections", "Réussite", "Rendement", "Unités nettes / 100 matchs"].map(label => <th key={label} scope="col" className="border-b p-3">{ui(label)}</th>)}</tr></thead>
            <tbody>{rows.map(([label, data]) => <tr key={label}><th scope="row" className="border-b p-3 text-slate-900">{ui(label)}</th>{cells(data).map((value, i) => <td key={i} className="border-b p-3 tabular-nums">{value}</td>)}</tr>)}</tbody>
          </table>
        </div>
        {!!report.by_competition?.length && <div className="mt-5 overflow-x-auto">
          <table className="min-w-[35rem] w-full text-left text-sm">
            <caption className="mb-2 text-start font-bold text-slate-900">{ui("Par championnat · mêmes matchs joués")}</caption>
            <thead><tr>{["Championnat", "Matchs", "Réussite publiée", "Réussite sélective", "Rendement publié", "Rendement sélectif"].map(label => <th key={label} scope="col" className="border-b p-3">{ui(label)}</th>)}</tr></thead>
            <tbody>{report.by_competition.map(row => <tr key={row.competition}>
              <th scope="row" className="border-b p-3">{row.competition.replace(/^soccer_/, "").replaceAll("_", " ")}</th>
              {[number(row.paired), percent(row.baseline.win_rate), percent(row.challenger.win_rate), percent(row.baseline.roi), percent(row.challenger.roi)].map((value, index) => <td key={index} className="border-b p-3 tabular-nums">{value}</td>)}
            </tr>)}</tbody>
          </table>
        </div>}
        <p className="mt-4 text-xs leading-6 text-slate-500">{ui("Rendement simulé à une unité par sélection aux cotes enregistrées. Les remboursements ne comptent pas comme des victoires. Le résultat par 100 matchs inclut les matchs écartés, avec un résultat net de zéro pour ces matchs.")}</p>
      </>}
    {!loading && previous && <div className="mt-6 border-t pt-5 text-sm leading-6 text-slate-600">
      <h3 className="font-bold text-slate-900">{ui("Autre test : modèle de scores indépendant")}</h3>
      <p>{number(previous.resolved_pairs)} matchs évalués · rendement simulé du modèle de référence : {percent(previous.arms?.baseline?.roi_percent)} · modèle de scores : {percent(previous.arms?.challenger?.roi_percent)}.</p>
    </div>}
    {!loading && priceRanking && <section className="mt-6 border-t pt-5 text-sm leading-6 text-slate-600">
      <h3 className="font-bold text-slate-900">{ui("Test du classement par cote et probabilité")}</h3>
      <p>{number(priceRanking.observed)} matchs suivis · {number(priceRanking.paired)} matchs comparables.</p>
      {priceRanking.paired > 0 && <p>Rendement simulé sur les mêmes matchs · pronostic publié {percent(priceRanking.same_event_arms?.baseline?.roi)} · pilote {percent(priceRanking.same_event_arms?.challenger?.roi)}.</p>}
    </section>}
    {!loading && <FootballMarketCoverage report={marketCoverage} />}
  </section>;
}

function FootballMarketCoverage({ report }) {
  const ui = useAdminText();
  const competitions=report?.competitions ?? null;
  const totals=report?.totals || {};
  const marketNames = { h2h: "Résultat du match", totals: "Total de buts", btts: "Les deux équipes marquent", double_chance: "Double chance", draw_no_bet: "Remboursé si nul", spreads: "Handicap", team_totals: "Buts par équipe", h2h_h1: "Résultat mi-temps", totals_h1: "Buts 1re mi-temps", totals_h2: "Buts 2e mi-temps" };
  const groups = Object.entries(competitions || {});
  return <section className="mt-6 border-t pt-5" data-testid="football-market-coverage">
    <h3 className="font-bold text-slate-900">{ui("Qualité des données football")}</h3>
    <p className="mt-1 text-sm text-slate-600">{ui("Matchs à venir · données du cache, aucun appel fournisseur supplémentaire.")}</p>
    {report?.status==="warming" && <p className="mt-3 text-sm text-amber-800">{ui("Le catalogue est en cours de préparation. Réactualisez après son chargement.")}</p>}{report?.status==="ready" && <><div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">{[["Matchs",totals.matches],["Historiques suffisants",totals.history_ready],["Historique gratuit utilisé",totals.free_history_used],["Calcul indépendant disponible",totals.independent_estimate],["Sans cote fraîche",totals.missing_fresh_quote],["Historiques insuffisants",totals.missing_history],["Sans pronostic",totals.no_pick]].map(([label,value])=><div key={label} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-600">{ui(label)}</p><strong className="text-xl tabular-nums">{value ?? "—"}</strong></div>)}</div>
    <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[36rem] text-left text-sm"><thead><tr>{["Championnat","Matchs","Historique complet","Calcul indépendant","Cote fraîche","Sans sélection"].map(x=><th key={x} className="border-b p-2">{ui(x)}</th>)}</tr></thead><tbody>{groups.map(([league,row])=><tr key={league}><th className="border-b p-2 font-medium">{league.replace(/^soccer_/,"").replaceAll("_"," ")}</th>{["matches","history_ready","independent_estimate","fresh_quote","no_pick"].map(k=><td key={k} className="border-b p-2 tabular-nums">{row[k] ?? "—"}</td>)}</tr>)}</tbody></table></div>
    <h4 className="mt-5 font-bold">{ui("Consommation des fournisseurs")}</h4>
    {report.providers ? <div className="mt-2 grid gap-2 sm:grid-cols-3">{report.providers.map(p=><div key={p.name} className="rounded-xl border p-3 text-sm"><strong>{p.name}</strong><p>Utilisé : {p.used ?? "Non mesuré"}</p>{p.local_limit != null && <p>Plafond local : {p.local_limit} / jour</p>}{p.remaining != null && <p>Crédits restants : {p.remaining}</p>}{p.categories && Object.entries(p.categories).map(([name,value])=><p key={name}>{name} : {value}</p>)}</div>)}</div> : <p className="mt-2 text-sm text-slate-500">{ui("Compteurs indisponibles.")}</p>}
    {report.provider_status?.length>0 && <ul className="mt-3 space-y-1 text-xs text-slate-600">{report.provider_status.map(p=><li key={p._id}>{p._id.replace("source:","")} · {p.status || "Dernier cycle"} {p.checked_at ? " · "+new Date(p.checked_at).toLocaleString("fr-FR") : ""}{p.backoff_until ? " · Reprise après "+new Date(p.backoff_until).toLocaleString("fr-FR") : ""}</li>)}</ul>}
    <p className="mt-3 text-xs text-slate-500">Cache cotes : {report.source_cache_updated_at ? new Date(report.source_cache_updated_at).toLocaleString("fr-FR") : "Non renseigné"} · Âge du rapport : {report.cache_age_seconds ?? "—"} s · L’historique complet désigne un échantillon suffisant, pas toutes les statistiques du match.</p></>}
    <h3 className="mt-6 font-bold text-slate-900">{ui("Marchés de football par championnat")}</h3>
    <p className="mt-1 text-sm text-slate-600">{ui("Catalogue courant. Les totaux regroupent tous les seuils de buts.")}</p>
    {competitions === null ? <p role="status" className="mt-3 text-sm text-slate-600">{ui("Diagnostic indisponible.")}</p>
      : groups.length === 0 ? <p className="mt-3 text-sm text-slate-600">{ui("Aucun match couvert dans le catalogue courant.")}</p>
      : <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[36rem] text-left text-sm">
        <thead><tr>{["Championnat", "Marché", "Cote reçue", "Analysé", "Retenu"].map(label =>
          <th key={label} scope="col" className="border-b p-2">{ui(label)}</th>)}</tr></thead>
        {groups.map(([competition, group]) => <tbody key={competition}>{Object.entries(marketNames).map(([market, label], index) =>
          <tr key={competition + market}>
            {index === 0 && <th scope="rowgroup" rowSpan={Object.keys(marketNames).length} className="border-b p-2 align-top">
              {competition.replace(/^soccer_/, "").replaceAll("_", " ")} · {group.matches} matchs
            </th>}
            <th scope="row" className="border-b p-2 font-medium">{ui(label)}</th>
            {["received", "analyzed", "selected"].map(stage => <td key={stage} className="border-b p-2 tabular-nums">
              {group.markets?.[market]?.[stage] ?? "—"}
            </td>)}
          </tr>)}</tbody>)}
      </table></div>}
  </section>;
}

function JourneyReport() {
  const ui = useAdminText();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api.get("/admin/journey/summary", { signal: controller.signal, timeout: 14000 })
      .then(({ data }) => { if (!controller.signal.aborted) setReport(data); })
      .catch(() => { if (!controller.signal.aborted) setReport(null); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);
  const titles = { direct: "Direct / non renseigné", telegram: "Telegram", facebook: "Facebook", fb_analysis: "Facebook · Analyse", fb_pro: "Facebook · Offre Pro", instagram: "Instagram", tiktok: "TikTok", campaign: "Autre campagne" };
  const cols = [["visits", "Visites"], ["free_pick", "Aperçu vu"], ["signup", "Inscription terminée"], ["return", "Retour J+1 à J+7"], ["telegram", "Clic Telegram"], ["pro", "Offre Pro"], ["checkout", "Paiement demandé"], ["paid", "Paiement confirmé"], ["first_buyers", "Nouveaux clients payants"],["repeat_buyers","Clients avec réachat"]];
  const format = value => new Intl.NumberFormat("fr-FR").format(value || 0);
  const rows = report ? [["Total", report.totals], ...Object.entries(report.sources || {}).map(([key, values]) => [titles[key] || key, values])] : [];
  return <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7" data-testid="journey-report">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h2 className="text-xl font-bold text-slate-900">{ui("De la première visite à Pro")}</h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">{ui("30 jours · visites ayant accepté la mesure. Un clic Telegram n’indique pas que le visiteur a rejoint le canal.")}</p></div>
      <Button variant="outline" disabled={loading} onClick={() => setRefresh(v => v + 1)}>{ui("Actualiser")}</Button>
    </div>
    {loading ? <p role="status" className="mt-5 text-sm text-slate-600">{ui("Chargement…")}</p> : !report ? <p role="alert" className="mt-5 text-sm">{ui("Mesures indisponibles pour le moment.")}</p>
      : <>
        <CampaignReport report={report} titles={titles} />
        {!report.totals?.visits && <p className="mt-5 text-sm text-slate-600">{ui("Aucune visite mesurée sur cette période.")}</p>}
        <div className="mt-5 overflow-x-auto"><table className="min-w-[42rem] w-full text-left text-sm">
          <thead><tr><th scope="col" className="border-b p-3">{ui("Origine")}</th>{cols.map(([key, label]) => <th key={key} scope="col" className="border-b p-3">{ui(label)}</th>)}</tr></thead>
          <tbody>{rows.map(([label, values]) => <tr key={label}><th scope="row" className="border-b p-3">{ui(label)}</th>{cols.map(([key]) => <td key={key} className="border-b p-3 tabular-nums">{values?.[key] == null ? "—" : format(values[key])}</td>)}</tr>)}</tbody>
        </table></div>
        <p className="mt-4 text-xs leading-6 text-slate-600">{ui("Les étapes sont comptées une fois par visite. Le retour est mesuré sur le même navigateur, entre 24 heures et 7 jours après l’inscription. Les colonnes ne sont pas des étapes obligatoires. Les paiements de test et les paiements annulés ne comptent pas comme confirmés.")}</p>
        <p className="mt-2 break-all text-sm text-slate-600">Lien à partager dans le canal : <code>https://wnpulse.com/?via=telegram</code></p>
        <p className="mt-2 text-sm">{ui("Premier achat confirmé par compte, hors remboursements.")}</p>
        {report.truncated && <p className="mt-2 text-sm text-amber-800">{ui("Le rapport a atteint sa limite de données.")}</p>}
      </>}
  </section>;
}

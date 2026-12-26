const words = {
  title: "Combinés gagnants|Winning accumulators|Combinadas ganadoras|Múltiplas ganhadoras|Gewonnene Kombiwetten|رهانات مجمعة رابحة",
  subtitle: "Tickets partagés|Shared tickets|Boletos compartidos|Bilhetes partilhados|Geteilte Wettscheine|تذاكر مشتركة",
  transcript: "Retranscription|Transcript|Transcripción|Transcrição|Abschrift|نقل نصي",
  photo: "Capture|Screenshot|Captura|Captura|Screenshot|لقطة شاشة",
  matches: "matchs|matches|partidos|jogos|Spiele|مباريات",
  date: "Sans date|Undated|Sin fecha|Sem data|Ohne Datum|بلا تاريخ",
  market: "Les deux équipes marquent|Both teams to score|Ambos equipos marcan|Ambas marcam|Beide Teams treffen|كلا الفريقين يسجل",
  winner: "Vainqueur|Winner|Ganador|Vencedor|Sieger|الفائز",
  under: "Moins de % buts|Under % goals|Menos de % goles|Menos de % golos|Unter % Tore|أقل من % أهداف",
  printed: "Cote affichée|Shown odds|Cuota indicada|Odd indicada|Angezeigte Quote|المعامل المعروض",
  save: "Enregistrer l’image|Save image|Guardar imagen|Guardar imagem|Bild speichern|حفظ الصورة",
  yes: "Oui|Yes|Sí|Sim|Ja|نعم",
  no: "Non|No|No|Não|Nein|لا",
  odds: "Cote totale|Total odds|Cuota total|Odd total|Gesamtquote|المعامل الإجمالي",
  stake: "Mise|Stake|Apuesta|Aposta|Einsatz|المبلغ",
  payout: "Gain affiché|Shown return|Retorno indicado|Retorno indicado|Angezeigte Auszahlung|العائد المعروض",
  previous: "Ticket précédent|Previous ticket|Boleto anterior|Bilhete anterior|Vorheriger Schein|التذكرة السابقة",
  next: "Ticket suivant|Next ticket|Boleto siguiente|Próximo bilhete|Nächster Schein|التذكرة التالية",
  open: "Agrandir|Enlarge|Ampliar|Ampliar|Vergrößern|تكبير",
  close: "Fermer|Close|Cerrar|Fechar|Schließen|إغلاق",
  pause: "Mettre en pause|Pause|Pausar|Pausar|Pausieren|إيقاف مؤقت",
  play: "Lancer le défilement|Start slideshow|Iniciar carrusel|Iniciar apresentação|Automatisch abspielen|بدء العرض",
  history: "Historique complet des pronostics WinPulse|Full WinPulse prediction history|Historial completo de WinPulse|Histórico completo da WinPulse|Alle WinPulse-Prognosen|سجل توقعات WinPulse بالكامل",
  note: "Sélection de tickets partagés. Gains non vérifiés par WinPulse. Les résultats passés ne garantissent aucun gain.|Selected shared tickets. Returns have not been verified by WinPulse. Past results do not guarantee winnings.|Selección de boletos compartidos. WinPulse no ha verificado los pagos. Los resultados pasados no garantizan ganancias.|Seleção de bilhetes partilhados. Retornos não verificados pela WinPulse. Resultados passados não garantem ganhos.|Ausgewählte Wettscheine. Auszahlungen von WinPulse nicht geprüft. Frühere Ergebnisse garantieren keine Gewinne.|تذاكر مختارة. لم تتحقق WinPulse من العوائد. النتائج السابقة لا تضمن الربح.",
};

export function ticketCopy(language) {
  const index = ["fr","en","es","pt","de","ar"].indexOf(language);
  return Object.fromEntries(Object.entries(words).map(([key, text]) => [key, text.split("|")[Math.max(0,index)]]));
}

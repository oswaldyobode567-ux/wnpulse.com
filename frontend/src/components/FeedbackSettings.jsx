import { useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX, Vibrate, Play, MousePointer2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { feedback, getFeedback, setFeedback, subscribeFeedback } from "@/lib/feedback";

const copy = {
  fr: ["Sons et vibrations", "Effets sonores", "Vibrations", "Écouter un exemple", "Sons de navigation"],
  en: ["Sound and vibration", "Sound effects", "Vibration", "Play a sample", "Navigation sounds"],
  es: ["Sonido y vibración", "Efectos de sonido", "Vibración", "Escuchar un ejemplo", "Sonidos al navegar"],
  pt: ["Som e vibração", "Efeitos sonoros", "Vibração", "Ouvir exemplo", "Sons de navegação"],
  de: ["Ton und Vibration", "Soundeffekte", "Vibration", "Beispiel abspielen", "Navigationstöne"],
  ar: ["الصوت والاهتزاز", "المؤثرات الصوتية", "الاهتزاز", "استمع إلى مثال", "أصوات التنقل"],
};

const messages = {
  fr: ["Lecture impossible. Autorise le son pour ce site et réessaie.", "Aucun son ? Vérifie le volume multimédia et la sortie Bluetooth."],
  en: ["Playback failed. Allow sound for this site and try again.", "No sound? Check media volume and Bluetooth output."],
  es: ["No se pudo reproducir. Permite el sonido y vuelve a intentarlo.", "¿Sin sonido? Comprueba el volumen multimedia y la salida Bluetooth."],
  pt: ["Falha na reprodução. Permite o som e tenta de novo.", "Sem som? Verifica o volume multimédia e a saída Bluetooth."],
  de: ["Wiedergabe fehlgeschlagen. Erlaube Ton für diese Website und versuche es erneut.", "Kein Ton? Prüfe Medienlautstärke und Bluetooth-Ausgabe."],
  ar: ["تعذر التشغيل. اسمح بالصوت لهذا الموقع وحاول مجددًا.", "لا تسمع شيئًا؟ تحقق من مستوى صوت الوسائط ومخرج البلوتوث."],
};

export default function FeedbackSettings({ language }) {
  const { sound, navigation, vibration } = useSyncExternalStore(subscribeFeedback, getFeedback);
  const [title, effects, vibrations, sample, clicks] = copy[language] || copy.fr;
  const [preview, setPreview] = useState(null);
  const [failure, hint] = messages[language] || messages.fr;
  async function listen() {
    setPreview("loading");
    const started = await feedback("sample", false);
    setPreview(started ? "started" : "failed");
  }
  const Icon = sound ? Volume2 : VolumeX;
  return (
    <Popover onOpenChange={() => setPreview(null)}>
      <PopoverTrigger asChild>
        <button type="button" className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-orange-500/10 focus-visible:ring-2 focus-visible:ring-orange-500"
          aria-label={title} title={title} data-feedback="off" data-testid="feedback-settings">
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent data-feedback="off" align="end" collisionPadding={10}
        className="z-[90] w-64 rounded-2xl p-4 shadow-xl" dir={language === "ar" ? "rtl" : "ltr"}>
        <h2 className="mb-1 text-sm font-bold">{title}</h2>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <Icon className="h-4 w-4" aria-hidden="true" />
          <span className="me-auto">{effects}</span>
          <Switch dir="ltr" aria-label={effects} checked={sound} onCheckedChange={v => { setPreview(null); setFeedback("sound", v); }} />
        </label>
        <label className={`flex min-h-11 items-center gap-2 text-sm ${sound ? "cursor-pointer" : "opacity-50"}`}>
          <MousePointer2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="me-auto">{clicks}</span>
          <Switch dir="ltr" aria-label={clicks} disabled={!sound} checked={sound && navigation}
            onCheckedChange={v => setFeedback("navigation", v)} />
        </label>
        {typeof navigator.vibrate === "function" && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <Vibrate className="h-4 w-4" aria-hidden="true" />
            <span className="me-auto">{vibrations}</span>
            <Switch dir="ltr" aria-label={vibrations} checked={vibration} onCheckedChange={v => setFeedback("vibration", v)} />
          </label>
        )}
        <button type="button" disabled={!sound || preview === "loading"} onClick={listen} aria-busy={preview === "loading"}
          className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-orange-50 px-2 text-sm font-semibold text-orange-800 disabled:opacity-50">
          <Play className="h-4 w-4" aria-hidden="true" />{sample}
        </button>
        {sound && preview && (
          <p role="status" className="mt-2 text-xs leading-relaxed">
            {preview === "loading" ? "…" : preview === "failed" ? failure : hint}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

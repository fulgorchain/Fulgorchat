// Voce del telefono (speechSynthesis): fallback gratuito quando la voce
// Gemini non è disponibile (chiave assente, quota finita, errore). Nessuna
// chiave, nessun server: parla comunque, con la voce del dispositivo.
// Il browser non espone i livelli audio, quindi il "pulse" per l'avatar è
// un'oscillazione dolce mentre parla, azzerata alla fine.

const BCP47: Record<string, string> = {
  it: "it-IT",
  en: "en-US",
  es: "es-ES",
  fr: "fr-FR",
  de: "de-DE",
  pt: "pt-PT",
  zh: "zh-CN",
  ja: "ja-JP",
  ru: "ru-RU",
  ar: "ar-SA",
  hi: "hi-IN",
  ko: "ko-KR",
  tr: "tr-TR",
  nl: "nl-NL",
  pl: "pl-PL",
};

export function deviceSpeechAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window
  );
}

export function speakLocal(
  text: string,
  lang: string,
  onLevel?: (level: number) => void,
): { stop: () => void; done: Promise<"ok" | "stopped" | "error"> } {
  let stopped = false;
  let settled = false;
  let timer = 0;
  let resolveDone: (v: "ok" | "stopped" | "error") => void = () => {};
  const done = new Promise<"ok" | "stopped" | "error">((resolve) => {
    resolveDone = resolve;
  });
  const finish = (value: "ok" | "stopped" | "error") => {
    if (settled) return;
    settled = true;
    window.clearInterval(timer);
    onLevel?.(0);
    resolveDone(value);
  };
  const stop = () => {
    stopped = true;
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* sintesi non disponibile */
    }
    finish("stopped");
  };
  try {
    const clean = text.replace(/\s+/g, " ").trim().slice(0, 900);
    if (!clean || !deviceSpeechAvailable()) {
      finish("error");
      return { stop, done };
    }
    const synth = window.speechSynthesis;
    const utter = new SpeechSynthesisUtterance(clean);
    const code = BCP47[lang] ?? "it-IT";
    utter.lang = code;
    const voices = synth.getVoices();
    const prefix = code.split("-")[0] ?? "it";
    const match =
      voices.find((v) => v.lang === code) ??
      voices.find((v) => (v.lang ?? "").startsWith(prefix)) ??
      voices.find((v) => v.localService);
    if (match) utter.voice = match;
    utter.onend = () => finish(stopped ? "stopped" : "ok");
    utter.onerror = () => finish(stopped ? "stopped" : "error");
    synth.cancel();
    synth.speak(utter);
    const started = Date.now();
    timer = window.setInterval(() => {
      const t = (Date.now() - started) / 400;
      onLevel?.(0.3 + 0.22 * Math.sin(t));
    }, 120);
  } catch {
    finish("error");
  }
  return { stop, done };
}

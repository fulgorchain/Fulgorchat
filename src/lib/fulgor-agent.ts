import { createServerFn } from "@tanstack/react-start";

// Bot Fulgor su Google Gemini, piano gratuito (chiave gratuita da Google
// AI Studio, nessun pagamento; la chiave vive solo come env var GEMINI_API_KEY
// sul server, mai nel repo).
//
// - Chat: gemini-3.5-flash-lite — free tier ~500 richieste/giorno per progetto
//   (limite letto sulla dashboard AI Studio, varia per account).
// - Voce: gemini-3.8-flash-lite-tts, voce prebuilt "Sulafat" (maschile, calda)
//   con stile caldo e calmo — la voce più vicina a quella del bot del sito.
//   La voce esatta del sito (avocado_v2:vdc_5723_it_it, "Steadfast Flagstone")
//   NON è riutilizzabile per frasi libere: esiste solo come CLI `tts` della
//   sandbox, non come API richiamabile da un server.
//   Free tier voce: ~3 richieste/minuto, ~10 richieste/giorno (lettura
//   dashboard, varia per account) — quando finisce, il client ripiega sulla
//   voce del telefono (speechSynthesis) e il testo arriva comunque.
// - Trascrizione (voce dal vivo): gemini-transcribe-1 — free tier 300/giorno.
//
// La clonazione vocale (ex cloneFulgor, xAI) è stata rimossa: non è gratis.

// Override per i test locali (stub): GEMINI_BASE_URL.
const GEMINI_BASE = process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta";
const CHAT_MODEL = "gemini-3.5-flash-lite";
const TTS_MODEL = "gemini-3.8-flash-lite-tts";
const TTS_VOICE = "Sulafat";
const STT_MODEL = "gemini-transcribe-1";

type Turn = { role: "user" | "assistant"; content: string };

const CHAT_SYSTEM =
  "You are Fulgor, the assistant inside FulgorChat, a private messenger with a wallet for the Fulgor token, Fluxus, and stablecoins (USDT, USDC). " +
  "Payments need Face ID or a fingerprint before they send. One-to-one chats are end-to-end encrypted; group chats are not yet. " +
  "The blockchain is not live yet: balances and transfers in the app are a local preview. Never claim a transfer settled on-chain. " +
  "Never ask for a private key or seed phrase. Do not invent the user's balance. " +
  "If they want to pay, tell them to open Wallet or the + menu, enter the amount, and confirm with biometrics. " +
  "Plain text, no markdown, under 90 words.";

function clean(input: unknown): { lang: string; messages: Turn[] } {
  const raw = (input ?? {}) as { lang?: unknown; messages?: unknown };
  const lang = typeof raw.lang === "string" ? raw.lang.slice(0, 12) : "it";
  const list = Array.isArray(raw.messages) ? raw.messages : [];
  const messages: Turn[] = [];
  for (const item of list.slice(-8)) {
    if (!item || typeof item !== "object") continue;
    const role = (item as { role?: unknown }).role === "assistant" ? "assistant" : "user";
    const content = String((item as { content?: unknown }).content ?? "")
      .slice(0, 1500)
      .trim();
    if (content) messages.push({ role, content });
  }
  return { lang, messages };
}

type GeminiPart = { text?: string; inlineData?: { mimeType: string; data: string } };

function geminiText(body: unknown): string {
  const candidates = (body as { candidates?: { content?: { parts?: GeminiPart[] } }[] })?.candidates ?? [];
  const parts = candidates[0]?.content?.parts ?? [];
  return parts
    .map((p) => p.text ?? "")
    .join("")
    .trim();
}

async function geminiChat(
  apiKey: string,
  system: string,
  messages: Turn[],
  maxTokens: number,
): Promise<{ text: string; quota: boolean }> {
  const res = await fetch(`${GEMINI_BASE}/models/${CHAT_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      generationConfig: { maxOutputTokens: maxTokens, temperature: 0.5 },
    }),
  });
  if (res.status === 429) return { text: "", quota: true };
  if (!res.ok) return { text: "", quota: false };
  return { text: geminiText(await res.json()), quota: false };
}

export const askFulgor = createServerFn({ method: "POST" })
  .validator((input: unknown) => clean(input))
  .handler(async ({ data }) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return { ok: false as const, text: "", reason: "down" as const };
    if (data.messages.length === 0) return { ok: false as const, text: "", reason: "down" as const };
    try {
      const { text, quota } = await geminiChat(
        apiKey,
        `${CHAT_SYSTEM} Reply in the language of this code: ${data.lang}.`,
        data.messages,
        420,
      );
      if (quota) return { ok: false as const, text: "", reason: "quota" as const };
      return text ? { ok: true as const, text, reason: "ok" as const } : { ok: false as const, text: "", reason: "down" as const };
    } catch {
      return { ok: false as const, text: "", reason: "down" as const };
    }
  });

const SPEAK_LANGS = new Set(["it", "en", "es", "fr", "de", "pt", "zh", "ja", "ru", "ar", "hi", "ko", "tr", "nl", "pl"]);

function voiceOf(raw: unknown) {
  const id = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return /^[a-z0-9]{2,32}$/.test(id) ? id : "eve";
}

function cleanSpeech(input: unknown): { text: string; lang: string; voice: string } {
  const raw = (input ?? {}) as { text?: unknown; lang?: unknown; voice?: unknown };
  const code = typeof raw.lang === "string" ? raw.lang.slice(0, 8) : "it";
  const lang = SPEAK_LANGS.has(code) ? code : "it";
  const text = String(raw.text ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);
  // La voce di sintesi è fissa (Sulafat, lato server): il campo voice resta
  // solo per compatibilità con il client e viene ignorato.
  return { text, lang, voice: voiceOf(raw.voice) };
}

function ttsAudio(body: unknown): string {
  const root = body as {
    output_audio?: { data?: string };
    steps?: { type?: string; content?: { type?: string; data?: string }[] }[];
  };
  if (typeof root.output_audio?.data === "string" && root.output_audio.data) return root.output_audio.data;
  let found = "";
  for (const step of root.steps ?? []) {
    for (const item of step.content ?? []) {
      if (item.type === "audio" && typeof item.data === "string" && item.data) found = item.data;
    }
  }
  return found;
}

async function geminiSpeak(
  apiKey: string,
  text: string,
): Promise<{ audio: string; quota: boolean }> {
  const res = await fetch(`${GEMINI_BASE}/interactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      model: TTS_MODEL,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text,
              annotations: [{ type: "speech_metadata", style: "warm, calm and friendly" }],
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: TTS_VOICE }] },
    }),
  });
  if (res.status === 429) return { audio: "", quota: true };
  if (!res.ok) return { audio: "", quota: false };
  return { audio: ttsAudio(await res.json()), quota: false };
}

export const speakFulgor = createServerFn({ method: "POST" })
  .validator((input: unknown) => cleanSpeech(input))
  .handler(async ({ data }) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !data.text) return { ok: false as const, audio: "", reason: "down" as const };
    try {
      const { audio, quota } = await geminiSpeak(apiKey, data.text);
      if (quota) return { ok: false as const, audio: "", reason: "quota" as const };
      return audio ? { ok: true as const, audio, reason: "ok" as const } : { ok: false as const, audio: "", reason: "down" as const };
    } catch {
      return { ok: false as const, audio: "", reason: "down" as const };
    }
  });

function cleanTalk(input: unknown): { audio: string; mime: string; lang: string; messages: Turn[]; voice: string } {
  const raw = (input ?? {}) as { audio?: unknown; mime?: unknown; lang?: unknown; messages?: unknown };
  const code = typeof raw.lang === "string" ? raw.lang.slice(0, 8) : "it";
  const lang = SPEAK_LANGS.has(code) ? code : "it";
  const audio = typeof raw.audio === "string" ? raw.audio.slice(0, 1_800_000) : "";
  const given = typeof raw.mime === "string" ? raw.mime.split(";")[0].trim().toLowerCase() : "";
  const mime = ["audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg", "audio/wav", "audio/aac"].includes(given)
    ? given
    : "audio/webm";
  const list = Array.isArray(raw.messages) ? raw.messages : [];
  const messages: Turn[] = [];
  for (const item of list.slice(-6)) {
    if (!item || typeof item !== "object") continue;
    const role = (item as { role?: unknown }).role === "assistant" ? "assistant" : "user";
    const content = String((item as { content?: unknown }).content ?? "")
      .slice(0, 800)
      .trim();
    if (content) messages.push({ role, content });
  }
  return { audio, mime, lang, messages, voice: voiceOf((input as { voice?: unknown } | null)?.voice) };
}

async function geminiTranscribe(apiKey: string, audio: string, mime: string): Promise<string> {
  const res = await fetch(`${GEMINI_BASE}/models/${STT_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { inlineData: { mimeType: mime, data: audio } },
            { text: "Transcribe this audio exactly, in its original language. Reply with only the transcription, no extra words." },
          ],
        },
      ],
      generationConfig: { maxOutputTokens: 400, temperature: 0 },
    }),
  });
  if (!res.ok) return "";
  return geminiText(await res.json());
}

export const talkFulgor = createServerFn({ method: "POST" })
  .validator((input: unknown) => cleanTalk(input))
  .handler(async ({ data }) => {
    const empty = { ok: false as const, transcript: "", reply: "", audio: "", reason: "down" as const };
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !data.audio) return empty;
    try {
      const transcript = await geminiTranscribe(apiKey, data.audio, data.mime);
      if (!transcript) return { ...empty, reason: "stt" as const };
      const { text: reply } = await geminiChat(
        apiKey,
        `You are Fulgor on a live voice call inside FulgorChat. Reply in the language of this code: ${data.lang}. ` +
          "One or two short spoken sentences, under 40 words. No markdown, no lists, no emoji. " +
          "Payments need Face ID or a fingerprint. The blockchain is not live yet.",
        [...data.messages, { role: "user" as const, content: transcript }],
        180,
      );
      if (!reply) return { ...empty, transcript, reason: "down" as const };
      const spoken = await geminiSpeak(apiKey, reply.slice(0, 500));
      return { ok: true as const, transcript, reply, audio: spoken.audio, reason: "ok" as const };
    } catch {
      return empty;
    }
  });

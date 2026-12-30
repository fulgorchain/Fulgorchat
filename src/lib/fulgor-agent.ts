import { createServerFn } from "@tanstack/react-start";

type Turn = { role: "user" | "assistant"; content: string };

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

export const askFulgor = createServerFn({ method: "POST" })
  .validator((input: unknown) => clean(input))
  .handler(async ({ data }) => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false as const, text: "" };
    if (data.messages.length === 0) return { ok: false as const, text: "" };

    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.5",
        max_tokens: 420,
        temperature: 0.5,
        messages: [
          {
            role: "system",
            content:
              "You are Fulgor, the assistant inside FulgorChat, a private messenger with a wallet for the Fulgor token, Fluxus, and stablecoins (USDT, USDC). " +
              "Payments need Face ID or a fingerprint before they send. Private chats are end-to-end encrypted. " +
              "The blockchain is not live yet: balances and transfers in the app are a local preview. Never claim a transfer settled on-chain. " +
              "Never ask for a private key or seed phrase. Do not invent the user's balance. " +
              "If they want to pay, tell them to open Wallet or the + menu, enter the amount, and confirm with biometrics. " +
              `Reply in the language of this code: ${data.lang}. Plain text, no markdown, under 90 words.`,
          },
          ...data.messages,
        ],
      }),
    });

    if (!res.ok) return { ok: false as const, text: "" };
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content?.trim() ?? "";
    return text ? { ok: true as const, text } : { ok: false as const, text: "" };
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
  return { text, lang, voice: voiceOf(raw.voice) };
}

async function synthesize(apiKey: string, text: string, language: string, voice: string) {
  const res = await fetch("https://api.x.ai/v1/tts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ text, voice_id: voice, language }),
  });
  if (!res.ok) return "";
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length < 32) return "";
  return bytes.toString("base64");
}

export const speakFulgor = createServerFn({ method: "POST" })
  .validator((input: unknown) => cleanSpeech(input))
  .handler(async ({ data }) => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey || !data.text) return { ok: false as const, audio: "" };
    let audio = await synthesize(apiKey, data.text, data.lang, data.voice);
    if (!audio && data.voice !== "eve") audio = await synthesize(apiKey, data.text, data.lang, "eve");
    if (!audio) audio = await synthesize(apiKey, data.text, "auto", data.voice === "eve" ? "eve" : data.voice);
    return audio ? { ok: true as const, audio } : { ok: false as const, audio: "" };
  });

const FORMAT_LANGS = new Set(["ar", "de", "en", "es", "fr", "ja", "pt", "ru", "zh"]);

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

async function transcribe(apiKey: string, audio: string, lang: string, mime: string) {
  const bytes = Buffer.from(audio, "base64");
  if (bytes.length < 400) return "";
  const ext = mime.includes("mp4") ? "m4a" : mime.includes("mpeg") ? "mp3" : mime.includes("wav") ? "wav" : mime.includes("ogg") ? "ogg" : "webm";
  const form = new FormData();
  form.append("language", lang);
  if (FORMAT_LANGS.has(lang)) form.append("format", "true");
  form.append("file", new Blob([bytes], { type: mime }), `turn.${ext}`);
  const res = await fetch("https://api.x.ai/v1/stt", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!res.ok) return "";
  const body = (await res.json()) as { text?: string };
  return body.text?.trim() ?? "";
}

export const talkFulgor = createServerFn({ method: "POST" })
  .validator((input: unknown) => cleanTalk(input))
  .handler(async ({ data }) => {
    const empty = { ok: false as const, transcript: "", reply: "", audio: "", reason: "down" as const };
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey || !data.audio) return empty;
    const transcript = await transcribe(apiKey, data.audio, data.lang, data.mime);
    if (!transcript) return { ...empty, reason: "stt" as const };

    const chat = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.5",
        max_tokens: 180,
        temperature: 0.5,
        messages: [
          {
            role: "system",
            content:
              "You are Fulgor on a live voice call inside FulgorChat. " +
              `Reply in the language of this code: ${data.lang}. ` +
              "One or two short spoken sentences, under 40 words. No markdown, no lists, no emoji. " +
              "Payments need Face ID or a fingerprint. The blockchain is not live yet.",
          },
          ...data.messages,
          { role: "user", content: transcript },
        ],
      }),
    });
    if (!chat.ok) return { ...empty, transcript, reason: "down" as const };
    const body = (await chat.json()) as { choices?: { message?: { content?: string } }[] };
    const reply = body.choices?.[0]?.message?.content?.trim() ?? "";
    if (!reply) return { ...empty, transcript, reason: "down" as const };
    const spoken = await synthesize(apiKey, reply.slice(0, 500), data.lang, data.voice);
    return { ok: true as const, transcript, reply, audio: spoken, reason: "ok" as const };
  });

function cleanClone(input: unknown): { audio: string; mime: string; lang: string } {
  const raw = (input ?? {}) as { audio?: unknown; mime?: unknown; lang?: unknown };
  const code = typeof raw.lang === "string" ? raw.lang.slice(0, 8) : "it";
  const lang = SPEAK_LANGS.has(code) ? code : "it";
  const audio = typeof raw.audio === "string" ? raw.audio.slice(0, 2_400_000) : "";
  const given = typeof raw.mime === "string" ? raw.mime.split(";")[0].trim().toLowerCase() : "";
  const mime = ["audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg", "audio/wav", "audio/aac"].includes(given)
    ? given
    : "audio/webm";
  return { audio, mime, lang };
}

export const cloneFulgor = createServerFn({ method: "POST" })
  .validator((input: unknown) => cleanClone(input))
  .handler(async ({ data }) => {
    const fail = { ok: false as const, reason: "fail" as const, voiceId: "" };
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey || !data.audio) return fail;
    const bytes = Buffer.from(data.audio, "base64");
    if (bytes.length < 800) return fail;
    const ext = data.mime.includes("mp4") ? "m4a" : data.mime.includes("mpeg") ? "mp3" : data.mime.includes("wav") ? "wav" : "webm";
    const form = new FormData();
    form.append("name", "Fulgor");
    form.append("language", data.lang);
    form.append("use_case", "conversational");
    form.append("file", new Blob([bytes], { type: data.mime }), `voice.${ext}`);
    const res = await fetch("https://api.x.ai/v1/custom-voices", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (res.status === 403) return { ok: false as const, reason: "locked" as const, voiceId: "" };
    if (!res.ok) return fail;
    const body = (await res.json()) as { voice_id?: string };
    return body.voice_id
      ? { ok: true as const, reason: "ok" as const, voiceId: body.voice_id }
      : fail;
  });


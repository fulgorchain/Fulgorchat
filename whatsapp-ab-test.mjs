// Group AB tests: bot Fulgor su Gemini gratis (chat + voce Sulafat + fallback telefono).
// La dev server 8080 resta intatta: il test usa una seconda istanza su 8091
// con GEMINI_API_KEY di prova e GEMINI_BASE_URL puntato a uno stub locale.
import { chromium } from "playwright";
import http from "node:http";
import { execSync, spawn } from "node:child_process";

const DIR = "/home/hatch/workspace/user/files/grok-workspace-extracted";
const BASE = "http://localhost:8091/";
const STUB_PORT = 18765;
const STUB_BASE = `http://127.0.0.1:${STUB_PORT}/v1beta`;

const results = [];
const log = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

// --- Mini WAV (0,3 s, 440 Hz) per lo stub TTS ---
function wavB64() {
  const rate = 22050;
  const n = Math.floor(rate * 0.3);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(12000 * Math.sin((2 * Math.PI * 440 * i) / rate)), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]).toString("base64");
}
const WAV = wavB64();

// --- Stub Gemini (modalità: normal | quota | tts-fail) ---
let mode = "normal";
const hits = { chat: 0, tts: 0, stt: 0 };
const stub = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const url = req.url || "";
    res.setHeader("Content-Type", "application/json");
    if (req.method === "POST" && url === "/__mode") {
      try {
        mode = JSON.parse(body).mode || mode;
      } catch {}
      res.end(JSON.stringify({ mode }));
      return;
    }
    if (req.method === "GET" && url === "/__hits") {
      res.end(JSON.stringify({ mode, hits }));
      return;
    }
    if (url.includes("/models/gemini-3.5-flash-lite:generateContent")) {
      hits.chat += 1;
      if (mode === "quota") {
        res.statusCode = 429;
        res.end(JSON.stringify({ error: { code: 429, message: "quota" } }));
        return;
      }
      res.end(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: "Certo! Fulgor è la moneta veloce del progetto, Fluxus è il carburante." }] } },
          ],
        }),
      );
      return;
    }
    if (url.includes("/models/gemini-transcribe-1:generateContent")) {
      hits.stt += 1;
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ciao Fulgor" }] } }] }));
      return;
    }
    if (url.endsWith("/interactions")) {
      hits.tts += 1;
      if (mode === "tts-fail") {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: { code: 500 } }));
        return;
      }
      res.end(JSON.stringify({ steps: [{ type: "model_output", content: [{ type: "audio", data: WAV }] }] }));
      return;
    }
    res.statusCode = 404;
    res.end("{}");
  });
});

const setMode = async (m) => {
  await fetch(`http://127.0.0.1:${STUB_PORT}/__mode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: m }),
  });
};
const getHits = async () => (await (await fetch(`http://127.0.0.1:${STUB_PORT}/__hits`)).json()).hits;

const kill8091 = () => {
  try {
    execSync('pkill -f "vite dev --host 0.0.0.0 --port 8091"', { stdio: "ignore" });
  } catch {}
};
const waitUp = async (tries = 40) => {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
};

let browser = null;
try {
  await new Promise((r) => stub.listen(STUB_PORT, "127.0.0.1", r));
  kill8091();
  await new Promise((r) => setTimeout(r, 1000));
  const dev = spawn("node", ["scripts/with-app-env.mjs", "vite", "dev", "--host", "0.0.0.0", "--port", "8091", "--bypass-lock"], {
    cwd: DIR,
    // with-app-env lancia "vite" per nome: serve node_modules/.bin nel PATH.
    env: { ...process.env, PATH: `${DIR}/node_modules/.bin:${process.env.PATH}`, GEMINI_API_KEY: "test-key", GEMINI_BASE_URL: STUB_BASE },
    detached: true,
    stdio: "ignore",
  });
  dev.unref();
  log("dev server 8091 con stub Gemini su", await waitUp());

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // Stub della voce del telefono: registra le speak() e chiude subito.
  await page.addInitScript(() => {
    window.__speakCalls = [];
    try {
      const synth = window.speechSynthesis;
      Object.defineProperty(synth, "speak", {
        value: (u) => {
          window.__speakCalls.push({ text: u.text, lang: u.lang });
          setTimeout(() => {
            try {
              u.onend && u.onend(new Event("end"));
            } catch {}
          }, 80);
        },
        configurable: true,
      });
      Object.defineProperty(synth, "cancel", { value: () => {}, configurable: true });
      Object.defineProperty(synth, "getVoices", { value: () => [], configurable: true });
    } catch (e) {
      window.__speakStubError = String(e);
    }
  });
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (m) => {
    // Il tunnel della sandbox non raggiunge gli host esterni (stesso filtro
    // di whatsapp-p-test.mjs): non sono errori dell'app.
    if (m.type() === "error" && !/ERR_TUNNEL_CONNECTION_FAILED|grok\.com|fonts\.g/.test(m.text())) consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const speakCalls = async () => (await page.evaluate(() => window.__speakCalls?.length ?? -1));
  async function clickListen(which = "last") {
    const btn = page.getByRole("button", { name: "Leggi ad alta voce" })[which]();
    await btn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await btn.click({ timeout: 10000 });
  }

  await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByText("FulgorChat").first().waitFor({ timeout: 30000 });
  // Il server 8091 è appena partito: la prima compilazione è lenta, la lista
  // può apparire prima che React sia idratato e i click funzionino.
  await page.waitForLoadState("networkidle", { timeout: 90000 });
  await page.getByRole("button", { name: /Chiedimi quello che vuoi/ }).first().waitFor({ timeout: 30000 });

  // 1. Apri la chat Fulgor e verifica il saluto dell'agente.
  // (L'idratazione a freddo può far cadere il primo click: riprova finché
  // la chat non è aperta.)
  let opened = false;
  for (let attempt = 0; attempt < 3 && !opened; attempt++) {
    await page.getByRole("button", { name: /Chiedimi quello che vuoi/ }).first().click();
    try {
      await page.getByPlaceholder("Messaggio").waitFor({ timeout: 3000 });
      opened = true;
    } catch {
      await page.waitForTimeout(1500);
    }
  }
  let t = await text();
  if (!opened) {
    console.log("DEBUG dopo click:", t.slice(0, 300));
    await page.screenshot({ path: "screenshots/ab-debug-click.png" });
  }
  log("chat agente aperta con saluto", opened && t.includes("Ciao, sono Fulgor"));

  // 2. Il bot risponde davvero (chat Gemini stubbata).
  await page.getByPlaceholder("Messaggio").fill("cos'è Fulgor?");
  await page.keyboard.press("Enter");
  await page.getByText("Fulgor è la moneta veloce del progetto").first().waitFor({ timeout: 20000 });
  t = await text();
  log("risposta del bot in chat", t.includes("Fulgor è la moneta veloce del progetto"));
  await page.screenshot({ path: "screenshots/lotto4-39-bot-risposta.png" });

  // 3. Ascolta la risposta: passa per il TTS Gemini (stub interactions).
  const hitsBefore = await getHits();
  await clickListen("last");
  await page.waitForTimeout(2500);
  const hitsAfter = await getHits();
  t = await text();
  log("ascolto usa il TTS Gemini", hitsAfter.tts > hitsBefore.tts, `tts ${hitsBefore.tts} -> ${hitsAfter.tts}`);
  log("nessun toast Voce non disponibile", !t.includes("Voce non disponibile"));

  // 4. Quota finita: il bot lo dice onestamente, senza errori grezzi.
  await setMode("quota");
  await page.getByPlaceholder("Messaggio").fill("ancora");
  await page.keyboard.press("Enter");
  await page.getByText("Hai finito le risposte gratuite di oggi").first().waitFor({ timeout: 20000 });
  log("quota 429 mostra il messaggio quota", true);

  // 5. TTS Gemini giù: ripiega sulla voce del telefono, nessun toast.
  await setMode("tts-fail");
  const callsBefore = await speakCalls();
  // Il pulsante dell'ultimo messaggio è coperto dal pill flottante sopra il
  // composer: uso quello del saluto in alto, mai coperto.
  await clickListen("first");
  await page.waitForTimeout(2500);
  const callsAfter = await speakCalls();
  t = await text();
  log("fallback voce telefono quando TTS giù", callsAfter > callsBefore, `speak ${callsBefore} -> ${callsAfter}`);
  log("fallback senza toast Voce non disponibile", !t.includes("Voce non disponibile"));

  // 6. Schermata voce: una sola voce, niente clonazione, anteprima funziona.
  await setMode("normal");
  await page.getByRole("button", { name: "Indietro" }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Impostazioni" }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Fulgor/ }).first().click();
  await page.waitForTimeout(600);
  t = await text();
  log("schermata Voce di Fulgor", t.includes("Voce di Fulgor") && t.includes("Gemini · Sulafat"));
  log("niente clonazione nella schermata voce", !t.includes("Usa la mia voce") && !t.includes("Registra qualche frase"));
  const callsV0 = await speakCalls();
  await page.getByRole("button", { name: /Gemini · Sulafat/ }).first().click();
  await page.waitForTimeout(2500);
  const callsV1 = await speakCalls();
  log("anteprima voce parla (Gemini o fallback telefono)", callsV1 > callsV0 || (await getHits()).tts > hitsAfter.tts, `speak ${callsV0} -> ${callsV1}`);
  await page.screenshot({ path: "screenshots/lotto4-40-voce-gemini.png" });

  log("nessun pageerror", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 200));
  log("nessun console error nuovo", consoleErrors.length === 0, consoleErrors.join(" | ").slice(0, 200));
} catch (e) {
  console.log("HARNESS FULL ERROR:", String(e));
  log("harness", false, String(e));
} finally {
  try {
    await browser?.close();
  } catch {}
  try {
    stub.close();
  } catch {}
  kill8091();
}

const failed = results.some((ok) => !ok);
console.log(failed ? "AB: FALLITO" : "AB: TUTTO PASS");
process.exit(failed ? 1 : 0);

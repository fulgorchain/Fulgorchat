// Group P tests: video messaggi tondi (Telegram) — registrazione (simulata in
// headless), bolla circolare, tap = play/pausa, persistenza dopo reload.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const bubble = () => page.locator('[data-videomsg="true"]').last();
const bubbleInfo = () =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll('[data-videomsg="true"]')].pop();
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const video = el.querySelector("video");
    return {
      borderRadius: cs.borderRadius,
      width: Math.round(r.width),
      height: Math.round(r.height),
      hasVideo: Boolean(video),
      src: video?.currentSrc ?? "",
      paused: video ? video.paused : null,
      readyState: video ? video.readyState : null,
    };
  });
const inThread = async () => (await page.getByPlaceholder(/Messaggio/).count()) > 0;
const openThread = async () => {
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file).
  for (let i = 0; i < 3; i++) {
    if (await inThread()) return true;
    if ((await text()).includes("Registra un video messaggio")) return true; // registratore già aperto
    // Se siamo nella schermata Info, il pulsante "Messaggio" porta nel thread.
    const toThread = page.getByRole("button", { name: "Messaggio", exact: true }).first();
    if (await toThread.count()) {
      await toThread.click().catch(() => {});
      await page.waitForTimeout(500);
      continue;
    }
    const row = page.getByRole("button", { name: /Sofia M\./ }).first();
    try {
      await row.click({ timeout: 4000 });
    } catch {
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(500);
  }
  return await inThread();
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

const openRecorder = async () => {
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file):
  // se la pagina torna alla lista, rientra nel thread e riprova.
  for (let i = 0; i < 3; i++) {
    if ((await text()).includes("Registra un video messaggio")) return true;
    await openThread();
    const btn = page.getByRole("button", { name: "Video messaggio", exact: true }).first();
    try {
      await btn.click({ timeout: 4000 });
    } catch {
      await page.waitForTimeout(500);
      continue;
    }
    await page.waitForTimeout(800);
  }
  return (await text()).includes("Registra un video messaggio");
};

// 1. Il thread si apre e il composer ha il pulsante video messaggio
log("thread Sofia si apre", await openThread(), (await text()).slice(0, 200));
log(
  "pulsante video messaggio nel composer",
  (await page.getByRole("button", { name: "Video messaggio", exact: true }).count()) >= 1,
);

// 2. Il registratore si apre con nota onesta (demo senza fotocamera)
log("registratore video si apre", await openRecorder(), (await text()).slice(0, 300));
let t = await text();
log(
  "nota onesta: registrazione vera con fotocamera, simulata senza",
  t.includes("La registrazione vera usa la fotocamera") && t.includes("simulata"),
  t.slice(0, 400),
);
log("pulsante Simula registrazione presente", t.includes("Simula registrazione"));

// 3. Simula registrazione -> in chat compare la bolla tonda con il video
await page.getByRole("button", { name: "Simula registrazione", exact: true }).click();
await page.waitForTimeout(1200);
await bubble().scrollIntoViewIfNeeded().catch(() => {});
let info = await bubbleInfo();
log("bolla videomsg presente dopo l'invio", info !== null, JSON.stringify(info));
log(
  "bolla circolare (176x176, border-radius 50%)",
  info !== null && info.width === 176 && info.height === 176 && (info.borderRadius === "50%" || info.borderRadius === "88px"),
  JSON.stringify(info),
);
log(
  "bolla contiene il video demo",
  info !== null && info.hasVideo && info.src.includes("cat.mp4"),
  JSON.stringify(info),
);

// 4. Tap = play/pausa
await bubble().click();
await page.waitForTimeout(800);
info = await bubbleInfo();
log("tap 1: il video parte", info !== null && info.paused === false, JSON.stringify(info));
await bubble().click();
await page.waitForTimeout(400);
info = await bubbleInfo();
log("tap 2: il video si mette in pausa", info !== null && info.paused === true, JSON.stringify(info));

// 5. Screenshot della bolla tonda in chat
await bubble().scrollIntoViewIfNeeded().catch(() => {});
await page.waitForTimeout(400);
await page.screenshot({ path: "screenshots/lotto4-12-videomsg.png" });
log("screenshot salvato", true);

// 6. Persistenza dopo reload: la bolla c'è ancora (il clip demo è un asset,
// quindi l'URL sopravvive al salvataggio di fc-chats)
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(1000);
await openThread();
await page.waitForTimeout(800);
await bubble().scrollIntoViewIfNeeded().catch(() => {});
info = await bubbleInfo();
log("bolla videomsg presente dopo reload", info !== null, JSON.stringify(info));
log(
  "bolla ancora circolare dopo reload",
  info !== null && info.width === info.height && info.width > 0 && (info.borderRadius === "50%" || info.borderRadius === "88px"),
  JSON.stringify(info),
);
log(
  "video ancora riproducibile dopo reload",
  info !== null && info.hasVideo && info.src.includes("cat.mp4"),
  JSON.stringify(info),
);

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);

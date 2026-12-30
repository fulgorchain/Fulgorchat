// Group P tests: spoiler messages (Telegram-style) — composer toggle,
// blurred bubble, tap to reveal, normal messages stay clear, chat-list
// preview hides the text, flag persists in fc-chats after reload.
// Resiliente ai reload HMR: gli altri agenti toccano gli stessi file.
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:8080/";
const SECRET = "Il finale del film è sorprendente";
const NORMAL = "Ci vediamo domani alle dieci";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const composer = () => page.getByPlaceholder("Messaggio");
const spoilerToggle = () => page.getByRole("button", { name: "Invia come spoiler" });
const sendBtn = () => page.getByRole("button", { name: "Invia", exact: true });
const hiddenSpoiler = () => page.locator('[data-spoiler="hidden"]');
const spoilerMsg = async () => {
  const all = await page.evaluate(() => JSON.parse(localStorage.getItem("fc-chats") || "[]"));
  const flat = all.flatMap((c) => c.messages || []);
  return flat.find((m) => m.text === SECRET);
};
const openChat = async () => {
  for (let i = 0; i < 4; i++) {
    if (await composer().count()) return true;
    await page.getByRole("button", { name: /Sofia M\./ }).first().click({ timeout: 8000 }).catch(() => {});
    try {
      await composer().waitFor({ timeout: 6000 });
      return true;
    } catch {
      await page.waitForTimeout(600);
    }
  }
  return false;
};
const backToChats = async () => {
  for (let i = 0; i < 3; i++) {
    if (!(await composer().count())) return true;
    await page.getByRole("button", { name: "Indietro" }).first().click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(600);
  }
  return !(await composer().count());
};
const ensureSpoilerOn = async () => {
  for (let i = 0; i < 3; i++) {
    if ((await spoilerToggle().getAttribute("aria-pressed").catch(() => null)) === "true") return true;
    await spoilerToggle().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
  }
  return false;
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
log("thread opens", await openChat());

// 1. Il pulsante spoiler esiste ed è disattivo all'inizio
log("spoiler toggle present in composer", (await spoilerToggle().count()) === 1);
log("spoiler toggle off by default", (await spoilerToggle().getAttribute("aria-pressed")) === "false");

// 2. Attivo lo spoiler, invio il messaggio segreto
log("spoiler toggle turns on", await ensureSpoilerOn());
await composer().fill(SECRET);
await sendBtn().click();
try {
  await hiddenSpoiler().first().waitFor({ timeout: 8000 });
} catch {}
log("toggle resets to off after send", (await spoilerToggle().getAttribute("aria-pressed").catch(() => "?")) === "false");

// 3. La bolla spoiler è nascosta: overlay + testo sfocato
log("hidden spoiler bubble rendered", (await hiddenSpoiler().count()) === 1);
const blur = await page.evaluate(() => {
  const el = document.querySelector("[data-spoiler-blur]");
  return el ? getComputedStyle(el).filter : "";
});
log("spoiler text is blurred (computed filter)", blur.includes("blur"), blur);
const overlayText = await page.evaluate(() => {
  const btn = document.querySelector('[data-spoiler="hidden"]');
  const overlay = btn?.querySelector("span:last-child");
  return overlay ? overlay.textContent ?? "" : "";
});
log("spoiler overlay shows label", overlayText.includes("Spoiler"), overlayText);
const stored = await spoilerMsg();
log("spoiler flag persisted in fc-chats", stored?.spoiler === true, JSON.stringify(stored)?.slice(0, 120));

// 3b. Anteprima in lista chat: "Spoiler", non il testo in chiaro
log("back to chat list", await backToChats());
let t = await text();
log("chat list preview shows Spoiler label", t.includes("Spoiler"), t.slice(0, 300));
log("chat list preview does not leak spoiler text", !t.includes(SECRET));
log("thread reopens", await openChat());
try {
  await hiddenSpoiler().first().waitFor({ timeout: 8000 });
} catch {}

// 4. Tap sulla bolla -> testo leggibile
await hiddenSpoiler().first().click({ timeout: 5000 });
await page.waitForTimeout(400);
log("spoiler revealed after tap (no hidden bubble)", (await hiddenSpoiler().count()) === 0);
t = await text();
log("spoiler text readable after reveal", t.includes(SECRET));

// 5. Invio normale senza spoiler resta in chiaro
await composer().fill(NORMAL);
await sendBtn().click();
await page.waitForTimeout(600);
log("normal message has no spoiler bubble", (await hiddenSpoiler().count()) === 0);
t = await text();
log("normal message shown in clear", t.includes(NORMAL));

// 6. Persistenza dopo reload: la bolla spoiler è di nuovo nascosta
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
log("thread reopens after reload", await openChat());
try {
  await hiddenSpoiler().first().waitFor({ timeout: 8000 });
} catch {}
log("spoiler still hidden after reload", (await hiddenSpoiler().count()) === 1);
const stored2 = await spoilerMsg();
log("spoiler flag still true after reload", stored2?.spoiler === true);
t = await text();
log("normal message still in clear after reload", t.includes(NORMAL));

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);

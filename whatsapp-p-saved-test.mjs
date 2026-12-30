// Group P tests: "Messaggi salvati" (saved messages, Telegram/Signal style).
// - "Messaggi salvati" in cima alla lista chat, sempre presente.
// - Si apre come una chat normale: si scrive un appunto, persiste dopo reload.
// - Long-press su un messaggio in un'altra chat -> "Salva nei messaggi salvati":
//   il messaggio compare nei Messaggi salvati (e resta anche nell'originale) + toast.
//
// Nota: altri agenti toccano gli stessi file in parallelo, quindi il dev server
// fa reload HMR a pagina intera che riportano alla lista chat (lo stato `screen`
// non persiste, `fc-chats` sì): ogni passo riapre la chat se serve.
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const sleep = (ms) => page.waitForTimeout(ms);
const composerVisible = async () => (await page.getByPlaceholder("Messaggio").count()) > 0;

// Click nativo sulla riga chat (il click sintetico via mouse può perdersi se un
// reload HMR avviene nel frattempo; il click DOM è istantaneo).
const clickChatRow = (name) =>
  page.evaluate((n) => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.includes(n));
    if (!b) return false;
    b.click();
    return true;
  }, name);

const openChat = async (name) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    await clickChatRow(name);
    await sleep(600);
    if (await composerVisible()) return true;
    await sleep(700);
  }
  return false;
};

const backToList = async () => {
  for (let i = 0; i < 3; i++) {
    if (!(await composerVisible())) return;
    await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === "Indietro");
      b?.click();
    });
    await sleep(500);
  }
};

const sendMessage = async (msg, chatName) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (!(await composerVisible())) await openChat(chatName);
      const box = page.getByPlaceholder("Messaggio").first();
      await box.click({ timeout: 8000 });
      await box.fill(msg);
      // Invio con Enter (enterSends è il default); fallback sul pulsante
      // Invia del composer (l'ultimo dei pulsanti "Invia" presenti nel DOM).
      await box.press("Enter");
      await sleep(500);
      if ((await text()).includes(msg)) return true;
      await page.getByRole("button", { name: "Invia" }).last().click({ timeout: 8000 });
      await sleep(500);
      if ((await text()).includes(msg)) return true;
    } catch {
      /* reload HMR nel frattempo: riprova */
    }
    await sleep(700);
  }
  return false;
};

const longPressSave = async (msg, chatName) => {
  // Long-press sul messaggio finché non compare il pulsante di salvataggio.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!(await composerVisible())) await openChat(chatName);
    const el = page.getByText(msg).first();
    try {
      await el.scrollIntoViewIfNeeded({ timeout: 8000 });
      const box = await el.boundingBox();
      if (!box) continue;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await sleep(650);
      await page.mouse.up();
      await sleep(400);
    } catch {
      await sleep(500);
      continue;
    }
    if ((await page.getByRole("button", { name: "Salva nei messaggi salvati" }).count()) > 0) return true;
    await sleep(500);
  }
  return false;
};

try {
  await page.goto(BASE);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(1200);

  // 1. "Messaggi salvati" in cima alla lista chat.
  const body1 = await text();
  const idxSaved = body1.indexOf("Messaggi salvati");
  const idxSofia = body1.indexOf("Sofia M.");
  log("saved-chat in cima alla lista", idxSaved >= 0 && idxSofia > 0 && idxSaved < idxSofia, `saved@${idxSaved} sofia@${idxSofia}`);

  // 2. Si apre come una chat normale: si scrive un appunto, persiste dopo reload.
  const opened = await openChat("Messaggi salvati");
  log("apre il thread Messaggi salvati", opened);
  const sent = await sendMessage("Appunto di prova salvato", "Messaggi salvati");
  log("appunto inviato nel thread", sent);
  await page.reload();
  await page.waitForTimeout(1000);
  await openChat("Messaggi salvati");
  const t2b = await text();
  log("appunto persiste dopo reload", t2b.includes("Appunto di prova salvato"));

  // 3. Long-press in un'altra chat -> "Salva nei messaggi salvati" + toast.
  await backToList();
  await openChat("Sofia M.");
  const sent2 = await sendMessage("Messaggio da salvare 456", "Sofia M.");
  log("messaggio di prova inviato a Sofia", sent2);
  const menuOpened = await longPressSave("Messaggio da salvare 456", "Sofia M.");
  log("long-press apre il menu con Salva nei messaggi salvati", menuOpened);
  if (menuOpened) {
    await page.getByRole("button", { name: "Salva nei messaggi salvati" }).first().click();
    await sleep(300);
    const toast = await text();
    log("toast di conferma salvataggio", toast.includes("Messaggio salvato nei Messaggi salvati"));
  } else {
    log("toast di conferma salvataggio", false, "pulsante Salva non trovato");
  }

  // 4. Il messaggio compare nei Messaggi salvati...
  await backToList();
  await openChat("Messaggi salvati");
  const t4 = await text();
  log("messaggio salvato presente nei Messaggi salvati", t4.includes("Messaggio da salvare 456"));
  // ...e resta anche nell'originale.
  await backToList();
  await openChat("Sofia M.");
  const t5 = await text();
  log("messaggio originale resta in Sofia", t5.includes("Messaggio da salvare 456"));

  // Screenshot: lista chat con "Messaggi salvati" in cima.
  await backToList();
  await sleep(500);
  await page.screenshot({ path: "screenshots/lotto4-09-saved.png" });
} catch (err) {
  log("test crashato", false, String(err));
} finally {
  await browser.close();
}

const failed = results.filter(([s]) => s === "FAIL").length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);

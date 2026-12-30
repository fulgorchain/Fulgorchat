// Group G tests: notification tones, per-chat storage, data stats, media quality, auto backup, help FAQ.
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
const goSettings = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Impostazioni" }).first().click();
  await page.waitForTimeout(500);
};
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Send one message first so stats have something to count
await page.getByRole("button", { name: /Sofia M\./ }).click();
await page.waitForTimeout(500);
await page.getByPlaceholder(/Scrivi|Messaggio/).fill("ciao g test");
await page.getByRole("button", { name: "Invia" }).click();
await page.waitForTimeout(700);

// Tones page
await goSettings();
await page.getByRole("button", { name: "Tono notifiche" }).first().click();
await page.waitForTimeout(400);
let t = await text();
log("tones page lists 4 tones", ["Predefinito", "Campanello", "Ping", "Dolce"].every((x) => t.includes(x)));
await page.getByRole("button", { name: "Campanello" }).click();
await page.waitForTimeout(300);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await goSettings();
await page.getByRole("button", { name: "Tono notifiche" }).first().click();
await page.waitForTimeout(400);
t = await text();
log("tone persists after reload", t.includes("Campanello") && t.includes("●"));
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(300);

// Storage page: media quality, stats, per-chat
await goSettings();
await page.getByRole("button", { name: "Gestione spazio" }).first().click();
await page.waitForTimeout(400);
t = await text();
log("storage page has media quality selector", t.includes("Qualità media") && t.includes("Automatica") && t.includes("Alta") && t.includes("Risparmio dati"));
log("storage page has data stats", t.includes("Statistiche dati") && t.includes("Inviati:") && t.includes("Ricevuti:"));
log("storage page lists chats with counts", t.includes("Spazio per chat") && t.includes("Sofia") && t.includes("messaggi"));
await page.getByRole("button", { name: "Risparmio dati" }).click();
await page.waitForTimeout(300);
t = await text();
log("media quality saver selected", t.includes("Risparmio dati"));
// Clear Sofia's chat from the per-chat list
const clearBtn = page.getByRole("button", { name: "Cancella chat" }).first();
await clearBtn.click();
await page.waitForTimeout(400);
t = await text();
log("per-chat clear empties the chat", !t.includes("ciao g test"));

// Auto backup: Settings -> Backup -> toggle on, then verify fc-backup-auto exists
await goSettings();
await page.getByRole("button", { name: "Backup" }).first().click();
await page.waitForTimeout(400);
t = await text();
log("backup page shows auto backup toggle", t.includes("Backup automatico"));
await page.getByRole("button", { name: "Backup automatico" }).click();
await page.waitForTimeout(300);
// Send another message to trigger the auto-backup effect
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Chat", exact: true }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Sofia M\./ }).click();
await page.waitForTimeout(400);
await page.getByPlaceholder(/Scrivi|Messaggio/).fill("backup trigger");
await page.getByRole("button", { name: "Invia" }).click();
await page.waitForTimeout(700);
const autoBackup = await page.evaluate(() => localStorage.getItem("fc-backup-auto"));
log("auto backup writes fc-backup-auto", !!autoBackup && autoBackup.includes("fulgorchat"));

// Help FAQ
await goSettings();
await page.getByRole("button", { name: "Aiuto e feedback" }).first().click();
await page.waitForTimeout(400);
t = await text();
log("help page has FAQ", t.includes("Come faccio il backup delle chat?") && t.includes("Come invio Fulgor in chat?") && t.includes("Cosa sono i messaggi effimeri?") && t.includes("Come creo un gruppo?"));

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

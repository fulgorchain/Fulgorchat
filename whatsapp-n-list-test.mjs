// Lotto 3 (n-list) tests: archived, pinned (max 3, pin order), single-chat lock.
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
const listText = async () => (await page.locator("section.flex.min-h-0.flex-1.flex-col").first().innerText()).replace(/\s+/g, " ");
const pressPin = async (digits) => {
  for (const d of digits) {
    await page.getByRole("button", { name: d, exact: true }).click();
    await page.waitForTimeout(120);
  }
};
// Long-press a chat row (by visible name) to open its action menu.
const longPressChat = async (nameRe) => {
  const row = page.getByRole("button", { name: nameRe }).first();
  // Centra la riga nella lista: in basso la tab bar copre le righe e il long-press finirebbe su di essa.
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  const box = await row.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await page.waitForTimeout(400);
};
const menuHas = async (label) => (await page.getByRole("button", { name: label }).count()) > 0;
// Chiude il menu contestuale: il backdrop ignora i click entro 700 ms dall'apertura,
// quindi si attende prima di cliccare.
const dismissMenu = async () => {
  await page.waitForTimeout(500);
  await page.mouse.click(195, 120);
  await page.waitForTimeout(400);
};
const goChatsTab = async () => {
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// ---------- (a) Archive via long-press ----------
await longPressChat(/Sofia M\./);
log("archive menu shows Archivia", await menuHas("Archivia"));
await page.getByRole("button", { name: "Archivia" }).click();
await page.waitForTimeout(500);
let t = await listText();
log("archived row appears with count 1", t.includes("Archiviate") && t.includes("Archiviate 1"));
log("archived chat gone from main list", !(await page.getByRole("button", { name: /Sofia M\./ }).count()));

// ---------- (b) Open archived, restore ----------
await page.getByRole("button", { name: /Archiviate/ }).first().click();
await page.waitForTimeout(500);
t = await listText();
log("archived list shows Sofia with readable preview", t.includes("Sofia M.") && t.includes("Perfetto. Ci vediamo alle 7!"));
await page.screenshot({ path: "screenshots/lotto3-01-archiviate.png" });
await longPressChat(/Sofia M\./);
log("archive menu shows Ripristina", await menuHas("Ripristina"));
await page.getByRole("button", { name: "Ripristina" }).click();
await page.waitForTimeout(500);
t = await listText();
log("restored chat back in main list", t.includes("Sofia M.") && !t.includes("Archiviate"));

// ---------- (c) Archive + reload persists ----------
await longPressChat(/Sofia M\./);
await page.getByRole("button", { name: "Archivia" }).click();
await page.waitForTimeout(500);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
t = await listText();
log("archive persists after reload", t.includes("Archiviate 1"));
await page.getByRole("button", { name: /Archiviate/ }).first().click();
await page.waitForTimeout(500);
await longPressChat(/Sofia M\./);
await page.getByRole("button", { name: "Ripristina" }).click();
await page.waitForTimeout(500);

// ---------- (d) Pin 3 chats in pinning order ----------
await longPressChat(/Liam Carter/);
await page.getByRole("button", { name: "Fissa in alto" }).click();
await page.waitForTimeout(400);
await longPressChat(/Emma Wilson/);
await page.getByRole("button", { name: "Fissa in alto" }).click();
await page.waitForTimeout(400);
await longPressChat(/Noah Kim/);
await page.getByRole("button", { name: "Fissa in alto" }).click();
await page.waitForTimeout(500);
t = await listText();
const iLiam = t.indexOf("Liam Carter");
const iEmma = t.indexOf("Emma Wilson");
const iNoah = t.indexOf("Noah Kim");
const iSofia = t.indexOf("Sofia M.");
log("3 pinned chats on top in pinning order", iLiam > -1 && iEmma > iLiam && iNoah > iEmma && iSofia > iNoah);
await longPressChat(/Liam Carter/);
log("pinned chat menu shows Togli da in alto", await menuHas("Togli da in alto"));
await dismissMenu();

// ---------- (e) 4th pin refused with toast ----------
await longPressChat(/Ava Chen/);
await page.getByRole("button", { name: "Fissa in alto" }).click();
await page.waitForTimeout(300);
t = await text();
log("4th pin shows max-3 toast", t.includes("Puoi fissare al massimo 3 chat"));
await longPressChat(/Ava Chen/);
log("4th chat stays unpinned", await menuHas("Fissa in alto"));
await dismissMenu();

// ---------- (f) Unpin one -> 4th becomes pinnable ----------
await longPressChat(/Noah Kim/);
await page.getByRole("button", { name: "Togli da in alto" }).click();
await page.waitForTimeout(400);
await longPressChat(/Ava Chen/);
await page.getByRole("button", { name: "Fissa in alto" }).click();
await page.waitForTimeout(500);
await longPressChat(/Ava Chen/);
log("after unpin, 4th chat can be pinned", await menuHas("Togli da in alto"));
await dismissMenu();

// ---------- (g) Pin order persists after reload ----------
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
t = await listText();
const gLiam = t.indexOf("Liam Carter");
const gEmma = t.indexOf("Emma Wilson");
const gAva = t.indexOf("Ava Chen");
const gSofia = t.indexOf("Sofia M.");
log("pin order persists after reload", gLiam > -1 && gEmma > gLiam && gAva > gEmma && gSofia > gAva);
await page.screenshot({ path: "screenshots/lotto3-02-fissate.png" });

// ---------- Set up app-lock PIN (needed to lock a chat) ----------
await page.getByRole("button", { name: "Impostazioni" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Sicurezza" }).first().click();
await page.waitForTimeout(500);
await page.getByPlaceholder("PIN a 6 cifre").fill("123456");
await page.getByRole("button", { name: "Imposta PIN" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "PIN", exact: true }).click();
await page.waitForTimeout(300);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
t = await text();
log("app lock screen on reload", t.includes("App bloccata"));
await pressPin("123456");
await page.waitForTimeout(600);
t = await text();
log("PIN unlocks app", !t.includes("App bloccata") && t.includes("FulgorChat"));

// ---------- (h) Lock a chat ----------
await longPressChat(/Ava Chen/);
log("menu shows Blocca chat", await menuHas("Blocca chat"));
await page.getByRole("button", { name: "Blocca chat" }).click();
await page.waitForTimeout(500);
t = await listText();
log("locked chat gone from main list, locked row count 1", !t.includes("Ava Chen") && t.includes("Chat bloccate 1"));

// ---------- (i) Open locked folder: auth required, preview hidden ----------
await page.getByRole("button", { name: /Chat bloccate/ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("locked folder asks for auth", t.includes("App bloccata"));
await pressPin("123456");
await page.waitForTimeout(600);
t = await listText();
log("locked folder shows chat with hidden preview", t.includes("Ava Chen") && t.includes("Chat bloccata") && !t.includes("Sto arrivando"));
await page.screenshot({ path: "screenshots/lotto3-08-chatlock.png" });

// ---------- (j) Unlock from folder ----------
await longPressChat(/Ava Chen/);
log("locked folder menu shows Sblocca chat", await menuHas("Sblocca chat"));
await page.getByRole("button", { name: "Sblocca chat" }).click();
await page.waitForTimeout(500);
t = await listText();
log("unlocked chat back in main list", t.includes("Ava Chen") && !t.includes("Chat bloccate"));

// ---------- (k) Lock persists after reload ----------
await longPressChat(/Ava Chen/);
await page.getByRole("button", { name: "Blocca chat" }).click();
await page.waitForTimeout(500);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await pressPin("123456");
await page.waitForTimeout(600);
t = await listText();
log("lock persists after reload", t.includes("Chat bloccate 1") && !t.includes("Ava Chen"));

// Clean state: turn the app lock off again
await page.getByRole("button", { name: "Impostazioni" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Sicurezza" }).first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Disattivato" }).click();
await page.waitForTimeout(300);

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

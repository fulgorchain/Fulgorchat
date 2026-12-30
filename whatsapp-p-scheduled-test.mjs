// Group P tests: messaggi programmati (long-press Invia -> Programma),
// consegna alla scadenza via intervallo di purge, Annulla, persistenza.
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.clock.install({ time: Date.now() }); // l'intervallo di purge usa il clock finto
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const scheduled = async () => page.evaluate(() => JSON.parse(localStorage.getItem("fc-scheduled") || "[]"));
const composer = () => page.getByPlaceholder("Messaggio");

const openThread = async () => {
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file).
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await composer().count()) return;
    try {
      await page.getByRole("button", { name: /Sofia M\./ }).first().click({ timeout: 5000 });
    } catch {
      /* riprova */
    }
    try {
      await composer().waitFor({ timeout: 5000 });
      await page.waitForTimeout(400);
      return;
    } catch {
      /* riprova */
    }
  }
  throw new Error("thread Sofia non aperto dopo 3 tentativi");
};

const longPressSend = async () => {
  const btn = page.getByRole("button", { name: "Invia", exact: true });
  const box = await btn.boundingBox();
  if (!box) return false;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.clock.fastForward(600); // il timer long-press (500 ms) usa il clock finto
  await page.mouse.up();
  await page.waitForTimeout(400);
  return (await text()).includes("Invia senza notifica");
};

const plusOneMin = () =>
  page.evaluate(() => {
    const d = new Date(Date.now() + 60000);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  });

const scheduleCurrentDraft = async () => {
  // Apre il foglio opzioni (ritenta una volta se un reload HMR ha perso la bozza).
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await longPressSend()) break;
    await page.waitForTimeout(300);
  }
  await page.getByRole("button", { name: "Programma messaggio", exact: true }).click();
  await page.waitForTimeout(400);
  const at = await plusOneMin();
  await page.locator('input[type="datetime-local"]').fill(at);
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Programma", exact: true }).click();
  await page.waitForTimeout(500);
};

const openScheduledView = async () => {
  await page.getByRole("button", { name: "Messaggi programmati", exact: true }).click();
  await page.waitForTimeout(500);
};
const closeOverlay = async () => {
  await page.mouse.click(195, 100); // tocco sul backdrop sopra il foglio
  await page.waitForTimeout(400);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await openThread();

// 1. Long-press Invia apre il foglio con le opzioni
await composer().fill("Programmato alfa 4821");
let opened = await longPressSend();
log("long-press Invia apre il foglio opzioni", opened && (await text()).includes("Programma messaggio"));
await page.getByRole("button", { name: "Programma messaggio", exact: true }).click();
await page.waitForTimeout(400);
let t = await text();
log("foglio programma mostra data/ora", t.includes("Scegli data e ora") && (await page.locator('input[type="datetime-local"]').count()) === 1);
await page.screenshot({ path: "screenshots/lotto4-08-scheduled.png" });

// 2. Programma a +1 minuto: non in chat, in coda
const atStr = await plusOneMin();
await page.locator('input[type="datetime-local"]').fill(atStr);
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Programma", exact: true }).click();
await page.waitForTimeout(500);
t = await text();
log("dopo la conferma il composer si svuota", (await composer().inputValue()) === "");
log("messaggio programmato NON in chat", !t.includes("Programmato alfa 4821"));
let list = await scheduled();
log(
  "messaggio in coda fc-scheduled con at ~+1min",
  list.length === 1 && list[0].text === "Programmato alfa 4821" && list[0].chatId === "sofia" && list[0].at > Date.now() && list[0].at <= Date.now() + 120000,
  JSON.stringify(list[0]),
);

// 3. Vista Messaggi programmati lo elenca
await openScheduledView();
t = await text();
log("vista programmati elenca il messaggio", t.includes("Messaggi programmati") && t.includes("Programmato alfa 4821"));
await closeOverlay();

// 4. Avanti di 61s: il purge lo consegna in chat
await page.clock.fastForward(61000);
await page.waitForTimeout(800);
t = await text();
log("dopo 61s il messaggio compare in chat", t.includes("Programmato alfa 4821"));
list = await scheduled();
log("coda svuotata dopo la consegna", list.length === 0, JSON.stringify(list));

// 5. Annulla ne elimina uno dalla coda
await composer().fill("Programmato beta 7390");
await scheduleCurrentDraft();
list = await scheduled();
log("secondo messaggio in coda", list.length === 1 && list[0].text === "Programmato beta 7390", JSON.stringify(list[0]));
await openScheduledView();
await page.getByRole("button", { name: "Annulla", exact: true }).click();
await page.waitForTimeout(500);
list = await scheduled();
log("Annulla lo elimina dalla coda", list.length === 0, JSON.stringify(list));
t = await text();
log("dopo Annulla non è più nella vista", !t.includes("Programmato beta 7390"));
await closeOverlay();

// 6. Persistenza dopo reload
await composer().fill("Programmato gamma 1156");
await scheduleCurrentDraft();
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(1200);
list = await scheduled();
log("coda persiste dopo reload", list.length === 1 && list[0].text === "Programmato gamma 1156", JSON.stringify(list));
await openThread();
await openScheduledView();
t = await text();
log("vista programmati dopo reload lo elenca", t.includes("Programmato gamma 1156"));

await page.clock.resume().catch(() => {});
await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);

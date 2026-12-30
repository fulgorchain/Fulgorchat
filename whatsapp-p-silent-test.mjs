// Group P tests: invia senza notifica (long-press Invia -> "Invia senza notifica"),
// flag silent: true sul Msg in fc-chats; l'invio normale non ha il flag.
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
const composer = () => page.getByPlaceholder("Messaggio");
const sofiaMsgs = async () =>
  page.evaluate(() => {
    const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
    const c = chats.find((x) => x.id === "sofia");
    return c ? c.messages : [];
  });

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
  await page.waitForTimeout(650); // timer long-press 500 ms (orologio reale qui)
  await page.mouse.up();
  await page.waitForTimeout(400);
  return (await text()).includes("Invia senza notifica");
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await openThread();

// 1. Long-press Invia apre il foglio con l'opzione silenziosa
await composer().fill("Silenzioso delta 9024");
let opened = await longPressSend();
let t = await text();
log("long-press Invia apre il foglio opzioni", opened, t.slice(0, 300));
log("foglio mostra la riga esplicativa sul silenzioso", t.includes("senza notifica né suono"));
await page.screenshot({ path: "screenshots/lotto4-10-silent.png" });

// 2. Invia senza notifica: messaggio in chat con silent: true
await page.getByRole("button", { name: "Invia senza notifica", exact: true }).click();
await page.waitForTimeout(600);
t = await text();
log("messaggio silenzioso inviato in chat", t.includes("Silenzioso delta 9024"));
let msgs = await sofiaMsgs();
const silentMsg = msgs.find((m) => m.text === "Silenzioso delta 9024");
log("flag silent: true in fc-chats", silentMsg?.silent === true, JSON.stringify(silentMsg));

// 3. Invio normale (tap): nessun flag silent
await composer().fill("Normale epsilon 3371");
await page.getByRole("button", { name: "Invia", exact: true }).click();
await page.waitForTimeout(600);
t = await text();
log("messaggio normale inviato in chat", t.includes("Normale epsilon 3371"));
msgs = await sofiaMsgs();
const normalMsg = msgs.find((m) => m.text === "Normale epsilon 3371");
log("invio normale senza flag silent", normalMsg !== undefined && normalMsg.silent === undefined, JSON.stringify(normalMsg));

// 4. Il tap normale non apre il foglio
await composer().fill("Tap zeta 5588");
await page.getByRole("button", { name: "Invia", exact: true }).click();
await page.waitForTimeout(500);
t = await text();
log("tap breve invia senza aprire il foglio", t.includes("Tap zeta 5588") && !t.includes("Opzioni di invio"));

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);

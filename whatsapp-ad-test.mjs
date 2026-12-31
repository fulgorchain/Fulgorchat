// Group AD test: link di invito/chiamata puntano all'app vera e si aprono;
// il messaggio eliminato per tutti non mostra più il testo in nessuna
// superficie (thread, lista, ricerca, importanti, salvati, inoltrato, export).
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = "http://localhost:8080/";
const SECRET = "SEGRETO-DA-CANCELLARE-99";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 300) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const secretGone = async (where) => {
  const t = await text();
  return [!t.includes(SECRET), t.includes(SECRET) ? `secret still in ${where}` : "clean"];
};

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "domcontentloaded" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
// Attesa di prontezza: il server è lento e l'idratazione arriva dopo la
// shell SSR; aspettare la ricerca visibile + 2s prima di cliccare.
await page.getByPlaceholder("Cerca chat").waitFor({ timeout: 30000 });
await page.waitForTimeout(2000);

async function openChat(name) {
  // Il click può perdersi se un salvataggio di un altro agente fa ripartire
  // l'HMR proprio in quel momento: riprova finché non compare il composer.
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.getByText(name, { exact: true }).first().click();
    try {
      await page.getByPlaceholder("Messaggio").waitFor({ timeout: 5000 });
      return;
    } catch {
      await page.waitForTimeout(1000);
    }
  }
  await page.getByPlaceholder("Messaggio").waitFor({ timeout: 10000 });
}
async function backToList() {
  await page.getByRole("button", { name: "Indietro" }).first().click();
  await page.waitForTimeout(500);
}
async function longPressSecret() {
  // Il testo del messaggio dentro la sua bolla (id msg-<id>): la barra dei
  // fissati in cima contiene lo stesso testo e non va premuta.
  const el = page.locator('[id^="msg-"]', { hasText: SECRET }).first().getByText(SECRET, { exact: false }).first();
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(550);
  await page.mouse.up();
  await page.waitForTimeout(400);
}
async function swipeRightSecret() {
  const el = page.locator('[id^="msg-"]', { hasText: SECRET }).first().getByText(SECRET, { exact: false }).first();
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(cx + i * 9, cy);
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
}

// --- Prepara: invia il segreto in Sofia, citalo, stellalo, fissalo, inoltralo, salvalo
await openChat("Sofia M.");
await page.getByPlaceholder("Messaggio").fill(SECRET);
await page.keyboard.press("Enter");
await page.waitForTimeout(600);
log("secret message sent", (await text()).includes(SECRET));

await swipeRightSecret();
await page.getByPlaceholder("Messaggio").fill("eco-risposta");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);

await longPressSecret();
await page.getByRole("button", { name: "Speciale" }).click();
await page.waitForTimeout(400);

await longPressSecret();
await page.getByRole("button", { name: "Fissa" }).click();
await page.waitForTimeout(400);

await longPressSecret();
await page.getByRole("button", { name: "Inoltra" }).click();
await page.waitForTimeout(500);
await page.getByText("Liam Carter", { exact: true }).first().click();
await page.waitForTimeout(500);

await longPressSecret();
await page.getByRole("button", { name: "Salva nei messaggi salvati" }).click();
await page.waitForTimeout(400);

// Bozza di risposta aperta sul segreto, poi elimina per tutti
await swipeRightSecret();
log("reply draft open before delete", (await text()).includes(SECRET));
await longPressSecret();
await page.getByRole("button", { name: "Elimina" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Elimina per tutti" }).click();
await page.waitForTimeout(600);
let t = await text();
log("thread shows deleted placeholder", t.includes("Eliminato anche per Sofia M."));
log("reply quote shows unavailable placeholder", t.includes("Messaggio non disponibile"));
let [ok, d] = await secretGone("thread (incl. draft bar)");
log("thread hides secret everywhere after delete", ok, d);
await page.screenshot({ path: "screenshots/lotto4-40-messaggio-eliminato.png" });

// Lista: anteprima senza segreto
await backToList();
[ok, d] = await secretGone("chat list");
log("chat list preview hides secret", ok, d);

// Ricerca in lista: nessun risultato per il segreto
await page.getByPlaceholder("Cerca chat").fill(SECRET);
await page.waitForTimeout(500);
t = await text();
log("list search finds no secret", !t.includes(SECRET), t.includes(SECRET) ? "secret in search" : "clean");
await page.getByPlaceholder("Cerca chat").fill("");
await page.waitForTimeout(400);

// Messaggi salvati: la copia è stata eliminata con l'originale
await openChat("Messaggi salvati");
[ok, d] = await secretGone("saved chat");
log("saved copy scrubbed with the original", ok, d);

// Liam: la copia inoltrata è stata eliminata con l'originale
await backToList();
await openChat("Liam Carter");
[ok, d] = await secretGone("Liam chat");
log("forwarded copy scrubbed with the original", ok, d);

// Messaggi importanti: la stella è caduta con l'originale
await backToList();
await openChat("Sofia M.");
await page.locator("header").getByText("Sofia M.", { exact: true }).first().click();
await page.waitForTimeout(600);
t = await text();
log("info screen opens", t.includes("Messaggi importanti"));
await page.getByText("Messaggi importanti", { exact: true }).click();
await page.waitForTimeout(600);
[ok, d] = await secretGone("starred view");
log("starred view hides secret", ok, d);
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Indietro" }).first().click(); // Info -> thread
await page.waitForTimeout(500);

// Export di Sofia e dei Salvati: niente segreto
async function exportHasNoSecret() {
  const dl = page.waitForEvent("download", { timeout: 10000 });
  await page.getByText("Esporta chat", { exact: true }).click();
  const download = await dl;
  const content = fs.readFileSync(await download.path(), "utf8");
  return [!content.includes(SECRET), content.includes(SECRET) ? "secret in export" : "clean"];
}
await page.locator("header").getByText("Sofia M.", { exact: true }).first().click();
await page.waitForTimeout(600);
[ok, d] = await exportHasNoSecret();
log("Sofia export hides secret", ok, d);
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(400);
await backToList();
await openChat("Messaggi salvati");
await page.locator("header").getByText("Messaggi salvati", { exact: true }).first().click();
await page.waitForTimeout(600);
t = await text();
if (t.includes("Esporta chat")) {
  [ok, d] = await exportHasNoSecret();
  log("saved-chat export hides secret", ok, d);
} else {
  log("saved-chat export hides secret", false, "no export button in saved info");
}

// --- BUG 1: i link ora puntano all'app vera
await page.getByRole("button", { name: "Indietro" }).first().click().catch(() => {});
await page.waitForTimeout(400);
await backToList().catch(() => {});
await openChat("Team design");
await page.locator("header").getByText("Team design", { exact: true }).first().click();
await page.waitForTimeout(600);
t = await text();
log("group invite link points to the real app", t.includes("fulgorchat.vercel.app/?join=design"), t.match(/fulgorchat\.vercel\.app\/\?join=\S+/)?.[0] ?? "no link shown");
log("group invite link has no dead domain", !t.includes("fulgor.chat"));

// Call link
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(400);
await backToList().catch(() => {});
await page.getByRole("button", { name: "Chiamate" }).first().click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: /Crea link/ }).click();
await page.waitForTimeout(600);
t = await text();
const callUrl = t.match(/fulgorchat\.vercel\.app\/\?call=\S+/)?.[0] ?? "";
log("call link points to the real app", !!callUrl, callUrl || "no link shown");
log("call link has no dead domain", !t.includes("fulgor.chat"));
const callCode = await page.evaluate(() => {
  const links = JSON.parse(localStorage.getItem("fc-call-links") || "[]");
  return links[0]?.code ?? "";
});

// Deep link fresh: ?join=design apre il foglio di invito e fa entrare nel gruppo
const page2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page2.goto(BASE + "?join=design", { waitUntil: "domcontentloaded" });
await page2.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
await page2.getByPlaceholder("Cerca chat").waitFor({ timeout: 30000 });
await page2.getByRole("button", { name: "Entra nel gruppo" }).waitFor({ timeout: 30000 });
t = (await page2.locator("body").innerText()).replace(/\s+/g, " ");
log("fresh ?join=design opens the invite sheet", t.includes("Invito al gruppo") && t.includes("Team design"));
await page2.screenshot({ path: "screenshots/lotto4-39-link-gruppo.png" });
await page2.getByRole("button", { name: "Entra nel gruppo" }).click();
await page2.waitForTimeout(800);
t = (await page2.locator("body").innerText()).replace(/\s+/g, " ");
log("join sheet enters the group thread", t.includes("Team design") && t.includes("i nuovi mockup sono pronti"));
await page2.close();

// Deep link fresh: ?join=gruppo-inesistente mostra "non trovato"
const page3 = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page3.goto(BASE + "?join=gruppo-che-non-esiste", { waitUntil: "domcontentloaded" });
await page3.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
await page3.getByPlaceholder("Cerca chat").waitFor({ timeout: 30000 });
await page3.getByText("Gruppo non trovato su questo dispositivo").waitFor({ timeout: 30000 });
t = (await page3.locator("body").innerText()).replace(/\s+/g, " ");
log("fresh ?join=unknown shows not-found sheet", t.includes("Gruppo non trovato su questo dispositivo"));
await page3.close();

// Deep link fresh: ?call=<codice> apre il foglio del link
if (callCode) {
  const page4 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page4.goto(BASE + `?call=${callCode}`, { waitUntil: "domcontentloaded" });
  await page4.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
  await page4.getByPlaceholder("Cerca chat").waitFor({ timeout: 30000 });
  await page4.getByText("Link per le chiamate").waitFor({ timeout: 30000 });
  t = (await page4.locator("body").innerText()).replace(/\s+/g, " ");
  log("fresh ?call=code opens the call sheet", t.includes("Link per le chiamate") && t.includes(callCode));
  await page4.close();
  const page5 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page5.goto(BASE + "?call=codice-finto", { waitUntil: "domcontentloaded" });
  await page5.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
  await page5.getByPlaceholder("Cerca chat").waitFor({ timeout: 30000 });
  await page5.getByText("Codice non riconosciuto su questo dispositivo").waitFor({ timeout: 30000 });
  t = (await page5.locator("body").innerText()).replace(/\s+/g, " ");
  log("fresh ?call=unknown shows not-recognized note", t.includes("Codice non riconosciuto su questo dispositivo"));
  await page5.close();
} else {
  log("fresh ?call=code opens the call sheet", false, "no call code created");
}

console.log("\n--- RIEPILOGO ---");
let fails = 0;
for (const [s, n, d] of results) {
  console.log(s, n, d ? "— " + d : "");
  if (s === "FAIL") fails++;
}
console.log(fails === 0 ? "ALL PASS" : `${fails} FAILURES`);
await browser.close();
process.exit(fails === 0 ? 0 : 1);

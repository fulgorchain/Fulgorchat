// Lotto 3 test: liste broadcast + community.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + detail : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

const consoleErrors = [];
const pageErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => pageErrors.push(String(e)));

const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const wait = (ms) => page.waitForTimeout(ms);
const backToChats = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await wait(400);
};
const sheet = () => page.locator("div.fixed.inset-0").last();
const MSG = "Ciao a tutti broadcast";

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await wait(800);

// (a) voce "Nuova lista broadcast" nel menu nuovo (TabBar)
log("bc: voce Nuova lista broadcast nel menu nuovo", (await page.getByRole("button", { name: "Nuova lista broadcast" }).count()) > 0);

// (b) creazione: 1 contatto -> errore; 2 contatti -> lista creata
await page.getByRole("button", { name: "Nuova lista broadcast" }).click();
await wait(500);
await page.getByPlaceholder("Es. Clienti").fill("BC Prova");
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await wait(200);
await page.getByRole("button", { name: /Crea lista broadcast/ }).click();
await wait(400);
let t = await text();
log("bc: 1 contatto mostra errore", t.includes("Scegli almeno 2 contatti"));
await page.getByRole("button", { name: /Liam Carter/ }).first().click();
await wait(200);
await page.getByRole("button", { name: /Crea lista broadcast/ }).click();
await wait(600);
t = await text();
log("bc: lista creata e thread aperto", t.includes("BC Prova") && t.includes("Lista broadcast creata"));

// lista visibile in chats con badge megafono
await backToChats();
t = await text();
log("bc: lista visibile in chats con badge Lista broadcast", t.includes("BC Prova") && t.includes("Lista broadcast"));

// (c) invio messaggio nella lista -> thread + chat 1:1 di entrambi
await page.getByRole("button", { name: /BC Prova/ }).first().click();
await wait(500);
await page.getByPlaceholder("Messaggio").fill(MSG);
await page.getByRole("button", { name: "Invia" }).click();
await wait(600);
t = await text();
log("bc: messaggio visibile nel thread della lista", t.includes(MSG));
await page.screenshot({ path: "screenshots/lotto3-05-broadcast.png" });
await backToChats();
const previews = await page.evaluate(() => {
  const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
  const pick = (id) => chats.find((c) => c.id === id);
  return {
    sofia: pick("sofia")?.previewRaw,
    liam: pick("liam")?.previewRaw,
    sofiaHas: (pick("sofia")?.messages ?? []).some((m) => m.text === "Ciao a tutti broadcast"),
    liamHas: (pick("liam")?.messages ?? []).some((m) => m.text === "Ciao a tutti broadcast"),
  };
});
log("bc: fan-out in chat 1:1 di Sofia", previews.sofiaHas === true, `preview=${previews.sofia}`);
log("bc: fan-out in chat 1:1 di Liam", previews.liamHas === true, `preview=${previews.liam}`);
log("bc: anteprime 1:1 aggiornate", previews.sofia === MSG && previews.liam === MSG);

// (d) persistenza broadcast dopo reload
await page.reload({ waitUntil: "networkidle" });
await wait(800);
t = await text();
log("bc: lista persiste dopo reload", t.includes("BC Prova") && t.includes("Lista broadcast"));

// (e) voce Community in cima alla lista chat
log("cm: voce Community presente", (await page.getByRole("button", { name: "Community", exact: true }).count()) > 0);

// (f) crea community con nome/descrizione -> home con gruppo annunci
await page.getByRole("button", { name: "Community", exact: true }).click();
await wait(500);
t = await text();
log("cm: elenco vuoto + pulsante Crea community", t.includes("Nessuna community ancora") && t.includes("Crea community"));
await page.getByRole("button", { name: "Crea community", exact: true }).first().click();
await wait(400);
await sheet().getByPlaceholder("Es. Fulgor Fans").fill("Community Prova");
await sheet().getByPlaceholder("Di cosa parla questa community?").fill("Gruppi di prova");
await sheet().getByRole("button", { name: "Crea community", exact: true }).click();
await wait(600);
t = await text();
log(
  "cm: community creata, home con annunci",
  t.includes("Community Prova") && t.includes("Gruppi di prova") && t.includes("Community Prova · Annunci") && t.includes("Annunci"),
);

// (g) aggiungi un gruppo esistente alla community
await page.getByRole("button", { name: "Aggiungi gruppi", exact: true }).click();
await wait(400);
t = await text();
log("cm: foglio aggiungi gruppi elenca i gruppi", t.includes("Scegli i gruppi da aggiungere") && t.includes("Team design"));
await sheet().getByRole("button", { name: /Team design/ }).first().click();
await wait(200);
await sheet().getByRole("button", { name: /Aggiungi gruppi/ }).click();
await wait(500);
t = await text();
log("cm: gruppo aggiunto e visibile nella home", t.includes("Team design"));
await wait(2500); // lascia sparire il toast prima dello screenshot
await page.screenshot({ path: "screenshots/lotto3-06-community.png" });

// (h) gruppo annunci in sola lettura per non-admin
await page.evaluate(() => {
  const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
  const ann = chats.find((c) => (c.name || "").endsWith("· Annunci"));
  if (ann) ann.admins = ["sofia"];
  localStorage.setItem("fc-chats", JSON.stringify(chats));
});
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await page.getByRole("button", { name: /Community Prova · Annunci/ }).first().click();
await wait(600);
t = await text();
log("cm: annunci bloccato per non-admin (banner)", t.includes("Solo gli amministratori possono scrivere"));
log("cm: annunci bloccato per non-admin (no input)", (await page.getByPlaceholder("Messaggio").count()) === 0);
// ripristina admin e torna alla home community
await page.evaluate(() => {
  const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
  const ann = chats.find((c) => (c.name || "").endsWith("· Annunci"));
  if (ann) ann.admins = ["me"];
  localStorage.setItem("fc-chats", JSON.stringify(chats));
});
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await page.getByRole("button", { name: "Community", exact: true }).click();
await wait(500);
await page.getByRole("button", { name: /Community Prova/ }).first().click();
await wait(500);

// (i) rimuovi gruppo dalla community
await page.getByRole("button", { name: "Rimuovi" }).first().click();
await wait(500);
t = await text();
log("cm: gruppo rimosso sparisce dalla home", !t.includes("Team design") && t.includes("Community Prova · Annunci"));

// (j) persistenza community dopo reload
await page.reload({ waitUntil: "networkidle" });
await wait(800);
t = await text();
log("cm: community persiste dopo reload", t.includes("BC Prova"));
await page.getByRole("button", { name: "Community", exact: true }).click();
await wait(500);
t = await text();
log("cm: elenco community persiste dopo reload", t.includes("Community Prova"));
await page.getByRole("button", { name: /Community Prova/ }).first().click();
await wait(500);
t = await text();
log("cm: home community persiste dopo reload (annunci)", t.includes("Community Prova · Annunci"));

console.log("\n--- console errors ---");
console.log(JSON.stringify(consoleErrors, null, 2));
console.log("--- page errors ---");
console.log(JSON.stringify(pageErrors, null, 2));
console.log(`\nTOTAL: ${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();

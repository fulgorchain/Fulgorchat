// Group O tests: quoted reply (Rispondi) from long-press, WhatsApp style.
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
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

async function longPress(loc) {
  const box = await loc.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await page.waitForTimeout(400);
}
async function send(msg) {
  await page.getByPlaceholder("Messaggio").fill(msg);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
}
// Open the reply draft with a right swipe (WhatsApp gesture).
async function swipeRight(loc, px = 90) {
  // Parti dal bordo sinistro della riga del messaggio (la riga è larga tutto
  // lo schermo): così il trascinamento resta dentro la viewport anche per i
  // messaggi propri, che stanno a destra.
  const row = loc.locator("xpath=ancestor::div[@id][starts-with(@id, 'msg-')][1]");
  const box = await row.boundingBox();
  const startX = box.x + 12;
  const cy = box.y + box.height / 2;
  await page.mouse.move(startX, cy);
  await page.mouse.down();
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(startX + (px * i) / steps, cy);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
}
async function openReply(loc) {
  await loc.scrollIntoViewIfNeeded();
  await swipeRight(loc);
}

// Open Sofia thread
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);

// 1. Reply to someone else's seed message (swipe); the long-press menu has no Rispondi voice
const seed = page.locator("text=Ti ho appena mandato i contratti").first();
await seed.scrollIntoViewIfNeeded();
await longPress(seed);
log("long-press menu has no Rispondi voice", (await page.locator("button", { hasText: "Rispondi" }).count()) === 0);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
await openReply(seed);
let t = await text();
log("composer bar shows sender Sofia M. + snippet", t.includes("Sofia M.") && t.includes("contratti"), t.slice(0, 200));
// X cancels the draft: snippet goes back to a single occurrence (the original only)
await page.getByRole("button", { name: "Chiudi" }).last().click();
await page.waitForTimeout(400);
log("X cancels the reply draft", (await page.locator("text=Ti ho appena mandato i contratti").count()) === 1);

// 2. Reply to own message
await send("ciao originale");
for (let i = 0; i < 4; i++) {
  await send(`riempitivo ${i} con un testo lungo che occupa più righe nella conversazione per spingere il messaggio originale verso l'alto`);
}
const orig = page.locator("text=ciao originale").first();
await openReply(orig);
t = await text();
log("composer bar shows Tu + snippet for own message", (await page.locator("text=ciao originale").count()) >= 2, t.slice(-200));
await send("ecco la risposta");
await page.waitForTimeout(400);
const quoteBtn = page.locator("button", { hasText: "ciao originale" });
log("sent bubble shows quote block (Tu + snippet)", (await quoteBtn.count()) === 1 && (await quoteBtn.first().innerText()).includes("Tu"));

// 3. Tap the quote: original scrolls into view
const before = await page.locator("text=ciao originale").first().boundingBox();
log("original is out of view before tap", !before || before.y < 0 || before.y > 844, `y=${before?.y}`);
await quoteBtn.first().click();
await page.waitForTimeout(900);
const after = await page.locator("text=ciao originale").first().boundingBox();
log("tap on quote scrolls to the original", !!after && after.y >= 0 && after.y < 844, `y=${after?.y}`);

// 4. Persistence after reload
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
log(
  "quote persists after reload",
  (await page.locator("text=ecco la risposta").count()) >= 1 && (await page.locator("button", { hasText: "ciao originale" }).count()) === 1,
);

// 5. Reply to a media message (photo): the picker opens the photo editor,
// which must be confirmed with Invia before the photo is sent.
await page.setInputFiles('input[type="file"][accept="image/*"]:not([capture])', "/tmp/test-photo.png");
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Invia" }).last().click();
await page.waitForTimeout(1500);
const photoImg = page.locator('img[alt="Foto"]').first();
log("photo sent", (await photoImg.count()) >= 1);
await openReply(photoImg);
t = await text();
log("reply to photo shows Foto snippet in the bar", t.includes("Foto"));
await send("bella foto");
await page.waitForTimeout(400);
log("reply to photo shows quote in the bubble", (await page.locator("button", { hasText: "Foto" }).count()) >= 1);

// 6. Deleted original -> "Messaggio non disponibile"
await send("da eliminare");
const del = page.locator("text=da eliminare").first();
await openReply(del);
await send("risposta orfana");
await page.waitForTimeout(400);
const del2 = page.locator("text=da eliminare").first();
await del2.scrollIntoViewIfNeeded();
await longPress(del2);
await page.getByRole("button", { name: "Elimina", exact: true }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Elimina per tutti" }).click();
await page.waitForTimeout(500);
t = await text();
log("quote of deleted message shows Messaggio non disponibile", t.includes("Messaggio non disponibile"), t.slice(-300));

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

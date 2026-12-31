// Videochiamata in testata accanto alla cornetta, composer più largo
// (richiesta di Fabrizio): il pulsante video lascia il composer e va
// nell'header della chat; il videomessaggio tondo resta nella tendina
// allegati (+).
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
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);

// 1. Un solo pulsante Videochiamata, in testata, subito accanto alla cornetta
const videoBtns = page.getByRole("button", { name: "Videochiamata", exact: true });
log("un solo pulsante Videochiamata nel thread", (await videoBtns.count()) === 1);
const adj = await page.evaluate(() => {
  const header = document.querySelector("header");
  const phone = header.querySelector('button[aria-label="Chiamata"]');
  const video = header.querySelector('button[aria-label="Videochiamata"]');
  if (!phone || !video) return { found: false };
  const pr = phone.getBoundingClientRect();
  const vr = video.getBoundingClientRect();
  const hr = header.getBoundingClientRect();
  return {
    found: true,
    sameRow: Math.abs(pr.top - vr.top) < 2,
    adjacent: Math.abs(vr.left - pr.right) < 2,
    videoInHeader: header.contains(video),
    headerHeight: Math.round(hr.height),
  };
});
log("video in testata accanto alla cornetta, stessa riga", adj.found && adj.sameRow && adj.adjacent && adj.videoInHeader, JSON.stringify(adj));
log("testata non più alta di prima (<=110px)", adj.headerHeight <= 110, `header ${adj.headerHeight}px`);

// 2. Nel composer non c'è più nessun pulsante video
const inComposer = await page.evaluate(() => {
  const input = document.querySelector('input[placeholder="Messaggio"]');
  if (!input) return { found: false };
  const row = input.parentElement.parentElement;
  return { found: true, videoInRow: row.querySelector('button[aria-label="Videochiamata"]') !== null };
});
log("nessun pulsante video nel composer", inComposer.found && inComposer.videoInRow === false);

// 3. Il campo messaggi si è allargato (prima: area testo 124px, contenitore 172px)
const size = await page.evaluate(() => {
  const input = document.querySelector('input[placeholder="Messaggio"]');
  if (!input) return { found: false };
  const cs = getComputedStyle(input);
  const contentW = input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const container = input.parentElement;
  const cr = container.getBoundingClientRect();
  return { found: true, inputContentWidth: Math.round(contentW), containerWidth: Math.round(cr.width) };
});
log("area testo più larga di prima (>=150px, era 124px)", size.inputContentWidth >= 150, JSON.stringify(size));

await page.screenshot({ path: "screenshots/lotto4-34-video-header.png" });
log("screenshot lotto4-34-video-header.png salvato", true);

// 4. Tap sul video in testata -> videochiamata; poi termina
await videoBtns.first().click();
await page.waitForTimeout(1000);
let t = await text();
log("tap video in testata apre la videochiamata", t.includes("In chiamata") && t.includes("Sofia M."), t.slice(0, 200));
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(600);
log("videochiamata terminata, si torna nel thread", (await page.getByPlaceholder("Messaggio").count()) > 0);

// 5. Chiamata vocale invariata: tap cornetta -> chiamata solo audio (niente flip)
await page.getByRole("button", { name: "Chiamata", exact: true }).first().click();
await page.waitForTimeout(1200);
t = await text();
log("cornetta apre la chiamata vocale", t.includes("In chiamata"), t.slice(0, 200));
log("niente flip in chiamata solo audio", (await page.getByRole("button", { name: "Gira fotocamera" }).count()) === 0);
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(600);

// 6. Videomessaggio tondo dalla tendina allegati (+) — il tile va cercato
// dentro il foglio allegati: la bolla videomessaggio in chat è un <button>
// con lo stesso nome accessibile ("Video messaggio").
await page.getByRole("button", { name: "Allega", exact: true }).click();
await page.waitForTimeout(400);
await page.locator("div.shrink-0.grid-cols-4").getByRole("button", { name: "Video messaggio", exact: true }).click();
await page.waitForTimeout(800);
t = await text();
log("tile allegati apre il registratore video", t.includes("Registra un video messaggio"), t.slice(0, 200));
await page.getByRole("button", { name: "Simula registrazione", exact: true }).click();
await page.waitForTimeout(1000);
log("bolla videomsg tonda inviata dalla tendina", (await page.locator('[data-videomsg="true"]').count()) >= 1);

await browser.close();
const fails = results.filter((r) => r[0] === "FAIL").length;
console.log(`DONE ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);

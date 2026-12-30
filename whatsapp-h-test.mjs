// Group H tests: video status, 24h expiry, status privacy.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.clock.install({ time: Date.now() }); // installato prima del caricamento: l'intervallo di purge usa il clock finto
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const statusRow = () => page.locator("div.flex.gap-3.overflow-x-auto").first();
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

// Status row starts with the seed statuses
let rowText = await statusRow().innerText();
log("status row shows seed statuses", rowText.includes("Sofia") && rowText.includes("Liam") && rowText.includes("Emma"));

// Video status: open composer, attach a video, publish
await page.getByRole("button", { name: "Aggiungi stato" }).click();
await page.waitForTimeout(500);
const videoInput = page.locator('input[accept="video/*"]');
log("composer has a video input", (await videoInput.count()) === 1);
await videoInput.setInputFiles("public/skins/cat.mp4");
await page.waitForTimeout(600);
const composerVideo = page.locator("video").first();
log("video preview appears in composer", await composerVideo.isVisible().catch(() => false));
await page.getByRole("button", { name: "Pubblica" }).click();
await page.waitForTimeout(600);
const viewerVideo = page.locator("div.fixed.inset-0.z-50 video").first();
log("published video status plays in viewer", (await viewerVideo.count()) === 1);
await page.keyboard.press("Escape").catch(() => {});
await page.getByRole("button", { name: "Chiudi" }).first().click().catch(() => {});
await page.waitForTimeout(400);
rowText = await statusRow().innerText();
log("my status is in the row after publish", rowText.includes("Il mio stato"));

// 24h expiry: fast-forward the clock 25h so the purge interval drops every status
await page.clock.fastForward(25 * 3600 * 1000 + 31000);
await page.waitForTimeout(800);
rowText = await statusRow().innerText();
log("statuses older than 24h are purged", !rowText.includes("Sofia") && !rowText.includes("Liam") && !rowText.includes("Emma"));

// Status privacy: Stato -> Nessuno hides my status from the row
await page.clock.resume().catch(() => {});
await goSettings();
await page.getByRole("button", { name: "Privacy" }).first().click();
await page.waitForTimeout(400);
const privacyRows = page.locator("div.rounded-2xl.bg-surface.p-3");
await privacyRows.nth(3).getByRole("button", { name: "Nessuno" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Chat", exact: true }).click();
await page.waitForTimeout(500);
rowText = await statusRow().innerText();
log("status privacy Nessuno hides my status", !rowText.includes("Il mio stato"));
// Back to Tutti: my status cell returns
await goSettings();
await page.getByRole("button", { name: "Privacy" }).first().click();
await page.waitForTimeout(400);
await privacyRows.nth(3).getByRole("button", { name: "Tutti" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Chat", exact: true }).click();
await page.waitForTimeout(500);
rowText = await statusRow().innerText();
log("status privacy Tutti shows my status again", rowText.includes("Il mio stato"));

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

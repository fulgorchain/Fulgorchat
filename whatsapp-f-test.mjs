// Group F tests: privacy granularity, two-step PIN, app lock.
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
const pressPin = async (digits) => {
  for (const d of digits) {
    await page.getByRole("button", { name: d, exact: true }).click();
    await page.waitForTimeout(120);
  }
};
const goSettings = async () => {
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Impostazioni" }).first().click();
  await page.waitForTimeout(500);
};
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Settings -> Privacy
await goSettings();
await page.getByRole("button", { name: "Privacy" }).first().click();
await page.waitForTimeout(500);
let t = await text();
log("privacy page has 3-way selectors", t.includes("Ultimo accesso") && t.includes("I miei contatti") && t.includes("Nessuno") && t.includes("Stato"));
// Set last seen to Nessuno (the third pill in the Ultimo accesso row)
const privacyRows = page.locator("div.rounded-2xl.bg-surface.p-3");
await privacyRows.nth(0).getByRole("button", { name: "Nessuno" }).click();
await page.waitForTimeout(400);
// Back to settings, then contacts: presence must be hidden (handle shown instead)
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Contatti", exact: true }).click();
await page.waitForTimeout(500);
t = await text();
log("presence hidden when last seen is Nessuno", t.includes("@sofia.m") && !t.includes("Online ora"));

// Settings -> Security -> set PIN
await goSettings();
await page.getByRole("button", { name: "Sicurezza" }).first().click();
await page.waitForTimeout(500);
t = await text();
log("security page shows two-step + app lock", t.includes("Verifica in due passaggi") && t.includes("Lucchetto app"));
await page.getByPlaceholder("PIN a 6 cifre").fill("123456");
await page.getByRole("button", { name: "Imposta PIN" }).click();
await page.waitForTimeout(400);
t = await text();
log("PIN set", t.includes("PIN impostato"));

// Set app lock to PIN
await page.getByRole("button", { name: "PIN", exact: true }).click();
await page.waitForTimeout(300);

// Reload -> lock screen appears
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
t = await text();
log("lock screen on reload", t.includes("App bloccata"));

// Wrong PIN -> error, then correct PIN -> unlocked
await pressPin("000000");
await page.waitForTimeout(400);
t = await text();
log("wrong PIN shows error", t.includes("PIN errato"));
await pressPin("123456");
await page.waitForTimeout(600);
t = await text();
log("correct PIN unlocks", !t.includes("App bloccata") && t.includes("FulgorChat"));

// Change PIN to 654321, then reload and unlock with the new one
await goSettings();
await page.getByRole("button", { name: "Sicurezza" }).first().click();
await page.waitForTimeout(400);
const pinInputs = page.getByPlaceholder("PIN a 6 cifre");
await pinInputs.nth(0).fill("123456");
await page.getByPlaceholder("Cambia PIN").fill("654321");
await page.getByRole("button", { name: "Cambia PIN" }).click();
await page.waitForTimeout(400);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
t = await text();
log("lock screen after PIN change", t.includes("App bloccata"));
await pressPin("654321");
await page.waitForTimeout(600);
t = await text();
log("new PIN unlocks", !t.includes("App bloccata"));

// Turn the lock off for a clean state
await goSettings();
await page.getByRole("button", { name: "Sicurezza" }).first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Disattivato" }).click();
await page.waitForTimeout(300);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
t = await text();
log("lock off: no lock screen after reload", !t.includes("App bloccata"));

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

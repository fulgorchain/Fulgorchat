// Group P tests: mute with duration (8h / 1 week / forever), unmute, persistence, expiry.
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
const flags = async () => page.evaluate(() => JSON.parse(localStorage.getItem("fc-flags") || "{}"));
const muteIconInList = () =>
  page.evaluate(() => {
    const row = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Sofia M.") && b.querySelector("svg.lucide-bell-off"));
    return Boolean(row);
  });
const openInfo = async () => {
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file):
  // se la schermata Info è già aperta non fa nulla, altrimenti ci torna dalla lista.
  if ((await text()).includes("Info contatto")) return;
  const header = page.getByRole("button", { name: /Sofia M\./ }).first();
  try {
    await header.click({ timeout: 5000 });
  } catch {
    await page.getByRole("button", { name: "Chat", exact: true }).first().click().catch(() => {});
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /Sofia M\./ }).first().click();
  }
  await page.waitForTimeout(500);
  // Se siamo finiti nel thread (header con il nome), apriamo Info; se siamo già in Info, basta.
  if (!(await text()).includes("Info contatto")) {
    await page.getByRole("button", { name: /Sofia M\./ }).first().click();
    await page.waitForTimeout(500);
  }
};
const openMuteSheet = async () => {
  if (await page.getByRole("button", { name: "8 ore", exact: true }).count()) return; // foglio già aperto
  const row = page.getByRole("button", { name: /Silenzia notifiche/ }).first();
  try {
    await row.click({ timeout: 5000 });
  } catch {
    await openInfo();
    await page.getByRole("button", { name: /Silenzia notifiche/ }).first().click();
  }
  await page.waitForTimeout(400);
};
const backToChats = async () => {
  // Torna alla lista chat; tollera un reload HMR che ci ha già riportato alla lista.
  for (let i = 0; i < 2; i++) {
    const back = page.getByRole("button", { name: "Indietro" }).first();
    try {
      await back.click({ timeout: 3000 });
    } catch {
      break;
    }
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(300);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// 1. Info screen: the mute row opens a sheet with the three durations
await openInfo();
let t = await text();
log("info screen opens", t.includes("Info contatto") && t.includes("Silenzia notifiche"));
await openMuteSheet();
t = await text();
log(
  "mute sheet offers 8h / 1 week / Always",
  t.includes("8 ore") && t.includes("1 settimana") && t.includes("Sempre"),
  t.slice(0, 300),
);
log("sheet has no Unmute when not muted", !t.includes("Riattiva notifiche"));

// 2. Mute 8 hours: icon in chat list + flag with a future mutedUntil
await page.getByRole("button", { name: "8 ore", exact: true }).click();
await page.waitForTimeout(500);
let f = await flags();
const now = Date.now();
log(
  "8h mute persists mutedUntil ~8h ahead",
  typeof f.sofia?.mutedUntil === "number" && f.sofia.mutedUntil > now && f.sofia.mutedUntil <= now + 8 * 3600 * 1000 + 60000,
  JSON.stringify(f.sofia),
);
await backToChats();
log("mute icon shown in chat list", await muteIconInList());

// 3. Persistence after reload
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(1500);
log("mute icon still shown after reload", await muteIconInList(), (await text()).slice(0, 200));

// 4. Mute 1 week
await openInfo();
await openMuteSheet();
await page.getByRole("button", { name: "1 settimana", exact: true }).click();
await page.waitForTimeout(500);
f = await flags();
log(
  "1 week mute persists mutedUntil ~7d ahead",
  typeof f.sofia?.mutedUntil === "number" && f.sofia.mutedUntil > Date.now() + 6 * 24 * 3600 * 1000,
  JSON.stringify(f.sofia),
);

// 5. Mute forever (still on the Info screen from step 4)
await openMuteSheet();
t = await text();
log("sheet offers Unmute when muted", t.includes("Riattiva notifiche"));
await page.getByRole("button", { name: "Sempre", exact: true }).click();
await page.waitForTimeout(500);
f = await flags();
log("forever mute persists mutedUntil null", f.sofia?.mutedUntil === null && f.sofia?.mute === true, JSON.stringify(f.sofia));
await backToChats();
log("mute icon still shown for forever mute", await muteIconInList());

// 6. Unmute from the sheet (still on the Info screen from step 5)
await openMuteSheet();
await page.getByRole("button", { name: "Riattiva notifiche", exact: true }).click();
await page.waitForTimeout(500);
f = await flags();
log("unmute clears the flag", !f.sofia?.mute && f.sofia?.mutedUntil === undefined, JSON.stringify(f.sofia));
await backToChats();
log("mute icon gone after unmute", !(await muteIconInList()));

// 7. Expiry: mute 8h, fast-forward 9h -> the purge interval unmutes automatically
await openInfo();
await openMuteSheet();
await page.getByRole("button", { name: "8 ore", exact: true }).click();
await page.waitForTimeout(500);
await backToChats();
log("mute icon shown before expiry", await muteIconInList());
await page.clock.fastForward(9 * 3600 * 1000 + 31000);
await page.waitForTimeout(800);
f = await flags();
log("8h mute auto-expires after 9h", !f.sofia?.mute && f.sofia?.mutedUntil === undefined, JSON.stringify(f.sofia));
log("mute icon gone after expiry", !(await muteIconInList()));

await page.clock.resume().catch(() => {});
await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);

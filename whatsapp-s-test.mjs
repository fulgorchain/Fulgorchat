// Group S tests: bubble transparency slider in Settings.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => { results.push([ok ? "PASS" : "FAIL", name, detail]); console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`); };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const goSettings = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Impostazioni" }).first().click();
  await page.waitForTimeout(500);
};
const goSofia = async () => {
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /Sofia M\./ }).first().click();
  await page.waitForTimeout(600);
};
// Alpha (0-1) of a computed color string like rgb()/rgba().
const alphaOf = (color) => {
  const s = String(color);
  // Chrome moderno: color(srgb r g b / a) oppure color(srgb r g b)
  const cm = s.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/);
  if (cm) return cm[4] !== undefined ? parseFloat(cm[4]) : 1;
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(",").map((x) => parseFloat(x.trim()));
  return parts.length >= 4 ? parts[3] : 1;
};
const bubbleBg = async (cls) => page.evaluate((c) => {
  const el = document.querySelector(`.${c}`);
  if (!el) return null;
  return getComputedStyle(el).backgroundColor;
}, cls);
const bubbleTextColor = async (cls) => page.evaluate((c) => {
  const el = document.querySelector(`.${c}`);
  if (!el) return null;
  return getComputedStyle(el).color;
}, cls);
const setSlider = async (value) => {
  await page.evaluate((v) => {
    const el = document.querySelector('input[type="range"][aria-label="Trasparenza fumetti"]');
    if (!el) return;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(el, String(v));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
  await page.waitForTimeout(400);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Send a message so there is a fresh mine bubble
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
await page.getByPlaceholder("Messaggio").fill("prova trasparenza");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);

// Default: bubbles fully opaque
let bg = await bubbleBg("bubble-mine");
log("default mine bubble opaque", alphaOf(bg) === 1, bg);
bg = await bubbleBg("bubble-theirs");
log("default theirs bubble opaque", alphaOf(bg) === 1, bg);

// Settings: slider exists, default 100%
await goSettings();
let t = await text();
log("slider label in Settings", t.includes("Trasparenza fumetti") && t.includes("100%"));
const slider = page.locator('input[type="range"][aria-label="Trasparenza fumetti"]');
log("slider present with value 100", (await slider.count()) === 1 && (await slider.inputValue()) === "100");

// Set to 50%: preview bubbles in Settings go semi-transparent live
await setSlider(50);
t = await text();
log("percent label updates to 50%", t.includes("50%"));
log("slider value is 50", (await slider.inputValue()) === "50");
bg = await bubbleBg("bubble-mine");
log("preview mine bubble alpha ~0.5", bg !== null && Math.abs((alphaOf(bg) ?? 0) - 0.5) < 0.06, bg);
bg = await bubbleBg("bubble-theirs");
log("preview theirs bubble alpha ~0.5", bg !== null && Math.abs((alphaOf(bg) ?? 0) - 0.5) < 0.06, bg);
await page.screenshot({ path: "screenshots/lotto4-22-slider.png" });

// Warm wallpaper so transparency is visible in the chat screenshot
await page.getByRole("button", { name: /Sfondo/ }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: /Sfondo/ }).first().click();
await page.waitForTimeout(300);

// Back to the chat: real bubbles semi-transparent, text still opaque
await goSofia();
bg = await bubbleBg("bubble-mine");
log("chat mine bubble alpha ~0.5", bg !== null && Math.abs((alphaOf(bg) ?? 0) - 0.5) < 0.06, bg);
let tc = await bubbleTextColor("bubble-mine");
log("mine bubble text still opaque", alphaOf(tc) === 1, tc);
bg = await bubbleBg("bubble-theirs");
log("chat theirs bubble alpha ~0.5", bg !== null && Math.abs((alphaOf(bg) ?? 0) - 0.5) < 0.06, bg);
tc = await bubbleTextColor("bubble-theirs");
log("theirs bubble text still opaque", alphaOf(tc) === 1, tc);
const payCount = await page.locator(".bubble-surface").count();
if (payCount > 0) {
  bg = await bubbleBg("bubble-surface");
  log("payment bubble alpha ~0.5", bg !== null && Math.abs((alphaOf(bg) ?? 0) - 0.5) < 0.06, bg);
} else {
  log("payment bubble alpha ~0.5 (no pay bubble in this thread)", true, "skipped");
}
await page.screenshot({ path: "screenshots/lotto4-23-bolle-trasparenti.png" });

// Persistence after reload
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
bg = await bubbleBg("bubble-mine");
log("still 50% after reload", bg !== null && Math.abs((alphaOf(bg) ?? 0) - 0.5) < 0.06, bg);

// Back to 100%: opaque again
await goSettings();
await setSlider(100);
t = await text();
log("back to 100% label", t.includes("100%"));
await goSofia();
bg = await bubbleBg("bubble-mine");
log("mine bubble opaque again at 100%", alphaOf(bg) === 1, bg);

await browser.close();
console.log("DONE", JSON.stringify(results));

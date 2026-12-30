// UX verification: A times in bubbles, B selected highlight, C toast on top, D first-entry hint, E short banner.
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

// D: first-entry hint is shown at the top of the chat
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
let t = await text();
log("D | hint shown on first entry", t.includes("Tieni premuto un messaggio per modificarlo"));
await page.screenshot({ path: "screenshots/ux-01-hint.png" });

// A: send a message -> time next to the ticks
await page.getByPlaceholder("Messaggio").fill("ciao ux orari");
await page.keyboard.press("Enter");
await page.waitForTimeout(600);
const bubble = page.locator("text=ciao ux orari").first();
const bubbleBox = await bubble.boundingBox();
const now = new Date();
const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
t = await text();
log("A | sent message shows time HH:MM", t.includes(hhmm), hhmm);

// B: long-press -> bubble highlighted + action menu
await page.mouse.move(bubbleBox.x + bubbleBox.width / 2, bubbleBox.y + bubbleBox.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
const bubbleEl = page.locator("div.max-w-\\[78\\%\\]", { hasText: "ciao ux orari" }).first();
const cls = await bubbleEl.getAttribute("class").catch(() => "");
log("B | selected bubble has highlight class", cls.includes("brightness-95"), cls.slice(-80));
log("B | action menu opens", (await page.getByRole("button", { name: "Modifica" }).count()) > 0);
await page.screenshot({ path: "screenshots/ux-02-selected.png" });

// C: edit -> toast appears at the top, not over the chat
await page.getByRole("button", { name: "Modifica" }).click();
await page.waitForTimeout(400);
await page.locator("textarea").first().fill("ciao ux orari 2");
await page.getByRole("button", { name: "Salva" }).click();
await page.waitForTimeout(400);
const toast = page.locator("div.fixed.inset-x-0.top-3");
const toastBox = await toast.boundingBox().catch(() => null);
log("C | toast is at the top of the screen", !!toastBox && toastBox.y <= 20, JSON.stringify(toastBox));
log("C | toast text is Modificato", (await toast.innerText().catch(() => "")) === "Modificato");
await page.screenshot({ path: "screenshots/ux-03-toast-top.png" });

// D: dismiss the hint with the X -> flag set, gone after reload
const hintClose = page.getByRole("button", { name: "Chiudi" }).first();
await hintClose.click().catch(() => {});
await page.waitForTimeout(400);
const flag = await page.evaluate(() => localStorage.getItem("fc-hint-longpress"));
log("D | dismissing sets the localStorage flag", flag === "1");
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("D | hint does not reappear after reload", !t.includes("Tieni premuto un messaggio"));

// E: enable disappearing messages -> short one-line banner
await page.locator("header button").nth(1).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "24 ore" }).first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(500);
t = await text();
log("E | banner is short", t.includes("Messaggi effimeri: spariscono dopo 24 ore") && !t.includes("I messaggi effimeri sono attivi"));
const banner = page.locator("p", { hasText: "Messaggi effimeri:" }).first();
const bannerBox = await banner.boundingBox().catch(() => null);
log("E | banner fits on one line", !!bannerBox && bannerBox.height <= 32, JSON.stringify(bannerBox));
await page.screenshot({ path: "screenshots/ux-04-banner.png" });

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

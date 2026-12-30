// Message info sheet test: bottom-sheet overlay, fully visible above the composer.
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

// Open Sofia thread and send a message
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
await page.getByPlaceholder("Messaggio").fill("ciao prova info");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);

// Long-press the message to open the action menu
const bubble = page.locator("text=ciao prova info").first();
const box = await bubble.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
log("action menu shows Info", (await page.getByRole("button", { name: "Info messaggio" }).count()) > 0);

// Open the info sheet
await page.getByRole("button", { name: "Info messaggio" }).click();
await page.waitForTimeout(500);
let t = await text();
log("info sheet shows Sent/Delivered/Read", t.includes("Inviato") && t.includes("Consegnato") && t.includes("Letto"));

// The sheet is a bottom overlay: fully inside the viewport, anchored at the bottom
const sheet = page.locator("div.rounded-t-3xl", { hasText: "Info messaggio" });
const sheetBox = await sheet.boundingBox();
const vp = page.viewportSize();
log("sheet is fully visible in the viewport", !!sheetBox && sheetBox.y >= 0 && sheetBox.y + sheetBox.height <= vp.height + 1, JSON.stringify(sheetBox));
log("sheet is anchored to the bottom", !!sheetBox && Math.abs(sheetBox.y + sheetBox.height - vp.height) <= 2, JSON.stringify(sheetBox));
// The backdrop covers the whole thread, including the composer
const backdrop = page.locator("div.absolute.inset-0.z-20", { hasText: "Info messaggio" });
const backBox = await backdrop.boundingBox();
log("backdrop covers the full thread", !!backBox && backBox.y <= 1 && backBox.y + backBox.height >= vp.height - 1, JSON.stringify(backBox));

await page.screenshot({ path: "screenshots/msg-info-sheet.png" });

// Close via the backdrop, then reopen and close via Annulla
await page.mouse.click(10, 10);
await page.waitForTimeout(400);
t = await text();
log("backdrop tap closes the sheet", !t.includes("Consegnato"));
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Info messaggio" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Annulla" }).first().click();
await page.waitForTimeout(300);
t = await text();
log("Annulla closes the sheet", !t.includes("Consegnato"));

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

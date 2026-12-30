// Retake full-05 (calls, toast faded) and full-11 (thread UX, scroll settled).
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Calls: simulate incoming, decline, wait for toast to fade, screenshot
await page.getByRole("button", { name: "Chiamate" }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Simula chiamata in arrivo" }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Rifiuta" }).click();
await page.waitForTimeout(4000);
await page.screenshot({ path: "screenshots/full-05-calls.png" });

// Thread UX: open Sofia, wait for scroll to settle
await page.getByRole("button", { name: "Chat" }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(2500);
await page.screenshot({ path: "screenshots/full-11-thread-ux.png" });

await browser.close();
console.log("done");

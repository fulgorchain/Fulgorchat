// Screenshots for the quoted-reply feature.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
await page.getByPlaceholder("Messaggio").fill("ciao originale");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);

// Long-press the message, tap the labeled Rispondi voice
const bubble = page.locator("text=ciao originale").first();
const box = await bubble.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
await page.locator("button", { hasText: "Rispondi" }).first().click();
await page.waitForTimeout(500);
await page.screenshot({ path: "screenshots/reply-01-composer.png" });

// Send the reply, then screenshot the bubble with the quote block
await page.getByPlaceholder("Messaggio").fill("ecco la risposta");
await page.keyboard.press("Enter");
await page.waitForTimeout(600);
await page.screenshot({ path: "screenshots/reply-02-bubble.png" });

await browser.close();
console.log("screenshots saved");

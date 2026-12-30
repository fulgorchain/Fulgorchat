// Visual preview of the new WhatsApp features (group A) — screenshots for Fabrizio.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

const shot = (name) => page.screenshot({ path: `screenshots/preview-${name}.png` });

// 1. Chats list
await shot("01-chats");

// 2. Thread: send + edit a message (shows "Modificato")
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
await page.getByPlaceholder("Messaggio").fill("ciao prova modifica");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
const bubble = page.locator("text=ciao prova modifica").first();
const box = await bubble.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Modifica" }).click();
await page.waitForTimeout(400);
await page.locator("textarea").first().fill("ciao modificato");
await page.getByRole("button", { name: "Salva" }).click();
await page.waitForTimeout(500);
await shot("02-thread-edited");

// 3. Message info sheet
const bubble2 = page.locator("text=ciao modificato").first();
const box2 = await bubble2.boundingBox();
await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Info messaggio" }).click();
await page.waitForTimeout(400);
await shot("03-msg-info");
await page.getByRole("button", { name: "Annulla" }).first().click();
await page.waitForTimeout(300);

// 4. Info screen (contact)
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
await shot("04-info-contact");

// 5. Disappearing messages on + banner in thread
await page.getByRole("button", { name: "24 ore" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Messaggio" }).click();
await page.waitForTimeout(600);
await shot("05-disappearing");

// 6. Starred view: star a message, info -> starred
const seed = page.locator("text=Ti ho appena mandato i contratti").first();
const sbox = await seed.boundingBox();
await page.mouse.move(sbox.x + sbox.width / 2, sbox.y + sbox.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Speciale" }).first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: /Messaggi importanti/ }).first().click();
await page.waitForTimeout(500);
await shot("06-starred");

await browser.close();
console.log("done");

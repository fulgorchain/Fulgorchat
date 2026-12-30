// Full visual preview of all new WhatsApp features (groups C-I + UX) — screenshots for Fabrizio.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
const shot = (name) => page.screenshot({ path: `screenshots/full-${name}.png` });
const back = async () => {
  await page.getByRole("button", { name: "Indietro" }).first().click();
  await page.waitForTimeout(400);
};

// 1. Group info (Famiglia): admins, description, invite, add participants
await page.getByRole("button", { name: /Famiglia/ }).first().click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: /Famiglia/ }).first().click();
await page.waitForTimeout(600);
await shot("01-group-info");
await page.getByRole("button", { name: "Indietro" }).first().click().catch(() => {});
await page.waitForTimeout(400);

// 2. Attach sheet (Documento, Posizione, Contatto, Sondaggio, Fotocamera)
await page.getByRole("button", { name: "Allega" }).click();
await page.waitForTimeout(500);
await shot("02-attach");

// 3. Poll created in thread
await page.getByRole("button", { name: "Sondaggio" }).click();
await page.waitForTimeout(400);
await page.getByPlaceholder("Scrivi una domanda").fill("Pizza o sushi?");
await page.getByPlaceholder("Opzione 1").fill("Pizza");
await page.getByPlaceholder("Opzione 2").fill("Sushi");
await page.getByRole("button", { name: "Crea sondaggio" }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: /Pizza.*0 voti/ }).first().click();
await page.waitForTimeout(500);
await shot("03-poll");

// 4. Calls tab: history + simulate incoming (back to chats first)
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Chiamate" }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Simula chiamata in arrivo" }).click();
await page.waitForTimeout(600);
await shot("04-incoming");
await page.getByRole("button", { name: "Rifiuta" }).click();
await page.waitForTimeout(600);
await shot("05-calls");

// 5. Settings -> Privacy (granular) — back to chats first
await page.getByRole("button", { name: "Chat" }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Impostazioni" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Privacy" }).first().click();
await page.waitForTimeout(500);
await shot("06-privacy");
await back();

// 6. Settings -> Sicurezza (two-step, app lock)
await page.getByRole("button", { name: "Sicurezza" }).first().click();
await page.waitForTimeout(500);
await shot("07-security");
await back();

// 7. Settings -> Tono notifiche
await page.getByRole("button", { name: "Tono notifiche" }).first().click();
await page.waitForTimeout(500);
await shot("08-tones");
await back();

// 8. Settings -> Gestione spazio (per chat)
await page.getByRole("button", { name: "Gestione spazio" }).first().click();
await page.waitForTimeout(500);
await shot("09-storage");
await back();

// 9. Status composer (video + privacy) — back to chats first
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Aggiungi stato" }).first().click();
await page.waitForTimeout(500);
await shot("10-status");
await page.keyboard.press("Escape");
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Chiudi" }).first().click().catch(() => {});
await page.waitForTimeout(400);

// 10. Thread UX: hint row + timestamps
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
await shot("11-thread-ux");

await browser.close();
console.log("done");

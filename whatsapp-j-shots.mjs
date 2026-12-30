// Preview screenshots for payment request + expense split.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const COIN = 100_000_000;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

const openChat = async (nameRe) => {
  await page.getByRole("button", { name: nameRe }).first().click();
  await page.waitForTimeout(600);
};

// 1. Outgoing request card
await openChat(/Sofia M\./);
await page.getByRole("button", { name: "Allega" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Richiedi" }).click();
await page.waitForTimeout(400);
await page.getByPlaceholder("0,00").fill("25");
await page.getByPlaceholder("Per cosa?").fill("pizza");
await page.getByRole("button", { name: "Invia richiesta" }).click();
await page.waitForTimeout(600);
await page.screenshot({ path: "screenshots/req-01-richiesta-inviata.png" });

// 2. Incoming request card with Paga / Rifiuta
await page.evaluate((units) => {
  const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
  const c = chats.find((x) => x.id === "sofia");
  c.messages.push({
    id: "req-shot-1",
    mine: false,
    kind: "request",
    sentAt: Date.now(),
    request: { coin: "fulgor", amountUnits: units, note: "cinema", status: "pending" },
  });
  localStorage.setItem("fc-chats", JSON.stringify(chats));
}, 25 * COIN);
await page.reload();
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await openChat(/Sofia M\./);
await page.screenshot({ path: "screenshots/req-02-richiesta-in-arrivo.png" });

// 3. Group expense split card
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Nuovo gruppo" }).click();
await page.waitForTimeout(500);
await page.getByPlaceholder("Es. Famiglia").fill("Spesa test");
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.getByRole("button", { name: /Liam Carter/ }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: /Crea gruppo/ }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Allega" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Dividi spesa" }).click();
await page.waitForTimeout(400);
await page.getByPlaceholder("0,00").fill("75");
await page.getByPlaceholder("Es. Cena").fill("Cena");
await page.getByRole("button", { name: "Crea divisione" }).click();
await page.waitForTimeout(3500); // lascia sparire il toast "Gruppo creato"
await page.screenshot({ path: "screenshots/req-03-divisione-spesa.png" });

await browser.close();
console.log("done");

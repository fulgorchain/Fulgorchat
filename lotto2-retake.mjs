// Retake lotto2-07 e lotto2-08 (inquadratura centrata, toast svanito).
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const wait = (ms) => page.waitForTimeout(ms);
const clickBtn = async (name, exact = true) => {
  await page.getByRole("button", { name, exact }).first().click();
};
const goWallet = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await wait(300);
  await clickBtn("Wallet");
  await wait(400);
};
await page.goto(BASE, { waitUntil: "networkidle" });
await wait(1000);
await goWallet();
// 07: centra la sezione Carta Fulgor sul pulsante Google Wallet
await page.getByRole("button", { name: "Aggiungi a Google Wallet", exact: true }).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
await wait(500);
await page.screenshot({ path: "screenshots/lotto2-07-carta.png" });
// 08: collega la carta di test, aspetta che il toast svanisca, centra la sezione
await page.getByRole("button", { name: "Collega una carta", exact: true }).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
await wait(400);
await page.getByRole("button", { name: "Collega una carta", exact: true }).first().click();
await wait(500);
await page.getByRole("button", { name: "Usa carta di test", exact: true }).click();
await wait(4000);
await page.getByText("Le mie carte", { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
await wait(500);
await page.screenshot({ path: "screenshots/lotto2-08-carta-collegata.png" });
console.log("retake done");
await browser.close();

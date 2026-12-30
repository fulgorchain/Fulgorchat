// Screenshot anteprima lotto 2 (8 immagini).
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
const scrollToText = async (label) => {
  await page.getByText(label, { exact: false }).first().scrollIntoViewIfNeeded();
  await wait(400);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await wait(1000);

// 01 - Backup (foglio con le 12 parole)
await goWallet();
await page.getByRole("button", { name: /Backup portafoglio/ }).first().click();
await wait(900);
await page.screenshot({ path: "screenshots/lotto2-01-backup.png" });
await page.getByRole("button", { name: "Chiudi" }).first().click();
await wait(300);

// 02 - Fluxus maturati (2 ore simulate)
await page.evaluate(() =>
  localStorage.setItem("fc-fluxus-accrual", JSON.stringify({ lastAt: Date.now() - 2 * 3600 * 1000, pendingUnits: 0 })),
);
await page.reload({ waitUntil: "networkidle" });
await wait(1000);
await goWallet();
await wait(1200);
await scrollToText("Fluxus maturati");
await page.screenshot({ path: "screenshots/lotto2-02-fluxus.png" });

// 03 - Cassa comune (gruppo Famiglia)
await page.getByRole("button", { name: "Chat" }).first().click();
await wait(300);
await page.getByRole("button", { name: /Famiglia/ }).first().click();
await wait(500);
await clickBtn("Allega");
await wait(400);
await clickBtn("Cassa comune");
await wait(400);
await page.locator('input[placeholder*="Regalo"]').fill("Regalo per Sofia");
await page.locator('input[placeholder="es. 100"]').fill("100");
await clickBtn("Crea cassa");
await wait(600);
await page.screenshot({ path: "screenshots/lotto2-03-cassa.png" });

// 04 - Canale annunci
await page.getByRole("button", { name: "Indietro" }).first().click();
await wait(300);
await page.getByRole("button", { name: /Fulgor — Annunci/ }).first().click();
await wait(600);
await page.screenshot({ path: "screenshots/lotto2-04-canale.png" });

// 05 - Sticker Fulgor (selettore)
await page.getByRole("button", { name: "Indietro" }).first().click();
await wait(300);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await wait(500);
await page.getByRole("button", { name: "emoji" }).click();
await wait(400);
await clickBtn("Sticker");
await wait(500);
await page.screenshot({ path: "screenshots/lotto2-05-sticker.png" });

// 06 - Stablecoin (foglio con le 7 stablecoin)
await goWallet();
await page.getByRole("button", { name: /Stablecoin/ }).first().click();
await wait(500);
await page.screenshot({ path: "screenshots/lotto2-06-stablecoin.png" });
await page.keyboard.press("Escape");
await wait(200);
await page.getByRole("button", { name: "Chiudi" }).first().click().catch(() => {});
await wait(300);

// 07 - Carta Fulgor
await scrollToText("Carta Fulgor");
await page.screenshot({ path: "screenshots/lotto2-07-carta.png" });

// 08 - Carta collegata (collega la carta di test e mostra la sezione)
await scrollToText("Le mie carte");
await page.getByRole("button", { name: "Collega una carta", exact: true }).first().click();
await wait(500);
await page.getByRole("button", { name: "Usa carta di test", exact: true }).click();
await wait(500);
await scrollToText("Le mie carte");
await page.screenshot({ path: "screenshots/lotto2-08-carta-collegata.png" });

console.log("screenshots done");
await browser.close();

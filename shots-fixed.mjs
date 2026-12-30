// Visual pass: screenshots of wallet / send / thread / receive (mobile).
import { chromium } from "playwright";

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
await page.addInitScript(() => {
  window.__bioFakeCred = { id: "stub-cred", rawId: new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2]).buffer, type: "public-key" };
  Object.defineProperty(navigator.credentials, "create", { value: async () => window.__bioFakeCred, configurable: true });
  Object.defineProperty(navigator.credentials, "get", { value: async () => window.__bioFakeCred, configurable: true });
});
await page.goto("http://localhost:8080/", { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await page.screenshot({ path: "screenshots/fixed-01-chats.png" });

// Wallet
await page.getByRole("button", { name: "Wallet", exact: true }).click();
await page.waitForTimeout(500);
await page.screenshot({ path: "screenshots/fixed-02-wallet.png" });

// Receive (key-derived address + QR) — back goes to Chats, so re-enter Wallet after.
await page.getByRole("button", { name: "Ricevi" }).first().click();
await page.waitForTimeout(700);
await page.screenshot({ path: "screenshots/fixed-03-receive.png" });
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Wallet", exact: true }).click();
await page.waitForTimeout(400);

// Send screen with amount + note
await page.getByRole("button", { name: "Invia" }).first().click();
await page.waitForTimeout(400);
for (const k of ["1", "2", ".", "5"]) await page.getByRole("button", { name: k, exact: true }).click();
await page.locator("label", { hasText: "Nota" }).locator("input").fill("per la pizza");
await page.screenshot({ path: "screenshots/fixed-04-send.png" });

// Recipient picker
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(400);
await page.screenshot({ path: "screenshots/fixed-05-picker.png" });
await page.locator(".fixed.inset-0").getByRole("button", { name: "Indietro" }).click();
await page.waitForTimeout(300);

// Submit with biometric stub -> Sofia thread with the payment card
await page.getByRole("button", { name: "Invia" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Face ID", exact: true }).click();
await page.waitForTimeout(1200);
await page.screenshot({ path: "screenshots/fixed-06-thread-payment.png" });

await browser.close();
console.log("screenshots done");

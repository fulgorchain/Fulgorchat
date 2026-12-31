// store-screenshots.mjs — real store screenshots of FulgorChat at the sizes
// Apple and Google require. The app is a phone-width layout, so the shots use
// the phone CSS viewport with deviceScaleFactor 3 to reach the exact pixel
// sizes (otherwise the app renders as a narrow centred column).
//   iOS 6.9": 430x932 @3x = 1290x2796
//   iOS 6.5": 414x896 @3x = 1242x2688
//   iOS 5.5": 414x736 @3x = 1242x2208
//   Play phone: 360x640 @3x = 1080x1920
// Screens: chat list, Sofia thread, wallet.
// Output: store-assets/screenshots/<size>-<screen>.png
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = "http://127.0.0.1:8080/";
const OUT = "store-assets/screenshots";
mkdirSync(OUT, { recursive: true });

const sizes = [
  { name: "1290x2796", width: 430, height: 932 },
  { name: "1242x2688", width: 414, height: 896 },
  { name: "1242x2208", width: 414, height: 736 },
  { name: "1080x1920", width: 360, height: 640 },
];

const browser = await chromium.launch();
for (const s of sizes) {
  const page = await browser.newPage({
    viewport: { width: s.width, height: s.height },
    deviceScaleFactor: 3,
  });
  await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${OUT}/${s.name}-chat-list.png` });
  console.log("shot", s.name, "chat-list");

  const sofia = page.getByText("Sofia M.", { exact: true }).first();
  if (await sofia.count()) {
    await sofia.click();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${OUT}/${s.name}-thread.png` });
    console.log("shot", s.name, "thread");
  }

  await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(2500);
  const walletTab = page.getByRole("button", { name: /Portafoglio|Wallet/i }).first();
  if (await walletTab.count()) {
    await walletTab.click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${s.name}-wallet.png` });
    console.log("shot", s.name, "wallet");
  } else {
    console.log("NO wallet tab at", s.name);
  }
  await page.close();
}
await browser.close();
console.log("done");

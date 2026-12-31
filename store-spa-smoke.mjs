// store-spa-smoke.mjs — prove the Capacitor static bundle (dist-capacitor/)
// boots and renders FulgorChat without a server.
// Serves dist-capacitor on 127.0.0.1:8901, loads it in mobile Chromium and checks
// the chat list renders, the wallet tab opens, and no console/page errors occur.
// Usage: node store-spa-smoke.mjs   (run from the workspace root)
import { chromium } from "playwright";
import { spawn } from "node:child_process";

const PORT = 8901;
const BASE = `http://127.0.0.1:${PORT}/`;
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + detail : ""}`);
};

const server = spawn("python3", ["-m", "http.server", String(PORT), "-d", "dist-capacitor"], {
  cwd: process.cwd(),
  stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 1500));

let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + String(e && e.message ? e.message : e)));

  await page.goto(BASE, { waitUntil: "networkidle", timeout: 30000 });
  await page.waitForTimeout(4000);
  const bodyText = (await page.evaluate(() => document.body.innerText)).slice(0, 2000);
  log("bundle serves 200 and renders text", bodyText.length > 50, `${bodyText.length} chars`);
  log("chat list renders", /Cerca|Chat|Fulgor/i.test(bodyText), bodyText.slice(0, 120).replace(/\n/g, " | "));
  log("app root has visible content", await page.evaluate(() => {
    const el = document.querySelector("#root") || document.body;
    return el ? el.getBoundingClientRect().height > 400 : false;
  }));
  await page.screenshot({ path: "screenshots/store-spa-smoke.png" });

  // Wallet tab (bottom nav) opens in the static bundle.
  const walletTab = page.getByRole("button", { name: /Portafoglio|Wallet/i }).first();
  if (await walletTab.count()) {
    await walletTab.click();
    await page.waitForTimeout(1500);
    const walletText = await page.evaluate(() => document.body.innerText);
    log("wallet tab opens in bundle", /FULGOR|FLX|Saldo/i.test(walletText));
    await page.screenshot({ path: "screenshots/store-spa-wallet.png" });
  } else {
    log("wallet tab opens in bundle", false, "no wallet button found");
  }

  const fatal = errors.filter((e) => !/favicon|manifest|grok\.com|extensions\.js|ERR_INTERNET|Failed to load resource/i.test(e));
  log("no fatal console/page errors", fatal.length === 0, fatal.slice(0, 3).join(" || "));
  if (errors.length) console.log("non-fatal notes:", errors.slice(0, 5).join(" || "));
} finally {
  if (browser) await browser.close();
  server.kill();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\nstore-spa-smoke: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

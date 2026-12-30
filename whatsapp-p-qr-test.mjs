// QR pay-in-person tests: show QR to receive, scan to pay (simulated),
// confirm sheet + real bio stub + exact debit, invalid QR error.
// Model: whatsapp-a-test.mjs / wallet-test.mjs (Playwright, mobile 390x844).
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 220) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
// Same WebAuthn stub as wallet-test.mjs: headless Chromium cannot complete a
// userVerification-required ceremony, so stub create/get and assert the app
// asks for UV required. The real ceremony runs on the phone's biometrics.
await page.addInitScript(() => {
  window.__bioCalls = [];
  window.__bioFakeCred = { id: "stub-cred", rawId: new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2]).buffer, type: "public-key" };
  try {
    Object.defineProperty(navigator.credentials, "create", {
      value: async (opts) => {
        window.__bioCalls.push({ op: "create", uv: opts?.publicKey?.authenticatorSelection?.userVerification, rp: opts?.publicKey?.rp?.name });
        return window.__bioFakeCred;
      },
      configurable: true,
    });
    Object.defineProperty(navigator.credentials, "get", {
      value: async (opts) => {
        window.__bioCalls.push({ op: "get", uv: opts?.publicKey?.userVerification, allow: (opts?.publicKey?.allowCredentials || []).length });
        return window.__bioFakeCred;
      },
      configurable: true,
    });
  } catch (e) {
    window.__bioStubError = String(e);
  }
});

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => pageErrors.push(String(e)));
page.on("requestfailed", (r) => failedRequests.push(`${r.url()} :: ${r.failure()?.errorText}`));
page.on("response", (r) => {
  if (r.status() >= 400) failedRequests.push(`${r.url()} :: HTTP ${r.status()}`);
});

const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const balanceOf = async () => {
  const t = await text();
  const m = t.match(/Saldo disponibile\s*([\d.,]+)\s*FULGOR/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
};
const clickBtn = async (name, exact = true) => {
  await page.getByRole("button", { name, exact }).first().click();
};
const approx = (a, b) => a !== null && b !== null && Math.abs(a - b) < 0.00000001;
const goWallet = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await page.waitForTimeout(300);
  await clickBtn("Wallet");
  await page.waitForTimeout(500);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForTimeout(1000);
log("app renders chats", (await text()).includes("FulgorChat"));
log("webauthn stub installed", (await page.evaluate(() => window.__bioStubError)) === undefined);

await goWallet();
const bal0 = await balanceOf();
log("wallet shows balance 1250 FULGOR", approx(bal0, 1250), `balance=${bal0}`);
let t = await text();
log("wallet shows both QR entries", t.includes("Mostra QR per ricevere") && t.includes("Inquadra per pagare"));

// --- (a) Show QR to receive ---
await clickBtn("Mostra QR per ricevere");
await page.waitForTimeout(900);
t = await text();
const addrMatch = t.match(/tful1[0-9a-f]{44}/);
log("show QR: key-derived tful1 address visible", !!addrMatch, addrMatch ? addrMatch[0] : "");
log("show QR: canvas QR drawn", (await page.locator("canvas").count()) > 0);
log("show QR: optional amount field shown", t.includes("Importo (facoltativo)"));
// Set an amount: the QR payload then becomes a fulgor://pay URI.
await page.locator("#qr-show-amount").fill("25");
await page.waitForTimeout(600);
const qrPayload = await page.evaluate(() => {
  const c = document.querySelector("canvas");
  return c ? c.toDataURL().length : 0;
});
log("show QR: QR redraws with amount set", qrPayload > 1000, `dataUrlLen=${qrPayload}`);
await page.screenshot({ path: "screenshots/lotto4-07-qr.png" });
await clickBtn("Indietro");
await page.waitForTimeout(400);
t = await text();
log("show QR: sheet closes back to wallet", t.includes("Saldo disponibile"));

// --- (b) Scan to pay: screen opens, honest no-camera note ---
await clickBtn("Inquadra per pagare");
await page.waitForTimeout(900);
t = await text();
log("scan screen opens with hint + demo note", t.includes("Inquadra il QR") && t.includes("scansione è simulata"), t.slice(0, 300));
log("scan screen shows no-camera state in headless", t.includes("Fotocamera non disponibile"));
log("scan screen offers simulate + paste", t.includes("Simula scansione") && t.includes("incolla il contenuto di un QR"));

// --- (c) Invalid QR via paste shows an honest error ---
await page.locator("#qr-paste").fill("https://example.com/not-a-fulgor-qr");
await clickBtn("Verifica codice");
await page.waitForTimeout(400);
t = await text();
log("invalid QR (paste): honest error shown", t.includes("QR non valido"));
log("invalid QR: still on scan screen", t.includes("Simula scansione"));

// --- (d) Simulated scan -> confirm sheet -> bio -> exact debit ---
await clickBtn("Simula scansione");
await page.waitForTimeout(600);
t = await text();
log("simulated scan: confirm sheet shows demo address + 10 FULGOR", t.includes("Conferma pagamento") && /10\s*FULGOR/.test(t) && t.includes("tful1deadbeef"), t.slice(0, 300));
await clickBtn("Conferma e paga");
await page.waitForTimeout(500);
const bioShown = (await page.getByText("Conferma biometrica").count()) > 0;
log("confirm: biometric sheet opens", bioShown);
if (bioShown) {
  await clickBtn("Face ID");
  await page.waitForTimeout(1200);
}
t = await text();
log("confirm: toast Invio confermato", t.includes("Invio confermato"));
const bioCalls = await page.evaluate(() => window.__bioCalls);
log(
  "biometric: QR pay goes through real bioVerify (UV required)",
  bioCalls.some((c) => (c.op === "create" || c.op === "get") && c.uv === "required"),
  JSON.stringify(bioCalls),
);
await goWallet();
const bal1 = await balanceOf();
log("balance after QR pay of 10 is exactly 1240", approx(bal1, 1240), `balance=${bal1}`);

// --- (e) Plain-address QR (no amount): confirm sheet asks for the amount ---
await clickBtn("Inquadra per pagare");
await page.waitForTimeout(700);
const myAddr = addrMatch ? addrMatch[0] : "tful1deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdead";
await page.locator("#qr-paste").fill(myAddr);
await clickBtn("Verifica codice");
await page.waitForTimeout(500);
t = await text();
log("plain-address QR: confirm sheet asks for amount", t.includes("Conferma pagamento") && t.includes("Importo (facoltativo)"));
await page.locator("#qr-confirm-amount").fill("5");
await clickBtn("Conferma e paga");
await page.waitForTimeout(500);
if ((await page.getByText("Conferma biometrica").count()) > 0) {
  await clickBtn("Face ID");
  await page.waitForTimeout(1200);
}
await goWallet();
const bal2 = await balanceOf();
log("plain-address QR pay of 5 debits exactly", approx(bal2, 1235), `balance=${bal2}`);

// --- (f) Over-limit QR pay is blocked before biometrics ---
await clickBtn("Inquadra per pagare");
await page.waitForTimeout(700);
await page.locator("#qr-paste").fill(`fulgor://pay?addr=${myAddr}&amount=600&coin=FULGOR`);
await clickBtn("Verifica codice");
await page.waitForTimeout(500);
t = await text();
log("over-limit QR (600): confirm sheet shows limit warning", t.includes("Massimo 500 per invio"));
log("over-limit QR: pay button disabled", (await page.getByRole("button", { name: "Conferma e paga" }).isDisabled().catch(() => false)));
await clickBtn("Annulla");
await page.waitForTimeout(300);

console.log("\n--- console errors ---");
console.log(JSON.stringify(consoleErrors, null, 2));
console.log("--- page errors ---");
console.log(JSON.stringify(pageErrors, null, 2));
console.log("--- failed requests ---");
console.log(JSON.stringify(failedRequests, null, 2));
console.log(`\nTOTAL: ${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();

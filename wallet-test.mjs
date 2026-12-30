// Interactive wallet test for FulgorChat AFTER fixes (temp file, delete after use).
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + detail : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
// The real platform ceremony (userVerification: "required") cannot complete
// in headless Linux Chromium: virtual authenticators there only finish
// ceremonies when user verification is NOT required, and the flag that would
// enable it breaks the virtual authenticator entirely. So the test stubs the
// WebAuthn API and asserts the app's wiring + the exact parameters it asks
// for (UV required). The real ceremony runs on the phone's biometrics.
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
// Balance as a number (headless shell uses en-US grouping: "1,239.995").
const balanceOf = async () => {
  const t = await text();
  const m = t.match(/Saldo disponibile\s*([\d.,]+)\s*FULGOR/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
};
const clickBtn = async (name, exact = true) => {
  await page.getByRole("button", { name, exact }).first().click();
};
const keypad = async (seq) => {
  for (const k of seq) {
    if (k === "B") await page.locator("button:has(svg.lucide-delete)").first().click();
    else await page.getByRole("button", { name: k, exact: true }).click();
  }
};
const backToChats = async () => {
  // From a thread: back arrow, then the Wallet tab appears.
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await page.waitForTimeout(300);
};
const goWallet = async () => {
  await backToChats();
  await clickBtn("Wallet");
  await page.waitForTimeout(400);
};
const openSend = async () => {
  await page.getByRole("button", { name: "Invia" }).first().click();
  await page.waitForTimeout(400);
};
const submitAndConfirm = async (method = "Face ID") => {
  await clickBtn("Invia"); // submit on send screen
  await page.waitForTimeout(600);
  const bio = await page.getByText("Conferma biometrica").count();
  if (bio) {
    await clickBtn(method);
    await page.waitForTimeout(1200); // WebAuthn ceremony
  }
  return bio > 0;
};
const approx = (a, b) => a !== null && b !== null && Math.abs(a - b) < 0.00000001;

await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForTimeout(1000);
log("app renders chats", (await text()).includes("FulgorChat"));
log("webauthn stub installed", (await page.evaluate(() => window.__bioStubError)) === undefined);

// --- Wallet screen ---
await goWallet();
const bal0 = await balanceOf();
log("wallet shows balance 1250 FULGOR", approx(bal0, 1250), `balance=${bal0}`);

// --- Valid send 10 FULGOR ---
await openSend();
log("send screen shows recipient Sofia", (await text()).includes("Sofia"));
await keypad(["1", "0"]);
await submitAndConfirm("Face ID");
let t = await text();
log("valid send: toast Invio confermato", t.includes("Invio confermato"));
log("valid send: payment shows amount + USD", /10 FULGOR · \$0\.50/.test(t), t.slice(0, 300));
const bioCalls1 = await page.evaluate(() => window.__bioCalls);
log(
  "biometric: first send registers a credential with userVerification required",
  bioCalls1.some((c) => c.op === "create" && c.uv === "required" && c.rp === "FulgorChat"),
  JSON.stringify(bioCalls1),
);
await goWallet();
const bal1 = await balanceOf();
log("balance after sending 10 is exactly 1240", approx(bal1, 1240), `balance=${bal1}`);

// --- Sub-cent send 0.005 (was rounding bug) ---
await openSend();
await keypad(["0", ".", "0", "0", "5"]);
await submitAndConfirm("Face ID");
t = await text();
log("sub-cent send: payment message posted", t.includes("0.005 FULGOR"));
const bioCalls2 = await page.evaluate(() => window.__bioCalls);
log(
  "biometric: later sends assert with the stored credential, UV required",
  bioCalls2.some((c) => c.op === "get" && c.uv === "required" && c.allow === 1),
  JSON.stringify(bioCalls2),
);
await goWallet();
const bal2 = await balanceOf();
log("sub-cent send: deducted exactly 0.005", approx(bal2, 1239.995), `balance=${bal2}`);

// --- 8-decimal send 0.00000001 ---
await openSend();
await keypad(["0", ".", "0", "0", "0", "0", "0", "0", "0", "1"]);
t = await text();
log("8-decimal amount can be typed", t.includes("0.00000001"));
await submitAndConfirm("Impronta");
await goWallet();
const bal3 = await balanceOf();
log("8-decimal send: deducted exactly 0.00000001", approx(bal3, 1239.99499999), `balance=${bal3}`);

// --- Over spendMax: 600 FULGOR ---
await openSend();
await keypad(["6", "0", "0"]);
await clickBtn("Invia");
await page.waitForTimeout(400);
t = await text();
log("600 FULGOR blocked by spendMax toast", t.includes("Massimo 500 per invio"));
log("600 FULGOR: no biometric sheet opened", (await page.getByText("Conferma biometrica").count()) === 0);
await keypad(["B", "B", "B"]);

// --- Insufficient: 99999 ---
await keypad(["9", "9", "9", "9", "9"]);
await clickBtn("Invia");
await page.waitForTimeout(400);
t = await text();
log("99999 blocked as insufficient", t.includes("Saldo insufficiente"));
await keypad(["B", "B", "B", "B", "B"]);

// --- MAX button ---
await clickBtn("Max");
await page.waitForTimeout(300);
t = await text();
log("MAX sets amount to 500 (spendMax cap)", /500\s*FULGOR/.test(t));

// --- Note now travels with the payment ---
await keypad(["B", "B", "B"]); // clear 500
await page.locator("label", { hasText: "Nota" }).locator("input").fill("per la pizza");
await keypad(["5"]);
await submitAndConfirm("Face ID");
t = await text();
log("send with note: note visible in payment message", t.includes("per la pizza"));

// --- Recipient picker: change to Liam ---
await goWallet();
await openSend();
await page.getByRole("button", { name: /Sofia/ }).first().click();
await page.waitForTimeout(400);
t = await text();
log("recipient picker opens", t.includes("Scegli destinatario"));
await page.getByRole("button", { name: /Liam/ }).first().click();
await page.waitForTimeout(400);
t = await text();
log("recipient changed to Liam", t.includes("Liam"));
await keypad(["2"]);
await submitAndConfirm("Face ID");
t = await text();
log("send to Liam lands in Liam thread", t.includes("2 FULGOR"));

// --- Fluxus row opens Send with Fluxus ---
await goWallet();
await page.getByRole("button", { name: /Fluxus/ }).first().click();
await page.waitForTimeout(400);
t = await text();
log("Fluxus row opens Send with Fluxus selected", t.includes("Fluxus") && /840\s*FLX/.test(t));
await keypad(["1", "0"]);
await submitAndConfirm("Face ID");
await goWallet();
t = await text();
log("fluxus send: FLX balance 830", /830\s*FLX/.test(t));

// --- Receive: key-derived tful1 address ---
await clickBtn("Ricevi");
await page.waitForTimeout(600);
t = await text();
const addrMatch = t.match(/tful1[0-9a-f]{44}/);
log("receive shows key-derived tful1 address", !!addrMatch, addrMatch ? addrMatch[0] : "");
log("receive shows QR code", (await page.locator("canvas, svg").count()) > 0);
log("receive shows testnet note", t.includes("testnet"));

// --- Persistence across reload ---
await goWallet();
const balBefore = await balanceOf();
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await goWallet();
const balAfter = await balanceOf();
log("after reload balance is KEPT (not reset)", approx(balAfter, balBefore), `before=${balBefore} after=${balAfter}`);
// Chats persist too: Sofia thread still has the 10 FULGOR payment.
await backToChats();
await clickBtn("Chat");
await page.waitForTimeout(300);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("after reload Sofia thread keeps payment history", t.includes("10 FULGOR"));

console.log("\n--- console errors ---");
console.log(JSON.stringify(consoleErrors, null, 2));
console.log("--- page errors ---");
console.log(JSON.stringify(pageErrors, null, 2));
console.log("--- failed requests ---");
console.log(JSON.stringify(failedRequests, null, 2));
console.log(`\nTOTAL: ${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();

// Lotto 2 test: Carta Fulgor (fiat demo, conversioni, Google Wallet simulato).
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + detail : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(() => {
  window.__bioFakeCred = { id: "stub-cred", rawId: new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2]).buffer, type: "public-key" };
  try {
    Object.defineProperty(navigator.credentials, "create", { value: async () => window.__bioFakeCred, configurable: true });
    Object.defineProperty(navigator.credentials, "get", { value: async () => window.__bioFakeCred, configurable: true });
  } catch (e) {
    window.__bioStubError = String(e);
  }
});

const consoleErrors = [];
const pageErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => pageErrors.push(String(e)));

const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const clickBtn = async (name, exact = true) => {
  await page.getByRole("button", { name, exact }).first().click();
};
const wait = (ms) => page.waitForTimeout(ms);
const goWallet = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await wait(300);
  await clickBtn("Wallet");
  await wait(400);
};
const eurBalance = async () => {
  const t = await text();
  const m = t.match(/EUR\s*€([\d.,]+)/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
};
const sheet = () => page.locator("div.fixed.inset-0").last();

await page.goto(BASE, { waitUntil: "networkidle" });
await wait(1000);
await goWallet();
let t = await text();
log(
  "card: section shows DEMO card 4242 + EUR 50 + USD 50",
  t.includes("Carta Fulgor") && t.includes("4242 •••• •••• 4242") && t.includes("DEMO"),
);
log("card: seed fiat balances EUR 50 / USD 50", (await eurBalance()) === 50 && /USD\s*\$50[.,]00/.test(t));

// --- Convert 100 FULGOR -> EUR: $5 -> 4,63 EUR ---
await page.getByRole("button", { name: "Converti", exact: true }).first().click();
await wait(500);
t = await text();
log("card convert: sheet shows demo rate", t.includes("Tasso demo") && t.includes("1 EUR = 1,08 USD"));
await sheet().locator('input[placeholder="0,00"]').fill("100");
await wait(400);
t = await text();
log("card convert: preview shows ~4,63 EUR for 100 FULGOR", /4[.,]63/.test(t));
await sheet().getByRole("button", { name: "Converti", exact: true }).click();
await wait(500);
t = await text();
log("card convert: toast Conversione completata", t.includes("Conversione completata"));
log("card convert: FULGOR 1250 -> 1150", /1,?150\s*FULGOR/.test(t));
log("card convert: EUR balance 54,63", (await eurBalance()) === 54.63, `eur=${await eurBalance()}`);
log("card convert: history entry 100 FULGOR -> EUR", /100 FULGOR → €4[.,]63/.test(t));

// --- Convert above 100 EUR needs biometrics: 200 USDS -> ~185,19 EUR ---
await page.getByRole("button", { name: "Converti", exact: true }).first().click();
await wait(500);
await page.locator("div.grid.grid-cols-4").first().getByRole("button", { name: "USDS", exact: true }).click();
await wait(300);
await sheet().locator('input[placeholder="0,00"]').fill("200");
await wait(400);
t = await text();
log("card convert: preview shows ~185,19 EUR for 200 USDS", /185[.,]19/.test(t));
await sheet().getByRole("button", { name: "Converti", exact: true }).click();
await wait(700);
const bioShown = (await page.getByText("Conferma biometrica").count()) > 0;
log("card convert: over 100 EUR opens biometric sheet", bioShown);
if (bioShown) {
  await clickBtn("Face ID");
  await wait(1200);
}
t = await text();
log("card convert: big conversion executed after bio", t.includes("Conversione completata") && /50\s*USDS/.test(t));
log("card convert: EUR balance 239,82 after big conversion", (await eurBalance()) === 239.82, `eur=${await eurBalance()}`);

// --- Insufficient conversion is blocked (button disabled) ---
await page.getByRole("button", { name: "Converti", exact: true }).first().click();
await wait(500);
await sheet().locator('input[placeholder="0,00"]').fill("99999");
await wait(400);
const convertDisabled = await sheet().getByRole("button", { name: "Converti", exact: true }).isDisabled();
log("card convert: insufficient amount disables the button", convertDisabled);
await sheet().getByRole("button", { name: "Chiudi" }).first().click();
await wait(400);

// --- Simulated Google Wallet add ---
await page.getByRole("button", { name: "Aggiungi a Google Wallet", exact: true }).first().click();
await wait(500);
t = await text();
log("card wallet: sheet mimics the add flow", t.includes("Google Wallet") && t.includes("Simulazione"));
await sheet().getByRole("button", { name: "Aggiungi a Google Wallet", exact: true }).click();
await wait(500);
t = await text();
log("card wallet: added state shown", t.includes("Aggiunta a Google Wallet (demo)"));
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await goWallet();
t = await text();
log("card wallet: added state persists after reload", t.includes("Aggiunta a Google Wallet (demo)"));

// --- Simulate card payment 12,50 EUR ---
await page.getByRole("button", { name: "Paga con la carta", exact: true }).first().click();
await wait(500);
await sheet().locator('input[placeholder="0,00"]').fill("12.50");
await wait(300);
await sheet().getByRole("button", { name: "Paga con la carta", exact: true }).click();
await wait(500);
t = await text();
log("card spend: EUR 239,82 -> 227,32", (await eurBalance()) === 227.32, `eur=${await eurBalance()}`);
log("card spend: history entry recorded", /Paga con la carta €12[.,]50/.test(t));
log("card: issuer note shown", t.includes("passerebbe da un emittente con licenza"));

// --- History persists after reload ---
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await goWallet();
t = await text();
log(
  "card: history persists after reload (convert + spend)",
  /100 FULGOR → €4[.,]63/.test(t) && /Paga con la carta €12[.,]50/.test(t),
);

console.log("\n--- console errors ---");
console.log(JSON.stringify(consoleErrors, null, 2));
console.log("--- page errors ---");
console.log(JSON.stringify(pageErrors, null, 2));
console.log(`\nTOTAL: ${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();

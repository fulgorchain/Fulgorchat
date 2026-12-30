// Lotto 2 test: carta collegata (modello Satispay/PayPal, solo carta di test).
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
const sheet = () => page.locator("div.fixed.inset-0").last();
const linkedBalance = async () => {
  const t = await text();
  const m = t.match(/Banca Demo[\s\S]{0,200}?€([\d.,]+)/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
};

await page.goto(BASE, { waitUntil: "networkidle" });
await wait(1000);
await goWallet();
let t = await text();
log("linked: section shows empty state + link button", t.includes("Le mie carte") && t.includes("Nessuna carta collegata"));

// Transfer without a card explains it is needed first
await page.getByRole("button", { name: "Trasferisci sulla carta", exact: true }).first().click();
await wait(500);
t = await text();
log("linked: transfer without card explains to link one first", t.includes("devi prima collegarne una"));

// Link the test card
await sheet().getByRole("button", { name: "Collega una carta", exact: true }).click();
await wait(500);
t = await text();
log(
  "linked: link sheet offers only the prefilled test card",
  t.includes("BANCA DEMO") && t.includes("4242 •••• •••• 4242") && t.includes("Non ti verrà mai chiesto"),
);
await sheet().getByRole("button", { name: "Usa carta di test", exact: true }).click();
await wait(500);
t = await text();
log("linked: test card linked with 500 EUR account balance", t.includes("Banca Demo") && (await linkedBalance()) === 500, `balance=${await linkedBalance()}`);
log("linked: toast confirms link", t.includes("Carta di test collegata"));

// Pay 10 FULGOR with the linked card (10 FULGOR = $0,50 = 0,46 EUR)
await clickBtn("Invia");
await wait(400);
await page.getByRole("button", { name: /Carta collegata •• 4242/ }).first().click();
await wait(400);
for (const k of ["1", "0"]) await page.getByRole("button", { name: k, exact: true }).click();
await clickBtn("Invia");
await wait(600);
if ((await page.getByText("Conferma biometrica").count()) > 0) {
  await clickBtn("Face ID");
  await wait(1200);
}
await wait(400);
t = await text();
log("linked pay: payment message posted in thread", t.includes("10 FULGOR"));
await goWallet();
t = await text();
log("linked pay: account debited exactly 0,46 EUR (500 -> 499,54)", (await linkedBalance()) === 499.54, `balance=${await linkedBalance()}`);
log("linked pay: FULGOR balance untouched (1250)", /1,?250\s*FULGOR/.test(t));
log("linked pay: history entry recorded", /Pagamento 10 FULGOR · −€0[.,]46/.test(t));

// Pay with insufficient linked funds is refused
await clickBtn("Invia");
await wait(400);
await page.getByRole("button", { name: /Carta collegata •• 4242/ }).first().click();
await wait(400);
for (const k of ["2", "0", "0", "0", "0"]) await page.getByRole("button", { name: k, exact: true }).click();
await clickBtn("Invia");
await wait(500);
t = await text();
log("linked pay: 20000 FULGOR refused as insufficient", t.includes("Saldo insufficiente"));
await goWallet();
log("linked pay: balance unchanged after refused payment", (await linkedBalance()) === 499.54, `balance=${await linkedBalance()}`);

// Transfer 20 EUR from fiat to the linked account
await page.getByRole("button", { name: "Trasferisci sulla carta", exact: true }).first().click();
await wait(500);
await sheet().locator('input[placeholder="0,00"]').fill("20");
await wait(300);
await sheet().getByRole("button", { name: "Trasferisci sulla carta", exact: true }).click();
await wait(500);
t = await text();
log("linked topup: account 499,54 -> 519,54", (await linkedBalance()) === 519.54, `balance=${await linkedBalance()}`);
log("linked topup: history entry recorded", t.includes("Trasferimento sulla carta"));

// Remove the card
await page.getByRole("button", { name: "Rimuovi carta", exact: true }).first().click();
await wait(500);
t = await text();
log("linked: remove returns to empty state", t.includes("Nessuna carta collegata") && t.includes("Carta rimossa"));

// Persistence: link again, reload, card + history still there
await page.getByRole("button", { name: "Collega una carta", exact: true }).first().click();
await wait(500);
await sheet().getByRole("button", { name: "Usa carta di test", exact: true }).click();
await wait(500);
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await goWallet();
t = await text();
log("linked: card persists after reload (500 EUR)", t.includes("Banca Demo") && (await linkedBalance()) === 500, `balance=${await linkedBalance()}`);

console.log("\n--- console errors ---");
console.log(JSON.stringify(consoleErrors, null, 2));
console.log("--- page errors ---");
console.log(JSON.stringify(pageErrors, null, 2));
console.log(`\nTOTAL: ${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();

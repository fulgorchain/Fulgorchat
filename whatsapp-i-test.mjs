// Group I tests: change number with verification, delete account (with PIN gate).
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const goSettings = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Impostazioni" }).first().click();
  await page.waitForTimeout(500);
};
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// --- Change number ---
await goSettings();
await page.getByRole("button", { name: "Numero di telefono" }).first().click();
await page.waitForTimeout(400);
let t = await text();
log("phone page shows current number", t.includes("Numero di telefono"));
await page.getByPlaceholder("Numero di telefono").fill("+39 333 111 2222");
await page.getByRole("button", { name: "Invia codice" }).click();
await page.waitForTimeout(400);
t = await text();
log("demo SMS code is shown", t.includes("SMS simulato (demo)"));
const codeMatch = t.match(/SMS simulato \(demo\): (\d{6})/);
const code = codeMatch ? codeMatch[1] : "";
log("code is 6 digits", code.length === 6, code);
// Wrong code first
await page.getByPlaceholder("Codice di verifica").fill("000000");
await page.getByRole("button", { name: "Verifica" }).click();
await page.waitForTimeout(400);
t = await text();
log("wrong code is rejected", t.includes("Codice errato"));
// Correct code
await page.getByPlaceholder("Codice di verifica").fill(code);
await page.getByRole("button", { name: "Verifica" }).click();
await page.waitForTimeout(500);
t = await text();
log("correct code updates the number", t.includes("+39 333 111 2222"));
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
t = await text();
log("new number persists after reload", await page.evaluate(() => {
  const prefs = JSON.parse(localStorage.getItem("fc-prefs") || "{}");
  return prefs.phone === "+39 333 111 2222";
}));

// --- Delete account (with PIN gate) ---
await goSettings();
await page.getByRole("button", { name: "Sicurezza" }).first().click();
await page.waitForTimeout(400);
await page.getByPlaceholder("PIN a 6 cifre").fill("123456");
await page.getByRole("button", { name: "Imposta PIN" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Esci" }).first().click();
await page.waitForTimeout(400);
t = await text();
log("account page shows delete section", t.includes("Elimina account") && t.includes("non può essere annullata"));
await page.getByRole("button", { name: "Elimina account" }).first().click();
await page.waitForTimeout(400);
t = await text();
log(
  "delete asks for confirmation + PIN",
  t.includes("Conferma eliminazione") && (await page.getByPlaceholder("Inserisci il PIN per confermare").count()) === 1,
);
await page.getByPlaceholder("Inserisci il PIN per confermare").fill("000000");
await page.getByRole("button", { name: "Conferma eliminazione" }).click();
await page.waitForTimeout(400);
t = await text();
log("wrong PIN blocks deletion", t.includes("PIN errato"));
await page.getByPlaceholder("Inserisci il PIN per confermare").fill("123456");
await page.getByRole("button", { name: "Conferma eliminazione" }).click();
await page.waitForTimeout(1500);
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
const wiped = await page.evaluate(() => {
  const prefs = JSON.parse(localStorage.getItem("fc-prefs") || "{}");
  const balances = JSON.parse(localStorage.getItem("fc-balances") || "{}");
  return prefs.phone === "+39 333 000 0000" && prefs.twoStepPin === null && balances.balance === 125000000000;
});
log("local data reset to seed after deletion", wiped);
t = await text();
log("seed data is back after deletion", t.includes("Sofia") && t.includes("Fulgor"));

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

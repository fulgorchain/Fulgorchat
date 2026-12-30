// Group E tests: call history, incoming call, group call, speaker/hold/add.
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
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Calls tab
await page.getByRole("button", { name: "Chiamate" }).click();
await page.waitForTimeout(500);
let t = await text();
log("calls tab shows history section", t.includes("Cronologia") && t.includes("Nessuna chiamata"));
log("simulate + group call buttons present", t.includes("Simula chiamata in arrivo") && t.includes("Chiamata di gruppo"));

// Start a voice call with Sofia from the calls tab (first exact voice-call button in the contacts list)
await page.getByRole("button", { name: "Chiamata", exact: true }).nth(0).click();
await page.waitForTimeout(1500);
t = await text();
log("call screen opens", t.includes("Sofia M.") && t.includes("In chiamata"));
await page.waitForTimeout(2000);
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(600);
t = await text();
log("call logged in history", t.includes("Cronologia") && t.includes("Sofia M.") && t.includes("In uscita"));

// Simulate incoming call, decline -> missed
await page.getByRole("button", { name: "Simula chiamata in arrivo" }).click();
await page.waitForTimeout(500);
t = await text();
log("incoming call overlay shows", t.includes("In arrivo") && t.includes("Accetta") && t.includes("Rifiuta"));
await page.getByRole("button", { name: "Rifiuta" }).click();
await page.waitForTimeout(600);
t = await text();
log("declined call logged as missed", t.includes("Persa"));

// Simulate incoming call, accept -> in call, add participant, hold, speaker
await page.getByRole("button", { name: "Simula chiamata in arrivo" }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Accetta" }).click();
await page.waitForTimeout(1500);
t = await text();
log("accepted incoming call starts", t.includes("In chiamata"));
await page.getByRole("button", { name: "Vivavoce" }).click();
await page.waitForTimeout(200);
await page.getByRole("button", { name: "In attesa" }).click();
await page.waitForTimeout(300);
t = await text();
log("hold shows", t.includes("In attesa"));
await page.getByRole("button", { name: "Riprendi" }).click();
await page.waitForTimeout(200);
await page.getByRole("button", { name: "Aggiungi" }).click();
await page.waitForTimeout(400);
// The incoming caller is random: add a contact who is NOT the caller.
const callerName = await page.locator("p.text-2xl").first().innerText();
const addName = callerName.trim() === "Liam Carter" ? "Emma Wilson" : "Liam Carter";
await page.getByRole("button", { name: new RegExp(addName) }).last().click();
await page.waitForTimeout(500);
t = await text();
log("participant added to call", t.includes("Partecipanti: 2"));
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(600);

// Group call from the calls tab (picker buttons are the last matches: history entries come first in the DOM)
await page.getByRole("button", { name: "Chiamata di gruppo" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Sofia M\./ }).last().click();
await page.getByRole("button", { name: /Liam Carter/ }).last().click();
await page.getByRole("button", { name: "Chiamata di gruppo" }).last().click();
await page.waitForTimeout(1500);
t = await text();
log("group call starts with participants", t.includes("Partecipanti: 2"));
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(600);
t = await text();
log("group call logged in history", t.includes("Cronologia") && (t.match(/Sofia M\./g) || []).length >= 1);

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

// Group D tests: document, location, contact, poll, camera input.
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

writeFileSync("/tmp/test-doc.txt", "contenuto di prova del documento");

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  permissions: ["geolocation"],
  geolocation: { latitude: 45.9, longitude: 10.9 },
});
const page = await ctx.newPage();
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);

// Document: set the file directly on the doc input (the only file input without accept)
await page.setInputFiles('input[type="file"]:not([accept])', "/tmp/test-doc.txt");
await page.waitForTimeout(600);
let t = await text();
log("document sent as file card", t.includes("test-doc.txt"));

// Location: open attach sheet, tap Posizione
await page.getByRole("button", { name: "Allega" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Posizione" }).click();
await page.waitForTimeout(800);
t = await text();
log("location sent with coordinates", t.includes("45.90000") && t.includes("10.90000"));
log("location has map link", t.includes("Apri la mappa"));

// Contact: open attach sheet, tap Contatto, pick Liam
await page.getByRole("button", { name: "Allega" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Contatto" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Liam Carter/ }).first().click();
await page.waitForTimeout(600);
t = await text();
log("contact shared as card", t.includes("Liam Carter") && t.includes("@liam"));

// Poll: open attach sheet, tap Sondaggio, fill and create
await page.getByRole("button", { name: "Allega" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Sondaggio" }).click();
await page.waitForTimeout(400);
await page.getByPlaceholder("Scrivi una domanda").fill("Pizza o sushi?");
await page.getByPlaceholder("Opzione 1").fill("Pizza");
await page.getByPlaceholder("Opzione 2").fill("Sushi");
await page.getByRole("button", { name: "Crea sondaggio" }).click();
await page.waitForTimeout(600);
t = await text();
log("poll created with options", t.includes("Pizza o sushi?") && t.includes("Pizza") && t.includes("Sushi"));

// Vote on the poll
await page.getByRole("button", { name: /Pizza.*0 voti/ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("poll vote counted", t.includes("1 voti"));

// Camera input exists with capture=environment
const cameraCapture = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll('input[type="file"]')];
  const cam = inputs.find((i) => i.getAttribute("capture") === "environment");
  return cam ? cam.getAttribute("accept") : null;
});
log("camera input with capture=environment", cameraCapture === "image/*", cameraCapture);

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

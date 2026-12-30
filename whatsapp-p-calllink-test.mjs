// Call link tests: create a demo call link, copy it, persistence after reload,
// and joining the link opens the simulated call screen.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.grantPermissions(["clipboard-read", "clipboard-write"]);
const page = await context.newPage();
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Open the Calls tab
await page.getByRole("button", { name: /Chiamate/ }).first().click();
await page.waitForTimeout(600);
let t = await text();
log("calls screen shows call links section", t.includes("Link per le chiamate"), t.slice(0, 200));
log("calls screen shows demo disclaimer", t.includes("Link demo"), t.slice(0, 300));
log("calls screen shows create link button", (await page.getByRole("button", { name: "Crea link per la chiamata" }).count()) > 0);

// Create a link
await page.getByRole("button", { name: "Crea link per la chiamata" }).click();
await page.waitForTimeout(500);
t = await text();
log("toast confirms link created", t.includes("Link per la chiamata creato"), t.slice(0, 200));
const linkMatch = t.match(/https:\/\/fulgor\.chat\/call\/[a-z0-9]{8}/);
log("created link appears in list with fulgor.chat/call format", Boolean(linkMatch), linkMatch ? linkMatch[0] : t.slice(0, 300));
const createdUrl = linkMatch ? linkMatch[0] : "";
log("link shows creator and time", /Creato da te · oggi \d{2}:\d{2}/.test(t), t.slice(0, 400));

// Copy the link
await page.getByRole("button", { name: "Copia link" }).first().click();
await page.waitForTimeout(500);
t = await text();
log("copy shows copied toast", t.includes("Link copiato"), t.slice(0, 200));
let clipboard = "";
try {
  clipboard = await page.evaluate(() => navigator.clipboard.readText());
} catch (e) {
  clipboard = `clipboard read failed: ${e.message}`;
}
log("clipboard holds the created link", clipboard === createdUrl, `clipboard=${clipboard} expected=${createdUrl}`);

// Screenshot: calls screen with a created link
await page.screenshot({ path: "screenshots/lotto4-03-calllink.png" });

// Persistence after reload
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Chiamate/ }).first().click();
await page.waitForTimeout(600);
t = await text();
log("link persists after reload", createdUrl !== "" && t.includes(createdUrl), t.slice(0, 300));

// Join the link: tapping it opens the simulated call screen
await page.getByRole("button", { name: createdUrl }).first().click();
await page.waitForTimeout(600);
t = await text();
log("tapping the link opens incoming simulated call", t.includes("Accetta") && t.includes("Rifiuta"), t.slice(0, 300));
await page.getByRole("button", { name: "Accetta" }).first().click();
await page.waitForTimeout(800);
t = await text();
log("accepting opens the simulated call screen", (await page.getByLabel("Termina").count()) > 0, t.slice(0, 200));
// End the call to clean up
await page.getByLabel("Termina").first().click();
await page.waitForTimeout(500);

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

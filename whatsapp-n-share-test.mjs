// Lotto 3 (N) tests: screen sharing in a call.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
// Headless has no real screen to share: force the simulated-preview path.
await page.addInitScript(() => {
  if (navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices) {
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", { value: undefined, configurable: true });
  }
});
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// (a) Start a voice call from the calls tab -> share button present
await page.getByRole("button", { name: "Chiamate" }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Chiamata", exact: true }).nth(0).click();
await page.waitForTimeout(1500);
let t = await text();
log("call screen opens", t.includes("In chiamata"));
log("share screen button present", await page.getByRole("button", { name: "Condividi schermo" }).count() === 1);

// (b) Toggle on -> active sharing state with simulated preview
await page.getByRole("button", { name: "Condividi schermo" }).click();
await page.waitForTimeout(600);
t = await text();
log("sharing state visible", t.includes("Stai condividendo lo schermo"));
log("simulated preview label shown", t.includes("Anteprima simulata (demo)"));
log("button becomes stop sharing", await page.getByRole("button", { name: "Interrompi condivisione" }).count() === 1);
await page.screenshot({ path: "screenshots/lotto3-07-screenshare.png" });

// (c) Toggle off -> state gone, button back
await page.getByRole("button", { name: "Interrompi condivisione" }).click();
await page.waitForTimeout(400);
t = await text();
log("stop sharing hides state", !t.includes("Stai condividendo lo schermo"));
log("button back to share screen", await page.getByRole("button", { name: "Condividi schermo" }).count() === 1);

// (d) Second toggle on/off works again
await page.getByRole("button", { name: "Condividi schermo" }).click();
await page.waitForTimeout(400);
t = await text();
log("second toggle on works", t.includes("Stai condividendo lo schermo"));
await page.getByRole("button", { name: "Interrompi condivisione" }).click();
await page.waitForTimeout(400);
t = await text();
log("second toggle off works", !t.includes("Stai condividendo lo schermo"));

// (e) End call, start a new one -> sharing reset
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Chiamata", exact: true }).nth(0).click();
await page.waitForTimeout(1500);
t = await text();
log("new call has sharing reset", t.includes("In chiamata") && !t.includes("Stai condividendo lo schermo"));
log("new call share button back to start state", await page.getByRole("button", { name: "Condividi schermo" }).count() === 1);
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(400);

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

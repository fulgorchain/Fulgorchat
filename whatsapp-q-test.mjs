// GIF test: 50 new Fulgo GIFs in the tray, send one, persistence, search.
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

// Open Sofia thread
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);

// Open the tray (smile button) and the GIF tab
await page.locator('button[aria-label="emoji"]').click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "GIF" }).first().click();
await page.waitForTimeout(600);

// Count GIFs in the tray grid
const grid = page.locator("div.grid.grid-cols-2");
const count = await grid.locator("button").count();
log("GIF tab shows 50 GIFs", count === 50, `count=${count}`);
// No old GIFs
const srcs = await grid.locator("img").evaluateAll((imgs) => imgs.map((i) => i.getAttribute("src")));
log("all GIFs are fulgo-*.gif", srcs.every((s) => s && s.startsWith("/gifs/fulgo-")), srcs.filter((s) => !s || !s.startsWith("/gifs/fulgo-")).join(","));
log("no old bolt/coin/fire/heart/stars/thumb GIFs", !srcs.some((s) => /bolt|coin|fire|heart|stars|thumb/.test(s || "")));

// Screenshot of the GIF tab
await page.screenshot({ path: "screenshots/lotto4-19-gif.png" });

// Send the first GIF (fulgo-felice)
await grid.locator("button").first().click();
await page.waitForTimeout(700);
let t = await text();
const sent = await page.locator('img[src*="fulgo-felice.gif"]').count();
log("sent GIF appears in chat", sent > 0, `imgs=${sent}`);

// Search filter: pizza (tray may still be open on the GIF tab after sending)
if ((await page.getByRole("button", { name: "GIF" }).first().count()) === 0) {
  await page.locator('button[aria-label="emoji"]').click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "GIF" }).first().click();
  await page.waitForTimeout(400);
}
await page.getByPlaceholder("Cerca GIF").fill("pizza");
await page.waitForTimeout(500);
const filtered = await grid.locator("button").count();
log("search 'pizza' shows 1 GIF", filtered === 1, `count=${filtered}`);
await page.getByPlaceholder("Cerca GIF").fill("");
await page.waitForTimeout(400);

// Persistence after reload
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
const after = await page.locator('img[src*="fulgo-felice.gif"]').count();
log("GIF message persists after reload", after > 0, `imgs=${after}`);

await browser.close();
console.log("DONE", JSON.stringify(results));

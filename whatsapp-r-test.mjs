// Wallpapers test: 20 sfondi immagine nel selettore Info, applicazione e persistenza.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 300) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const bgImages = () =>
  page.evaluate(() => [...document.querySelectorAll("section, div")].map((d) => d.style.backgroundImage).filter(Boolean));

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Apri thread Sofia e poi Info
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
let t = await text();
log("info screen opens", t.includes("Info contatto"));

// 20 miniature sfondi nel selettore
const thumbs = page.locator('img[src^="/wallpapers/wall-"]');
const count = await thumbs.count();
log("20 wallpaper thumbnails in picker", count === 20, "count=" + count);
// I colori esistenti restano (8 cerchi)
const colorBtns = await page.locator('button[aria-label="#101820"], button[aria-label="#1a1408"]').count();
log("existing color circles still present", colorBtns === 2, "count=" + colorBtns);

// Screenshot selettore
await thumbs.first().scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: "screenshots/lotto4-20-wallpapers.png" });

// Scegli "Fulmine" (wall-04)
await page.getByRole("button", { name: "Fulmine", exact: true }).click();
await page.waitForTimeout(500);
// Torna alla chat
await page.getByRole("button", { name: "Messaggio" }).first().click();
await page.waitForTimeout(600);
let bgs = await bgImages();
log("thread background is wall-04 image", bgs.some((b) => b.includes("wall-04.jpg")), JSON.stringify(bgs));
await page.screenshot({ path: "screenshots/lotto4-21-wallpaper-chat.png" });

// Persistenza dopo reload
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
bgs = await bgImages();
log("wallpaper persists after reload", bgs.some((b) => b.includes("wall-04.jpg")), JSON.stringify(bgs));

// Reset: da Info, "Reimposta" toglie lo sfondo
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: /Reimposta|Ripristina|Predefinito/ }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Messaggio" }).first().click();
await page.waitForTimeout(500);
bgs = await bgImages();
log("reset removes wallpaper", !bgs.some((b) => b.includes("wall-04.jpg")), JSON.stringify(bgs));

await browser.close();
console.log("DONE", JSON.stringify(results));

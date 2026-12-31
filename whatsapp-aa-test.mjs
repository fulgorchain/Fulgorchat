// Group AA test: una sola voce "Sfondo chat" in Impostazioni, e apre il selettore sfondi funzionante.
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
  page.evaluate(() =>
    [...document.querySelectorAll("section, div")].map((d) => d.style.backgroundImage).filter(Boolean),
  );
const fcWall = () => page.evaluate(() => localStorage.getItem("fc-wall"));

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Apri Impostazioni
await page.getByRole("button", { name: "Impostazioni" }).first().click();
await page.waitForTimeout(600);
let t = await text();
log("settings screen opens", t.includes("Sfondo chat"));

// Esattamente UNA voce "Sfondo chat" in Impostazioni
const rows = page.getByText("Sfondo chat", { exact: true });
const rowCount = await rows.count();
log("exactly one Sfondo chat row in Settings", rowCount === 1, "count=" + rowCount);

// Screenshot: Impostazioni con la singola voce
await rows.first().scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: "screenshots/lotto4-37-sfondo-singolo.png" });

// Tocca la voce: deve aprirsi il selettore sfondi (non una schermata vuota)
await page.getByRole("button", { name: /Sfondo chat/ }).first().click();
await page.waitForTimeout(600);
t = await text();
log("picker screen opens with title", t.includes("Sfondo chat"));
const thumbs = page.locator('img[src^="/wallpapers/wall-"]');
const thumbCount = await thumbs.count();
log("20 wallpaper thumbnails in picker", thumbCount === 20, "count=" + thumbCount);
const colorCount = await page.locator('button[aria-label^="#"]').count();
log("color circles present", colorCount >= 5, "count=" + colorCount);
log("photo and reset buttons present", t.includes("Foto") && t.includes("Predefinito"));

// Screenshot: selettore aperto
await thumbs.first().scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: "screenshots/lotto4-38-sfondo-picker.png" });

// Scegli "Fulmine" (wall-04): deve applicarsi come sfondo globale
await page.getByRole("button", { name: "Fulmine", exact: true }).click();
await page.waitForTimeout(500);
let wall = await fcWall();
log("selecting Fulmine sets global wall", wall === "/wallpapers/wall-04.jpg", "fc-wall=" + wall);

// Torna indietro e verifica lo sfondo in un thread
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
let bgs = await bgImages();
log("thread background is wall-04 image", bgs.some((b) => b.includes("wall-04.jpg")), JSON.stringify(bgs));

// Persistenza dopo reload
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
wall = await fcWall();
log("wallpaper persists after reload", wall === "/wallpapers/wall-04.jpg", "fc-wall=" + wall);

// Reset: da Impostazioni > Sfondo chat, "Predefinito" toglie lo sfondo
await page.getByRole("button", { name: "Impostazioni" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: /Sfondo chat/ }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Predefinito", exact: true }).last().click();
await page.waitForTimeout(500);
wall = await fcWall();
log("reset removes wallpaper", wall === "", "fc-wall=" + wall);

await browser.close();
console.log("DONE", JSON.stringify(results));

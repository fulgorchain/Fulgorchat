// Group P tests: sticker pack a slide (4 pacchetti, 48 PNG, pager snap + selettore).
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const PACKS = ["Espressioni", "Scene", "Emozioni", "Vita quotidiana"];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const chats = async () => page.evaluate(() => JSON.parse(localStorage.getItem("fc-chats") || "[]"));
const sofia = async () => (await chats()).find((c) => c.id === "sofia");

const openSofia = async () => {
  for (let i = 0; i < 3; i++) {
    if (await page.getByPlaceholder("Messaggio").count()) return;
    try {
      await page.getByRole("button", { name: /Sofia M\./ }).first().click({ timeout: 5000 });
    } catch {
      await page.getByRole("button", { name: "Chat", exact: true }).first().click().catch(() => {});
    }
    await page.waitForTimeout(600);
  }
  if (!(await page.getByPlaceholder("Messaggio").count())) throw new Error("thread Sofia non aperto");
};

const openStickerTray = async () => {
  await openSofia();
  if (await page.getByText("Espressioni").first().count()) return;
  await page.getByRole("button", { name: "Allega", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Sticker", exact: true }).first().click();
  await page.getByText("Espressioni").first().waitFor({ timeout: 5000 });
  await page.waitForTimeout(600);
};

const activeDotIdx = async () =>
  page.evaluate(() => {
    const dots = [...document.querySelectorAll('button[aria-label]')].filter((b) =>
      ["Espressioni", "Scene", "Emozioni", "Vita quotidiana"].includes(b.getAttribute("aria-label") || ""),
    );
    return dots.findIndex((d) => d.className.includes("w-6"));
  });

const pager = () => page.locator(".snap-x");

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// 1. Scheda sticker: 4 slide con i 4 pacchetti
await openStickerTray();
const slideCount = await page.locator(".snap-start").count();
log("4 slide presenti", slideCount === 4, `slide=${slideCount}`);
let headersOk = true;
for (const h of PACKS) {
  if ((await page.getByText(h, { exact: true }).count()) === 0) headersOk = false;
}
log("intestazioni dei 4 pacchetti", headersOk);

// 2. 48 PNG che caricano
const imgs = await page.evaluate(() => {
  const all = [...document.querySelectorAll('img[src*="/stickers/fulgo-"]')];
  return { total: all.length, loaded: all.filter((i) => i.complete && i.naturalWidth > 0).length };
});
log("48 sticker PNG caricati", imgs.total === 48 && imgs.loaded === 48, `total=${imgs.total} loaded=${imgs.loaded}`);

// 3. Selettore: 4 pallini, il primo attivo
const dotCount = await page.evaluate(() => {
  const dots = [...document.querySelectorAll('button[aria-label]')].filter((b) =>
    ["Espressioni", "Scene", "Emozioni", "Vita quotidiana"].includes(b.getAttribute("aria-label") || ""),
  );
  return dots.length;
});
log("4 pallini selettore", dotCount === 4, `dots=${dotCount}`);
log("pallino attivo iniziale = Espressioni", (await activeDotIdx()) === 0, `idx=${await activeDotIdx()}`);

// Screenshot: scheda a slide con selettore visibile
await page.screenshot({ path: "screenshots/lotto4-14-stickers.png" });
log("screenshot lotto4-14-stickers.png", true);

// 4. Swipe col dito (touch CDP: il mouse non fa scroll nativo) a sinistra -> slide 2 (Scene)
{
  const header = page.getByText("Espressioni", { exact: true }).first();
  await header.scrollIntoViewIfNeeded();
  const box = await header.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
  for (let s = 1; s <= 10; s++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - (320 * s) / 10, y, id: 1 }] });
    await page.waitForTimeout(30);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(900);
}
log("swipe -> slide Scene", (await activeDotIdx()) === 1, `idx=${await activeDotIdx()}`);

// 5. Tap sul pallino 4 -> slide Vita quotidiana
await page.getByRole("button", { name: "Vita quotidiana", exact: true }).click();
await page.waitForTimeout(1000);
log("tap pallino 4 -> slide Vita quotidiana", (await activeDotIdx()) === 3, `idx=${await activeDotIdx()}`);

// 6. Scroll programmatico alla slide 3 -> pallino attivo segue lo scroll
await page.evaluate(() => {
  const el = document.querySelector(".snap-x");
  el.scrollTo({ left: 2 * el.clientWidth, behavior: "instant" });
});
await page.waitForTimeout(600);
log("scroll -> slide Emozioni, pallino attivo segue", (await activeDotIdx()) === 2, `idx=${await activeDotIdx()}`);

// 7. Invio sticker da una slide diversa dalla prima (Emozioni: fulgo-bacio)
await page.locator(".snap-start").nth(2).locator("img").first().click();
await page.waitForTimeout(800);
const last = (await sofia())?.messages?.at(-1);
log(
  "invio sticker da slide Emozioni",
  last?.kind === "sticker" && last?.mediaUrl === "/stickers/fulgo-bacio.png",
  `kind=${last?.kind} mediaUrl=${last?.mediaUrl}`,
);
const bubbleImg = await page.locator('img[src="/stickers/fulgo-bacio.png"].h-28').count();
log("bolla sticker corretta in chat", bubbleImg >= 1, `count=${bubbleImg}`);

const fails = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - fails}/${results.length} PASS`);
await browser.close();
process.exit(fails ? 1 : 0);

// Group Z tests: sfondo del tema a TUTTA la schermata chat — il contenitore
// esterno della chat porta lo sfondo (per-chat > tema > globale); header e
// compositore sono traslucidi (velo) così lo sfondo si vede anche dietro di
// loro, senza tagli ai bordi. Fabrizio: "lo sfondo del tema deve prendere
// tutta la chat, non tagliato così".
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => { results.push([ok ? "PASS" : "FAIL", name, detail]); console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`); };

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
const goSofia = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /Sofia M\./ }).first().click();
  await page.waitForTimeout(600);
};
const pickTheme = async (id) => {
  await goSettings();
  await page.getByRole("button", { name: /Temi/ }).first().click();
  await page.waitForTimeout(400);
  await page.locator(`[data-theme-id="${id}"]`).click();
  await page.waitForTimeout(300);
};
// Stato dello sfondo della schermata chat: sezione esterna, header,
// compositore e scroller dei messaggi.
const threadInfo = async () => page.evaluate(() => {
  const secs = [...document.querySelectorAll("section")];
  const sec = secs.find((s) => s.querySelector('button[aria-label="Indietro"]'));
  if (!sec) return null;
  const header = sec.querySelector("header");
  const input = sec.querySelector('input[placeholder*="Messagg"]');
  let composer = null;
  if (input) {
    let el = input.parentElement;
    while (el && el !== sec) {
      if (typeof el.className === "string" && el.className.includes("border-t")) { composer = el; break; }
      el = el.parentElement;
    }
  }
  const scroller = sec.querySelector("div.overflow-y-auto");
  const cs = (el) => (el ? getComputedStyle(el) : null);
  const s = cs(sec), h = cs(header), c = composer ? cs(composer) : null, sc = scroller ? cs(scroller) : null;
  return {
    bgImage: s?.backgroundImage, bgSize: s?.backgroundSize, bgPos: s?.backgroundPosition,
    headerBg: h?.backgroundColor, composerBg: c?.backgroundColor,
    scrollerBgImage: sc?.backgroundImage, scrollerBg: sc?.backgroundColor,
    headerText: header?.innerText?.replace(/\s+/g, " ").slice(0, 80),
    hasComposer: !!composer,
  };
});
const alphaOf = (s) => {
  if (!s) return null;
  if (s === "transparent") return 0;
  const m = s.match(/\/\s*([\d.]+)\s*\)/); // color(srgb ... / 0.62)
  if (m) return parseFloat(m[1]);
  const r = s.match(/rgba?\(([^)]+)\)/);
  if (r) { const p = r[1].split(",").map((x) => parseFloat(x.trim())); return p.length === 4 ? p[3] : 1; }
  return 1;
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Campione: tema scuro (oceano), tema chiaro (carta), tema Fulgor (fulgor-oro)
const sample = [
  { id: "oceano", shot: "screenshots/lotto4-35-sfondo-intero-scuro.png" },
  { id: "carta", shot: "screenshots/lotto4-36-sfondo-intero-chiaro.png" },
  { id: "fulgor-oro", shot: null },
];
for (const s of sample) {
  await pickTheme(s.id);
  await goSofia();
  const info = await threadInfo();
  const bgOk = !!info && !!info.bgImage && info.bgImage.includes(`/themes/theme-${s.id}.jpg`);
  log(`chat ${s.id}: sfondo del tema sul contenitore esterno`, bgOk, info?.bgImage);
  log(`chat ${s.id}: sfondo cover centrato`, !!info && info.bgSize === "cover" && info.bgPos?.includes("50%"), `${info?.bgSize} ${info?.bgPos}`);
  const hA = alphaOf(info?.headerBg);
  const cA = alphaOf(info?.composerBg);
  log(`chat ${s.id}: header traslucido (velo, non opaco)`, hA !== null && hA < 1 && hA > 0, `alpha=${hA} ${info?.headerBg}`);
  log(`chat ${s.id}: compositore traslucido (velo, non opaco)`, info?.hasComposer && cA !== null && cA < 1 && cA > 0, `alpha=${cA} ${info?.composerBg}`);
  log(`chat ${s.id}: scroller senza sfondo proprio (trasparente)`, !!info && (info.scrollerBgImage === "none" || !info.scrollerBgImage), `${info?.scrollerBgImage} / ${info?.scrollerBg}`);
  const t = await text();
  log(`chat ${s.id}: testi leggibili (header + messaggi)`, !!info?.headerText?.includes("Sofia") && t.includes("Ehi! Sei online?") && t.includes("Sì, ci sono!"), info?.headerText);
  if (s.shot) await page.screenshot({ path: s.shot });
}

// Precedenza: sfondo per-chat vince sul tema (ora sul contenitore esterno)
await pickTheme("oceano");
await page.evaluate(() => localStorage.setItem("fc-walls", JSON.stringify({ sofia: "/wallpapers/wall-04.jpg" })));
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await goSofia();
let info = await threadInfo();
log("sfondo per-chat vince sul tema (tutto schermo)", !!info?.bgImage?.includes("/wallpapers/wall-04.jpg") && !info.bgImage.includes("/themes/"), info?.bgImage);
// Tolto il per-chat, torna il tema; il tema vince sul globale
await page.evaluate(() => {
  localStorage.removeItem("fc-walls");
  localStorage.setItem("fc-wall", "/wallpapers/wall-01.jpg");
});
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await goSofia();
info = await threadInfo();
log("tema vince sullo sfondo globale (tutto schermo)", !!info?.bgImage?.includes("/themes/theme-oceano.jpg") && !info.bgImage.includes("wall-01"), info?.bgImage);
await page.evaluate(() => localStorage.removeItem("fc-wall"));

// Torna al default Fulgor Oro (così l'app resta come prima per l'utente)
await pickTheme("fulgor-oro");
await page.waitForTimeout(300);

await browser.close();
console.log("DONE", JSON.stringify(results));

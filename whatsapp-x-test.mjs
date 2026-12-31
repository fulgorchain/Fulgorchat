// Group X tests: 50 temi CON sfondo — ogni tema ha la sua immagine di sfondo,
// coerente con la palette, e scritte/bolle restano leggibili sopra di essa.
// Precedenza sfondo thread: per-chat > tema > globale.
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
// Tutte le backgroundImage non-vuote presenti nella vista corrente
// (le schede Temi sono <button>, lo sfondo a tutto schermo del thread è sul <section>).
const bgImages = async () => page.evaluate(() =>
  [...document.querySelectorAll("section, div, button")]
    .map((d) => getComputedStyle(d).backgroundImage)
    .filter((v) => v && v !== "none"),
);
const themeVars = async () => page.evaluate(() => {
  const el = document.querySelector("main");
  if (!el) return null;
  const cs = getComputedStyle(el);
  const out = {};
  for (const k of ["bg", "surface", "raised", "line", "fg", "muted", "faint", "accent", "ink", "online", "danger"]) {
    out[k] = cs.getPropertyValue(`--color-${k}`).trim();
  }
  return out;
});
const parseRgb = (s) => {
  if (!s) return null;
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const p = m[1].split(",").map((x) => parseFloat(x.trim()));
    return p.slice(0, 3);
  }
  const hex = s.trim().replace("#", "");
  if (/^[0-9a-fA-F]{6}$/.test(hex)) return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  return null;
};
const lum = (rgb) => {
  const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
};
const contrast = (a, b) => {
  const l1 = lum(parseRgb(a));
  const l2 = lum(parseRgb(b));
  if (l1 === null || l2 === null) return null;
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Lista temi dal modulo: 50 voci, ognuna con background /themes/theme-<id>.jpg
const themeData = await page.evaluate(async () => {
  const mod = await import("/src/lib/themes.ts").catch(() => null);
  return mod ? mod.THEME_LIST.map((x) => ({ id: x.id, name: x.name, bg: x.colors.bg, fg: x.colors.fg, accent: x.colors.accent, ink: x.colors.ink, background: x.background })) : null;
});
log("lista temi leggibile (50)", Array.isArray(themeData) && themeData.length === 50, `len=${themeData?.length}`);
const bgFieldOk = themeData ? themeData.every((t) => t.background === `/themes/theme-${t.id}.jpg`) : false;
log("ogni tema ha background /themes/theme-<id>.jpg", bgFieldOk);

// Tutti i 50 file sfondo sono serviti (HTTP 200)
let missing = [];
if (themeData) {
  const statuses = await page.evaluate(async (list) => {
    const out = [];
    for (const t of list) {
      try {
        const r = await fetch(t.background);
        out.push([t.id, r.status]);
      } catch (e) {
        out.push([t.id, 0]);
      }
    }
    return out;
  }, themeData);
  missing = statuses.filter(([, s]) => s !== 200).map(([id, s]) => `${id}:${s}`);
}
log("tutti i 50 sfondi serviti (200)", missing.length === 0, missing.slice(0, 5).join(", "));

// Contrasto fg/bg e ink/accent >= 4.5 per tutti i 50 (colori invariati, ma riverifica)
let contrastFails = [];
if (themeData) {
  for (const th of themeData) {
    const cFg = contrast(th.fg, th.bg);
    const cInk = contrast(th.ink, th.accent);
    if (cFg === null || cFg < 4.5 || cInk === null || cInk < 4.5) contrastFails.push(`${th.name}: fg/bg=${cFg?.toFixed(2)} ink/accent=${cInk?.toFixed(2)}`);
  }
}
log("contrasto fg/bg e ink/accent >= 4.5 per tutti i 50", contrastFails.length === 0, contrastFails.slice(0, 3).join("; "));

// Anteprime con sfondo nella sezione Temi
await goSettings();
await page.getByRole("button", { name: /Temi/ }).first().click();
await page.waitForTimeout(500);
let bgs = await bgImages();
log("anteprime Temi usano le immagini di sfondo", bgs.some((v) => v.includes("/themes/theme-fulgor-oro.jpg")) && bgs.some((v) => v.includes("/themes/theme-oceano.jpg")), `${bgs.length} bg attive`);
await page.evaluate(() => document.querySelector("section")?.scrollTo(0, 0));
await page.waitForTimeout(300);
await page.screenshot({ path: "screenshots/lotto4-30-temi-sfondi.png" });

// Campione di temi: lo sfondo del tema diventa lo sfondo della chat
const sample = [
  { id: "fulgor-oro", shot: "screenshots/lotto4-31-tema-fulgor-sfondo.png" },
  { id: "carta", shot: "screenshots/lotto4-32-tema-chiaro.png" },
  { id: "oceano", shot: "screenshots/lotto4-33-tema-scuro.png" },
  { id: "fulmine", shot: null },
  { id: "oro-chiaro", shot: null },
  { id: "notte-stellata", shot: null },
];
for (const s of sample) {
  await pickTheme(s.id);
  await goSofia();
  bgs = await bgImages();
  const ok = bgs.some((v) => v.includes(`/themes/theme-${s.id}.jpg`));
  log(`chat con ${s.id}: sfondo del tema applicato`, ok, bgs.join(" | ").slice(0, 160));
  // Testo e bolle restano visibili sopra lo sfondo
  const t = await text();
  const bubbleOk = t.includes("Ehi! Sei online?") && t.includes("Sì, ci sono!");
  log(`chat con ${s.id}: messaggi leggibili sopra lo sfondo`, bubbleOk);
  if (s.shot) await page.screenshot({ path: s.shot });
}

// Persistenza: Oceano resta dopo reload (tema + sfondo)
await pickTheme("oceano");
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await goSofia();
bgs = await bgImages();
log("Oceano persiste dopo reload (sfondo)", bgs.some((v) => v.includes("/themes/theme-oceano.jpg")), bgs.join(" | ").slice(0, 160));

// Lo sfondo per-chat vince sul tema
await page.evaluate(() => localStorage.setItem("fc-walls", JSON.stringify({ sofia: "/wallpapers/wall-04.jpg" })));
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await goSofia();
bgs = await bgImages();
log("sfondo per-chat vince sul tema", bgs.some((v) => v.includes("/wallpapers/wall-04.jpg")) && !bgs.some((v) => v.includes("/themes/")), bgs.join(" | ").slice(0, 160));
// Tolto lo sfondo per-chat, torna lo sfondo del tema
await page.evaluate(() => localStorage.removeItem("fc-walls"));
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await goSofia();
bgs = await bgImages();
log("senza sfondo per-chat torna lo sfondo del tema", bgs.some((v) => v.includes("/themes/theme-oceano.jpg")), bgs.join(" | ").slice(0, 160));

// Torna al default Fulgor Oro (così l'app resta come prima per l'utente)
await pickTheme("fulgor-oro");
await page.waitForTimeout(300);
let vars = await themeVars();
log("ritorno a Fulgor Oro", vars && parseRgb(vars.bg)?.join(",") === "12,17,24", vars?.bg);

await browser.close();
console.log("DONE", JSON.stringify(results));

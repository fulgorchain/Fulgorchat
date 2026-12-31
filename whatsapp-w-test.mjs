// Compositore più grande: occhio spoiler FUORI dal campo, faccina emoji DENTRO,
// placeholder "Messaggio" interamente visibile a 390px (richiesta di Fabrizio).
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

const toggle = () => page.getByRole("button", { name: "Invia come spoiler" });
const emojiBtn = () => page.locator('button[aria-label="emoji"]');

// 1. L'occhio è FUORI dal contenitore del campo (fratello nella riga, non dentro)
const placement = await page.evaluate(() => {
  const eye = document.querySelector('button[aria-label="Invia come spoiler"]');
  const emoji = document.querySelector('button[aria-label="emoji"]');
  const input = document.querySelector('input[placeholder="Messaggio"]');
  if (!eye || !emoji || !input) return { found: false };
  const container = input.parentElement;
  const row = container.parentElement;
  return {
    found: true,
    eyeInsideContainer: container.contains(eye),
    eyeIsRowChild: eye.parentElement === row,
    emojiInsideContainer: container.contains(emoji),
    emojiIsRowChild: emoji.parentElement === row,
    containerClasses: container.className,
  };
});
log("spoiler eye outside input container", placement.eyeInsideContainer === false, JSON.stringify(placement));
log("spoiler eye is a direct child of the composer row", placement.eyeIsRowChild === true);
log("emoji button inside input container", placement.emojiInsideContainer === true);
log("emoji button is NOT a direct child of the composer row", placement.emojiIsRowChild === false);
log("container is the rounded input field", (placement.containerClasses || "").includes("rounded-full") && (placement.containerClasses || "").includes("bg-surface"), placement.containerClasses);

// 2. Il campo è più grande e il placeholder ci sta tutto dentro con margine
const size = await page.evaluate(() => {
  const input = document.querySelector('input[placeholder="Messaggio"]');
  if (!input) return { found: false };
  const cs = getComputedStyle(input);
  const canvas = document.createElement("canvas").getContext("2d");
  canvas.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const phW = canvas.measureText(input.placeholder).width;
  const contentW = input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const container = input.parentElement;
  const cr = container.getBoundingClientRect();
  return {
    found: true,
    inputContentWidth: Math.round(contentW),
    placeholderWidth: Math.round(phW * 10) / 10,
    margin: Math.round(contentW - phW),
    containerWidth: Math.round(cr.width),
    containerHeight: Math.round(cr.height),
  };
});
log("placeholder fits entirely with margin", size.margin >= 20, JSON.stringify(size));
log("input text area is wider than before (>=110px)", size.inputContentWidth >= 110, `content ${size.inputContentWidth}px`);
log("input container is bigger (48px tall)", size.containerHeight >= 48, `container ${size.containerWidth}x${size.containerHeight}`);

await page.screenshot({ path: "screenshots/lotto4-29-composer.png" });

// 3. Il toggle spoiler funziona ancora (fuori dal campo)
log("spoiler toggle present in composer", (await toggle().count()) === 1);
log("spoiler toggle off by default", (await toggle().getAttribute("aria-pressed")) === "false");
await toggle().click();
await page.waitForTimeout(300);
log("spoiler toggle turns on", (await toggle().getAttribute("aria-pressed")) === "true");
log("spoiler toggle gold when on", ((await toggle().getAttribute("class")) || "").includes("text-accent"));
log("spoiler toggle data attr on", (await toggle().getAttribute("data-spoiler-toggle")) === "on");

// 4. Scrivere nel campo funziona e il testo non finisce sotto la faccina
await page.getByPlaceholder("Messaggio").fill("messaggio segreto w");
await page.waitForTimeout(300);
const noOverlap = await page.evaluate(() => {
  const input = document.querySelector('input[placeholder="Messaggio"]');
  const emoji = document.querySelector('button[aria-label="emoji"]');
  if (!input || !emoji) return false;
  const ir = input.getBoundingClientRect();
  const er = emoji.getBoundingClientRect();
  // L'input (area di testo) termina prima dell'inizio della faccina.
  return ir.right <= er.left + 1;
});
log("input text area does not run under the emoji", noOverlap);

// 5. Invio con spoiler attivo: la bolla parte nascosta
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
log("hidden spoiler bubble rendered after send", (await page.locator('[data-spoiler="hidden"]').count()) === 1);
log("toggle resets to off after send", (await toggle().getAttribute("aria-pressed").catch(() => "?")) === "false");

// 6. Invio normale senza spoiler resta in chiaro
await page.getByPlaceholder("Messaggio").fill("ciao normale w");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
const t = await text();
log("normal message shows in clear", t.includes("ciao normale w"));
log("no new hidden spoiler bubble for normal message", (await page.locator('[data-spoiler="hidden"]').count()) === 1);

// 7. La faccina apre la tendina emoji/sticker/GIF
await emojiBtn().click();
await page.waitForTimeout(400);
const tray = await page.evaluate(() => {
  const body = document.body.innerText;
  return { hasEmojiTab: body.includes("Emoji"), hasStickerTab: body.includes("Adesivi") || body.includes("Sticker"), hasGifTab: body.includes("GIF") };
});
log("emoji button opens the emoji tray", tray.hasEmojiTab && (tray.hasStickerTab || tray.hasGifTab), JSON.stringify(tray));
await emojiBtn().click();
await page.waitForTimeout(300);

await browser.close();
const fails = results.filter((r) => r[0] === "FAIL").length;
console.log(`DONE ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);

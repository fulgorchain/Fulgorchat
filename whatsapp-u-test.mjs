// Occhio spoiler dentro il campo di input del compositore (richiesta di Fabrizio).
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

// 1. L'occhio è DENTRO il contenitore del campo di input (non un fratello nella riga)
const placement = await page.evaluate(() => {
  const btn = document.querySelector('button[aria-label="Invia come spoiler"]');
  if (!btn) return { found: false };
  const input = document.querySelector('input[placeholder="Messaggio"]');
  if (!input) return { found: true, input: false };
  const container = input.parentElement;
  const inside = container && container.contains(btn);
  const containerClasses = container ? container.className : "";
  const btnParentIsContainer = btn.parentElement === container;
  // La riga del compositore: il contenitore deve essere figlio della riga,
  // mentre prima il pulsante era figlio diretto della riga.
  return { found: true, input: true, inside, btnParentIsContainer, containerClasses };
});
log("spoiler eye inside input container", placement.inside === true && placement.btnParentIsContainer === true, JSON.stringify(placement));
log("container is the rounded input field", (placement.containerClasses || "").includes("rounded-full") && (placement.containerClasses || "").includes("bg-surface"), placement.containerClasses);

// 2. Il toggle esiste ed è spento di default
log("spoiler toggle present in composer", (await toggle().count()) === 1);
log("spoiler toggle off by default", (await toggle().getAttribute("aria-pressed")) === "false");

// 3. Tocco = attiva la modalità spoiler (oro, aria-pressed true)
await toggle().click();
await page.waitForTimeout(300);
log("spoiler toggle turns on", (await toggle().getAttribute("aria-pressed")) === "true");
log("spoiler toggle gold when on", ((await toggle().getAttribute("class")) || "").includes("text-accent"));
log("spoiler toggle data attr on", (await toggle().getAttribute("data-spoiler-toggle")) === "on");

// 4. Scrivere nel campo funziona e il testo non finisce sotto l'occhio
await page.getByPlaceholder("Messaggio").fill("messaggio segreto u");
await page.waitForTimeout(300);
const noOverlap = await page.evaluate(() => {
  const input = document.querySelector('input[placeholder="Messaggio"]');
  const btn = document.querySelector('button[aria-label="Invia come spoiler"]');
  if (!input || !btn) return false;
  const ir = input.getBoundingClientRect();
  const br = btn.getBoundingClientRect();
  // L'input (area di testo) termina prima dell'inizio del pulsante.
  return ir.right <= br.left + 1;
});
log("input text area does not run under the eye", noOverlap);
await page.screenshot({ path: "screenshots/lotto4-25-occhio.png" });

// 5. Invio con spoiler attivo: la bolla parte nascosta
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
log("hidden spoiler bubble rendered after send", (await page.locator('[data-spoiler="hidden"]').count()) === 1);
log("toggle resets to off after send", (await toggle().getAttribute("aria-pressed").catch(() => "?")) === "false");

// 6. Invio normale senza spoiler resta in chiaro
await page.getByPlaceholder("Messaggio").fill("ciao normale u");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
const t = await text();
log("normal message shows in clear", t.includes("ciao normale u"));
// Resta solo la bolla spoiler inviata prima: il messaggio normale non ne crea una.
log("no new hidden spoiler bubble for normal message", (await page.locator('[data-spoiler="hidden"]').count()) === 1);

await browser.close();
const fails = results.filter((r) => r[0] === "FAIL").length;
console.log(`DONE ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);

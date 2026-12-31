// Group AE tests: microfono messaggi vocali — una semplice pressione
// prolungata registra subito, come WhatsApp (prima partiva solo scorrendo
// su, quindi tenere premuto non faceva nulla).
// Usa la dev server 8080? No: seconda istanza su 8092, come whatsapp-ab.
import { chromium } from "playwright";
import { execSync, spawn } from "node:child_process";

const DIR = "/home/hatch/workspace/user/files/grok-workspace-extracted";
const BASE = "http://localhost:8092/";

const results = [];
const log = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const kill8092 = () => {
  try {
    execSync('pkill -f "vite dev --host 0.0.0.0 --port 8092"', { stdio: "ignore" });
  } catch {}
};
const waitUp = async (tries = 40) => {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
};

let browser = null;
try {
  kill8092();
  await new Promise((r) => setTimeout(r, 1000));
  const dev = spawn("node", ["scripts/with-app-env.mjs", "vite", "dev", "--host", "0.0.0.0", "--port", "8092", "--bypass-lock"], {
    cwd: DIR,
    env: { ...process.env, PATH: `${DIR}/node_modules/.bin:${process.env.PATH}` },
    detached: true,
    stdio: "ignore",
  });
  dev.unref();
  log("dev server 8092 su", await waitUp());

  browser = await chromium.launch({
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/ERR_TUNNEL_CONNECTION_FAILED|grok\.com|fonts\.g/.test(m.text())) consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const voiceCount = async () => page.getByRole("button", { name: "Messaggio vocale" }).count();

  await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByText("FulgorChat").first().waitFor({ timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 90000 });

  // Apri la chat di Sofia (la prima compilazione è lenta: riprova il click).
  let opened = false;
  for (let attempt = 0; attempt < 3 && !opened; attempt++) {
    await page.getByRole("button", { name: /Sofia M\./ }).first().click();
    try {
      await page.getByPlaceholder("Messaggio").waitFor({ timeout: 3000 });
      opened = true;
    } catch {
      await page.waitForTimeout(1500);
    }
  }
  log("chat Sofia aperta", opened);
  const before = await voiceCount();

  const mic = page.getByRole("button", { name: "Scorri in su" });
  await mic.waitFor({ timeout: 10000 });
  const box = await mic.boundingBox();
  log("pulsante microfono presente", !!box);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  // 1. Tieni premuto il microfono SENZA scorrere: la registrazione parte.
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  let recordingShown = false;
  try {
    await page.getByText("Registrazione…").first().waitFor({ timeout: 8000 });
    recordingShown = true;
  } catch {}
  let t = await text();
  log("pressione prolungata avvia la registrazione (senza scorrere)", recordingShown, t.slice(0, 200));
  log("timer di registrazione visibile", /0:0\d/.test(t), t.slice(0, 200));
  await page.screenshot({ path: "screenshots/ae-registrazione.png" });

  // 2. Rilascia: il vocale viene inviato.
  await page.mouse.up();
  await page.waitForTimeout(2000);
  const after = await voiceCount();
  log("rilascio invia il messaggio vocale", after === before + 1, `vocali ${before} -> ${after}`);
  await page.screenshot({ path: "screenshots/ae-vocale-inviato.png" });

  // 3. Scorri in su mentre registri: si blocca ancora (comportamento tenuto).
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  try {
    await page.getByText("Registrazione…").first().waitFor({ timeout: 8000 });
  } catch {}
  await page.mouse.move(cx, cy - 140, { steps: 8 });
  await page.waitForTimeout(800);
  t = await text();
  const lockedShown = t.includes("Registrazione bloccata");
  log("scorri in su blocca la registrazione", lockedShown, t.slice(0, 200));
  // Annulla la registrazione bloccata (non inviare un secondo vocale).
  const cancelBtn = page.getByRole("button", { name: "Annulla" }).first();
  if (await cancelBtn.count()) {
    await cancelBtn.click();
    await page.waitForTimeout(800);
  }
  t = await text();
  log("annulla chiude la registrazione bloccata", !t.includes("Registrazione bloccata") && !t.includes("Registrazione…"));

  log("nessun pageerror", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 200));
  log("nessun console error nuovo", consoleErrors.length === 0, consoleErrors.join(" | ").slice(0, 200));
} catch (e) {
  console.log("HARNESS FULL ERROR:", String(e));
  log("harness", false, String(e));
} finally {
  try {
    await browser?.close();
  } catch {}
  kill8092();
}

const failed = results.some((ok) => !ok);
console.log(failed ? "AE: FALLITO" : "AE: TUTTO PASS");
process.exit(failed ? 1 : 0);

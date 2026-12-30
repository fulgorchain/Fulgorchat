// Lotto P — Regalo con biglietto: invio con disegno e messaggio, addebito
// esatto, carta chiusa/aperta per il destinatario, anteprima in lista chat,
// persistenza dopo reload, blocco sopra spendMax e con saldo insufficiente.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const COIN = 100_000_000;
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(() => {
  // Saldo seme: 1250 FULGOR, letto all'avvio da fc-balances. Solo se assente:
  // dopo un reload il saldo persistito dall'app (es. 1240 dopo l'invio) resta.
  if (!localStorage.getItem("fc-balances")) localStorage.setItem("fc-balances", JSON.stringify({ balance: 1250 * 100_000_000 }));
  window.__bioCalls = [];
  window.__bioFakeCred = { id: "stub-cred", rawId: new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2]).buffer, type: "public-key" };
  try {
    Object.defineProperty(navigator.credentials, "create", {
      value: async (opts) => {
        window.__bioCalls.push({ op: "create", uv: opts?.publicKey?.authenticatorSelection?.userVerification });
        return window.__bioFakeCred;
      },
      configurable: true,
    });
    Object.defineProperty(navigator.credentials, "get", {
      value: async (opts) => {
        window.__bioCalls.push({ op: "get", uv: opts?.publicKey?.userVerification, allow: (opts?.publicKey?.allowCredentials || []).length });
        return window.__bioFakeCred;
      },
      configurable: true,
    });
  } catch (e) {
    window.__bioStubError = String(e);
  }
});

const consoleErrors = [];
const pageErrors = [];
page.on("console", (m) => {
  if (m.type() === "error" && !/ERR_TUNNEL_CONNECTION_FAILED|grok\.com|fonts\.g/.test(m.text())) consoleErrors.push(m.text());
});
page.on("pageerror", (e) => pageErrors.push(String(e)));

const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const wait = (ms) => page.waitForTimeout(ms);
const clickBtn = async (name, exact = true) => {
  await page.getByRole("button", { name, exact }).first().click();
};
const balanceOf = async () => {
  const t = await text();
  const m = t.match(/Saldo disponibile\s*([\d.,]+)\s*FULGOR/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
};
const backToChats = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await wait(300);
};
const goWallet = async () => {
  await backToChats();
  await clickBtn("Wallet");
  await wait(400);
};
const goChats = async () => {
  await backToChats();
  await clickBtn("Chat");
  await wait(300);
};
const openChat = async (name) => {
  await page.getByRole("button", { name }).first().click();
  await page.getByPlaceholder("Messaggio").first().waitFor({ timeout: 10000 });
  await wait(400);
};
const confirmBio = async (method = "Face ID") => {
  await wait(600);
  if ((await page.getByText("Conferma biometrica").count()) > 0) {
    await clickBtn(method);
    await wait(1200);
    return true;
  }
  return false;
};
const openGiftSheet = async () => {
  await clickBtn("Allega");
  await wait(400);
  await clickBtn("Regalo");
  await wait(400);
};
const injectMsg = async (chatId, msg) => {
  return page.evaluate(
    ([chatId, msg]) => {
      const raw = localStorage.getItem("fc-chats");
      if (!raw) return false;
      const chats = JSON.parse(raw);
      const c = chats.find((x) => x.id === chatId);
      if (!c) return false;
      c.messages.push(msg);
      localStorage.setItem("fc-chats", JSON.stringify(chats));
      return true;
    },
    [chatId, msg],
  );
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 30000 });
await wait(1000);
log("app renders chats", (await text()).includes("FulgorChat"));

// ============ 1. INVIO DI UN REGALO ============
await goWallet();
log("seed balance is 1250 FULGOR", (await balanceOf()) === 1250, `balance=${await balanceOf()}`);
await goChats();
await openChat(/Sofia M\./);
await openGiftSheet();
let t = await text();
log("gift sheet opens with design picker", t.includes("Biglietto") && t.includes("Compleanno") && t.includes("Grazie") && t.includes("Amore"), t.slice(0, 200));
log("gift sheet has coin selector default Fulgor", (await page.getByRole("button", { name: "FULGOR", exact: true }).count()) > 0);

await page.getByPlaceholder("0,00").fill("10");
await clickBtn("Grazie");
await page.getByPlaceholder("Scrivi un messaggio di auguri…").fill("Auguri di buon compleanno!");
await clickBtn("Invia regalo");
const bioShown = await confirmBio("Face ID");
log("gift send opens biometric sheet", bioShown);
t = await text();
log("sender sees open gift card with amount + message", t.includes("Regalo") && t.includes("10 FULGOR") && t.includes("Auguri di buon compleanno!"), t.slice(0, 300));
log("sender card shows gift sent label", t.includes("Regalo inviato"));
log("biometric ceremony used real WebAuthn (create)", (await page.evaluate(() => window.__bioCalls))?.some((c) => c.op === "create" && c.uv === "required"));

await goWallet();
log("gift debited exactly 10 FULGOR (1250 -> 1240)", (await balanceOf()) === 1240, `balance=${await balanceOf()}`);

// Anteprima in lista chat
await goChats();
t = await text();
log("chat list preview shows gift + amount", t.includes("Regalo: 10 FULGOR"), t.slice(0, 300));

// ============ 2. DESTINATARIO: CARTA CHIUSA, POI APERTA ============
const injected = await injectMsg("sofia", {
  id: "gift-in-1",
  mine: false,
  sentAt: Date.now(),
  gift: { coin: "fulgor", amountUnits: 5 * COIN, design: "love", message: "Tanti auguri da Sofia!" },
});
log("incoming gift injected", injected === true);
await page.reload({ waitUntil: "networkidle" });
await wait(1000);
await openChat(/Sofia M\./);
t = await text();
log("recipient sees closed gift card", t.includes("Regalo") && t.includes("Tocca per aprire"));
log("closed card hides amount + message", !t.includes("5 FULGOR") && !t.includes("Tanti auguri da Sofia!"), t.slice(0, 300));
await clickBtn("Tocca per aprire");
await wait(600);
t = await text();
log("tapping opens the card: amount + message revealed", t.includes("5 FULGOR") && t.includes("Tanti auguri da Sofia!"), t.slice(0, 300));

// Screenshot della carta regalo aperta in chat
const card = page.getByText("Tanti auguri da Sofia!").first();
await card.scrollIntoViewIfNeeded();
await wait(400);
await page.screenshot({ path: "screenshots/lotto4-06-regalo.png" });
log("screenshot saved", true, "screenshots/lotto4-06-regalo.png");

// ============ 3. PERSISTENZA DOPO RELOAD ============
await page.reload({ waitUntil: "networkidle" });
await wait(1000);
await openChat(/Sofia M\./);
t = await text();
log("gift stays open with amount + message after reload", t.includes("5 FULGOR") && t.includes("Tanti auguri da Sofia!") && !t.includes("Tocca per aprire"));

// ============ 4. BLOCCO SOPRA SPENDMAX (500 FULGOR) ============
await openGiftSheet();
await page.getByPlaceholder("0,00").fill("600");
await clickBtn("Invia regalo");
await wait(600);
t = await text();
log("over-spendMax gift blocked with limit toast", t.includes("Massimo 500 per invio"), t.slice(0, 200));
log("over-spendMax gift shows no biometric sheet", !(await page.getByText("Conferma biometrica").count()));
await goWallet();
log("balance unchanged after blocked gift", (await balanceOf()) === 1240, `balance=${await balanceOf()}`);

// ============ 5. BLOCCO CON SALDO INSUFFICIENTE ============
await goChats();
await openChat(/Sofia M\./);
await openGiftSheet();
await page.getByPlaceholder("0,00").fill("2000");
await clickBtn("Invia regalo");
await wait(600);
t = await text();
log("over-balance gift blocked with insufficient toast", t.includes("Saldo insufficiente"), t.slice(0, 200));
log("over-balance gift shows no biometric sheet", !(await page.getByText("Conferma biometrica").count()));
await goWallet();
log("balance unchanged after insufficient gift", (await balanceOf()) === 1240, `balance=${await balanceOf()}`);

// ============ 6. NESSUN ERRORE CONSOLE / PAGINA ============
log("no console errors", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
log("no page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed, ${failed} failed`);
await browser.close();
process.exit(failed ? 1 : 0);

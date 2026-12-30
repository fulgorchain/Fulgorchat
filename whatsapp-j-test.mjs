// Group J tests: payment request + expense split.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const COIN = 100_000_000;
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
// WebAuthn stub (same pattern as wallet-test.mjs): headless Chromium cannot
// complete a userVerification:"required" ceremony, so the stub records the
// calls and returns a fake credential; the app's wiring is what is asserted.
await page.addInitScript(() => {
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
        window.__bioCalls.push({ op: "get", uv: opts?.publicKey?.userVerification });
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
  // Le risorse esterne (Google Fonts, extensions.js di grok.com) non sono
  // raggiungibili dalla sandbox: errori noti e preesistenti, non bug dell'app.
  if (m.type() === "error" && !/ERR_TUNNEL_CONNECTION_FAILED|grok\.com|fonts\.g/.test(m.text())) consoleErrors.push(m.text());
});
page.on("pageerror", (e) => pageErrors.push(String(e)));

const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const balanceOf = async () => {
  const t = await text();
  const m = t.match(/Saldo disponibile\s*([\d.,]+)\s*FULGOR/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
};
const clickBtn = async (name, exact = true) => {
  await page.getByRole("button", { name, exact }).first().click();
};
const backToChats = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await page.waitForTimeout(300);
};
const goWallet = async () => {
  await backToChats();
  await clickBtn("Wallet");
  await page.waitForTimeout(400);
};
const goChats = async () => {
  await clickBtn("Chat");
  await page.waitForTimeout(400);
};
const openChat = async (nameRe) => {
  await page.getByRole("button", { name: nameRe }).first().click();
  await page.waitForTimeout(600);
};
const openAttach = async () => {
  await page.getByRole("button", { name: "Allega" }).click();
  await page.waitForTimeout(400);
};
// Injects a message into a chat's saved history and reloads (simulates an
// incoming message from the other side, since the demo has a single user).
const injectMsg = async (chatId, msg) => {
  const ok = await page.evaluate(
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
  if (!ok) throw new Error(`inject failed for ${chatId}`);
  await page.reload();
  await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// (a) "Richiedi" tile in a 1:1 chat's attach sheet
await openChat(/Sofia M\./);
await openAttach();
let t = await text();
log("request tile in 1:1 attach sheet", t.includes("Richiedi"));
log("no split tile in 1:1 attach sheet", !t.includes("Dividi spesa"));

// (b) Create a 25 FULGOR request with a note
await clickBtn("Richiedi");
await page.waitForTimeout(400);
await page.getByPlaceholder("0,00").fill("25");
await page.getByPlaceholder("Per cosa?").fill("pizza");
await clickBtn("Invia richiesta");
await page.waitForTimeout(600);
t = await text();
log("outgoing request card shown", t.includes("Hai richiesto 25 FULGOR a Sofia M."));
log("request note shown", t.includes("pizza"));
log("request pending status shown", t.includes("In attesa"));

// (c) Incoming request from Sofia shows Paga / Rifiuta
await injectMsg("sofia", {
  id: "req-in-1",
  mine: false,
  kind: "request",
  sentAt: Date.now(),
  request: { coin: "fulgor", amountUnits: 25 * COIN, note: "cinema", status: "pending" },
});
await openChat(/Sofia M\./);
t = await text();
log("incoming request card shown", t.includes("Sofia M. ti chiede 25 FULGOR") && t.includes("cinema"));
log("pay/decline buttons shown", (await page.getByRole("button", { name: "Paga", exact: true }).count()) === 1 && (await page.getByRole("button", { name: "Rifiuta", exact: true }).count()) === 1);

// (d) Pay the incoming request: balance -25 FULGOR, request marked paid
await goWallet();
const beforePay = await balanceOf();
log("seed balance is 1250 FULGOR", beforePay === 1250, `balance=${beforePay}`);
await goChats();
await openChat(/Sofia M\./);
await page.getByRole("button", { name: "Paga", exact: true }).click();
await page.waitForTimeout(500);
await clickBtn("Face ID");
await page.waitForTimeout(800);
t = await text();
log("request marked paid", t.includes("Pagata"));
log("payment message appended", t.includes("25 FULGOR · $1.25"));
await goWallet();
const afterPay = await balanceOf();
log("balance down exactly 25 FULGOR", afterPay === 1225, `balance=${afterPay}`);
await goChats();

// (e) Decline a second incoming request
await openChat(/Sofia M\./);
await injectMsg("sofia", {
  id: "req-in-2",
  mine: false,
  kind: "request",
  sentAt: Date.now(),
  request: { coin: "fulgor", amountUnits: 30 * COIN, status: "pending" },
});
await openChat(/Sofia M\./);
await page.getByRole("button", { name: "Rifiuta", exact: true }).first().click();
await page.waitForTimeout(500);
t = await text();
log("declined request marked refused", t.includes("Rifiutata"));

// (f) Requests survive reload
await page.reload();
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await openChat(/Sofia M\./);
t = await text();
log("requests persist after reload", t.includes("Pagata") && t.includes("Rifiutata") && t.includes("Hai richiesto 25 FULGOR"));

// (g) "Dividi spesa" tile in a group (create a 3-member group first)
await backToChats();
await clickBtn("Nuovo gruppo");
await page.waitForTimeout(500);
await page.getByPlaceholder("Es. Famiglia").fill("Spesa test");
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.getByRole("button", { name: /Liam Carter/ }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: /Crea gruppo/ }).click();
await page.waitForTimeout(600);
t = await text();
log("3-member group created", t.includes("Spesa test"));
await openAttach();
t = await text();
log("split tile in group attach sheet", t.includes("Dividi spesa"));
log("no request tile in group attach sheet", !t.includes("Richiedi"));

// (h) Split 75 FULGOR in the 3-member group: 25 each, creator share paid
await clickBtn("Dividi spesa");
await page.waitForTimeout(400);
await page.getByPlaceholder("0,00").fill("75");
await page.getByPlaceholder("Es. Cena").fill("Cena");
await page.waitForTimeout(300);
t = await text();
log("per-person share preview shown", t.includes("Quota a persona: 25 FULGOR"));
await clickBtn("Crea divisione");
await page.waitForTimeout(600);
t = await text();
log("split card shown", t.includes("Cena") && t.includes("Totale: 75 FULGOR"));
log("collected shows creator share paid", t.includes("Raccolti 25 su 75 FULGOR"));
log("creator row marked paid", t.includes("Pagata"));

// (i) Pay my share of an incoming split: balance -25, collected updated
const groupId = await page.evaluate(() => {
  const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
  const g = chats.find((c) => c.name === "Spesa test");
  return g ? g.id : null;
});
await injectMsg(groupId, {
  id: "split-in-1",
  mine: false,
  kind: "split",
  sentAt: Date.now(),
  split: {
    coin: "fulgor",
    totalUnits: 75 * COIN,
    description: "Pizza",
    shares: [
      { memberId: "sofia", units: 25 * COIN, paid: true },
      { memberId: "me", units: 25 * COIN, paid: false },
      { memberId: "liam", units: 25 * COIN, paid: false },
    ],
  },
});
await page.getByRole("button", { name: /Spesa test/ }).first().click();
await page.waitForTimeout(600);
t = await text();
log("incoming split card shown", t.includes("Pizza") && t.includes("Raccolti 25 su 75 FULGOR"));
log("pay-my-share button shown", (await page.getByRole("button", { name: "Paga la tua quota" }).count()) === 1);
await page.getByRole("button", { name: "Paga la tua quota" }).click();
await page.waitForTimeout(500);
await clickBtn("Face ID");
await page.waitForTimeout(800);
t = await text();
log("collected updated after paying share", t.includes("Raccolti 50 su 75 FULGOR"));
await goWallet();
const afterSplit = await balanceOf();
log("balance down another 25 FULGOR", afterSplit === 1200, `balance=${afterSplit}`);
await goChats();

// (j) Split survives reload
await page.reload();
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Spesa test/ }).first().click();
await page.waitForTimeout(600);
t = await text();
log("split persists after reload", t.includes("Pizza") && t.includes("Raccolti 50 su 75 FULGOR") && t.includes("Cena"));

log("no console errors", consoleErrors.length === 0, consoleErrors.join(" | ").slice(0, 300));
log("no page errors", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 300));

const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(`\nTOTAL: ${results.length - failed}/${results.length} passed`);
await browser.close();
process.exit(failed ? 1 : 0);

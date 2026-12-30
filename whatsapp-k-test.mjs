// Lotto 2 test: backup portafoglio, Fluxus in tempo reale, cassa comune,
// canale annunci, sticker Fulgor, stablecoin.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const COIN = 100_000_000;
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + detail : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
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
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => pageErrors.push(String(e)));

const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const clickBtn = async (name, exact = true) => {
  await page.getByRole("button", { name, exact }).first().click();
};
const wait = (ms) => page.waitForTimeout(ms);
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
const openChat = async (name) => {
  await page.getByRole("button", { name }).first().click();
  await wait(500);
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
const accruedValue = async () => {
  const t = await text();
  const m = t.match(/Fluxus maturati\s*([\d.,]+)\s*FLX/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
};
const readSeedWords = async () => {
  const spans = await page.locator("div.grid-cols-3 > span").allInnerTexts();
  return spans.map((s) => s.replace(/^\d+\.\s*/, "").trim()).filter(Boolean);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await wait(1000);
log("app renders chats", (await text()).includes("FulgorChat"));

// ============ 1. BACKUP PORTAFOGLIO ============
await goWallet();
await page.getByRole("button", { name: /Backup portafoglio/ }).first().click();
await wait(800);
let t = await text();
log("backup: sheet shows warning + 12 words", t.includes("Non condividerla mai") && (await readSeedWords()).length === 12, `words=${(await readSeedWords()).length}`);
const words = await readSeedWords();
log("backup: 12 distinct simple words", new Set(words).size === 12 && words.every((w) => /^[a-z]+$/.test(w)), words.join(" "));

// Verify with the correct words
await clickBtn("Ho salvato la frase");
await wait(400);
const verifyLabels = (await page.locator("label span").allInnerTexts()).filter((s) => /^Parola \d+$/.test(s.trim()));
log("backup verify: asks 3 words by position", verifyLabels.length === 3, verifyLabels.join(", "));
for (const label of verifyLabels) {
  const n = parseInt(label.replace("Parola ", ""), 10);
  await page.getByRole("textbox", { name: `Parola ${n}`, exact: true }).fill(words[n - 1]);
}
await clickBtn("Verifica");
await wait(400);
t = await text();
log("backup verify: correct words accepted", t.includes("Frase verificata"));

// Wrong word is rejected
await clickBtn("Chiudi");
await wait(300);
await page.getByRole("button", { name: /Backup portafoglio/ }).first().click();
await wait(600);
await clickBtn("Ho salvato la frase");
await wait(400);
const labels2 = (await page.locator("label span").allInnerTexts()).filter((s) => /^Parola \d+$/.test(s.trim()));
for (const [i, label] of labels2.entries()) {
  const n = parseInt(label.replace("Parola ", ""), 10);
  await page.getByRole("textbox", { name: `Parola ${n}`, exact: true }).fill(i === 0 ? "sbagliata" : words[n - 1]);
}
await clickBtn("Verifica");
await wait(400);
t = await text();
log("backup verify: wrong word rejected", t.includes("non corrispondono"));

// Restore with the correct phrase
await clickBtn("Indietro");
await wait(400);
await clickBtn("Ripristina portafoglio");
await wait(400);
await page.locator('textarea[placeholder*="parola1"]').fill(words.join(" "));
await clickBtn("Ripristina portafoglio");
await wait(400);
t = await text();
log("backup restore: correct phrase restores + shows address", t.includes("Portafoglio ripristinato") && /tful1[0-9a-f]{44}/.test(t));

// Restore with a wrong phrase
await page.locator('textarea[placeholder*="parola1"]').fill(words.slice(0, 11).join(" ") + " sbagliata");
await clickBtn("Ripristina portafoglio");
await wait(400);
t = await text();
log("backup restore: wrong phrase fails", t.includes("non corrisponde a questo portafoglio"));

// Deterministic: same phrase after reload (same device key)
await clickBtn("Chiudi");
await wait(300);
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await goWallet();
await page.getByRole("button", { name: /Backup portafoglio/ }).first().click();
await wait(800);
const words2 = await readSeedWords();
log("backup: same phrase after reload (deterministic per device)", words2.join(" ") === words.join(" "), words2.join(" "));
await clickBtn("Chiudi");
await wait(300);

// ============ 2. FLUXUS IN TEMPO REALE ============
await page.evaluate(() =>
  localStorage.setItem("fc-fluxus-accrual", JSON.stringify({ lastAt: Date.now() - 2 * 3600 * 1000, pendingUnits: 0 })),
);
await page.reload({ waitUntil: "networkidle" });
await wait(1000);
await goWallet();
await wait(1200);
let accrued = await accruedValue();
log("fluxus: 2h simulated accrue ~12.5 FLX (0.5/h per 100 FULGOR)", accrued !== null && accrued > 11 && accrued < 14, `accrued=${accrued}`);
t = await text();
log("fluxus: rate note shown in UI", t.includes("0,5 FLX all'ora ogni 100 FULGOR"));
await clickBtn("Riscuoti");
await wait(500);
t = await text();
log("fluxus: claim credits 12 FLX (840 -> 852)", /852\s*FLX/.test(t));
accrued = await accruedValue();
log("fluxus: after claim only the fraction remains (~0.5)", accrued !== null && accrued < 1, `accrued=${accrued}`);
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await goWallet();
t = await text();
log("fluxus: claimed balance persists after reload", /852\s*FLX/.test(t));

// Zero accrual with 0 FULGOR, then restore the balance
await page.evaluate(() => {
  localStorage.setItem("fc-balances", JSON.stringify({ balance: 0 }));
  localStorage.setItem("fc-fluxus-accrual", JSON.stringify({ lastAt: Date.now() - 2 * 3600 * 1000, pendingUnits: 0 }));
});
await page.reload({ waitUntil: "networkidle" });
await wait(1000);
await goWallet();
await wait(800);
accrued = await accruedValue();
log("fluxus: zero accrual with 0 FULGOR", accrued === 0, `accrued=${accrued}`);
await page.evaluate((coin) => localStorage.setItem("fc-balances", JSON.stringify({ balance: 1250 * coin })), COIN);
await page.reload({ waitUntil: "networkidle" });
await wait(800);

// ============ 3. CASSA COMUNE ============
await backToChats();
await clickBtn("Chat");
await wait(300);
await openChat(/Famiglia/);
await clickBtn("Allega");
await wait(400);
await clickBtn("Cassa comune");
await wait(400);
await page.locator('input[placeholder*="Regalo"]').fill("Regalo per Sofia");
await page.locator('input[placeholder="es. 100"]').fill("100");
await clickBtn("Crea cassa");
await wait(500);
t = await text();
log("pot: created with goal, card shows 0 of 100", t.includes("Raccolti 0 su 100 FULGOR"));

// Contribute 10 FULGOR (bio-gated)
await page.getByRole("button", { name: "Versa", exact: true }).first().click();
await wait(400);
await page.locator('input[placeholder="0,00"]').fill("10");
await page.locator("div.absolute.inset-0").getByRole("button", { name: "Versa", exact: true }).click();
log("pot: contribution opens biometric sheet", await confirmBio("Face ID"));
await wait(400);
t = await text();
log("pot: first contribution updates total to 10", t.includes("Raccolti 10 su 100 FULGOR"));

// Second contribution 5
await page.getByRole("button", { name: "Versa", exact: true }).first().click();
await wait(400);
await page.locator('input[placeholder="0,00"]').fill("5");
await page.locator("div.absolute.inset-0").getByRole("button", { name: "Versa", exact: true }).click();
await confirmBio("Face ID");
await wait(400);
t = await text();
log("pot: second contribution updates total to 15", t.includes("Raccolti 15 su 100 FULGOR"));

// Insufficient contribution refused
await page.getByRole("button", { name: "Versa", exact: true }).first().click();
await wait(400);
await page.locator('input[placeholder="0,00"]').fill("99999");
await page.locator("div.absolute.inset-0").getByRole("button", { name: "Versa", exact: true }).click();
await wait(600);
t = await text();
log("pot: insufficient contribution refused", t.includes("Saldo insufficiente") && t.includes("Raccolti 15 su 100 FULGOR"));
await page.keyboard.press("Escape");
await wait(300);

// Close the pot
await page.getByRole("button", { name: "Chiudi cassa", exact: true }).first().click();
await wait(400);
t = await text();
log("pot: creator closes it, 'Cassa chiusa' shown", t.includes("Cassa chiusa"));

// Persistence after reload
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await openChat(/Famiglia/);
t = await text();
log("pot: persists after reload (15 collected, closed)", t.includes("Raccolti 15 su 100 FULGOR") && t.includes("Cassa chiusa"));

// ============ 4. CANALE ANNUNCI ============
await backToChats();
await clickBtn("Chat");
await wait(300);
t = await text();
const channelBox = await page.getByRole("button", { name: /Fulgor — Annunci/ }).first().boundingBox();
const sofiaBox = await page.getByRole("button", { name: /Sofia M\./ }).first().boundingBox();
log(
  "channel: visible at top of chat list with Canale chip",
  t.includes("Fulgor — Annunci") && t.includes("Canale") && !!channelBox && !!sofiaBox && channelBox.y < sofiaBox.y,
  `channelY=${channelBox?.y} sofiaY=${sofiaBox?.y}`,
);
await openChat(/Fulgor — Annunci/);
t = await text();
log("channel: posts readable + read-only note, no composer", t.includes("Testnet v3.2 disponibile sul sito") && t.includes("Questo è un canale di annunci"));
const thumbBtn = page.getByRole("button", { name: /^👍/ }).first();
const before = await thumbBtn.innerText();
await thumbBtn.click();
await wait(400);
const after = await thumbBtn.innerText();
const num = (s) => parseInt(s.replace(/[^\d]/g, ""), 10);
log("channel: reaction increments (24 -> 25)", num(before) === 24 && num(after) === 25, `${before} -> ${after}`);
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await openChat(/Fulgor — Annunci/);
const afterReload = await page.getByRole("button", { name: /^👍/ }).first().innerText();
log("channel: reaction persists after reload", num(afterReload) === 25, afterReload);
// Unfollow from the header, then follow again from Canali
await clickBtn("Seguito");
await wait(400);
t = await text();
log("channel: header toggle switches to Segui", t.includes("Segui") && !t.includes("Seguito"));
await backToChats();
await clickBtn("Chat");
await wait(300);
t = await text();
log("channel: unfollowed channel disappears from list, Canali button appears", !t.includes("Fulgor — Annunci") && t.includes("Canali"));
await page.getByRole("button", { name: "Canali", exact: true }).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
await wait(300);
await clickBtn("Canali");
await wait(400);
t = await text();
log("channel: Canali sheet shows the channel", t.includes("Fulgor — Annunci") && t.includes("Annunci ufficiali"));
await page.getByRole("button", { name: "Segui", exact: true }).last().click();
await wait(400);
t = await text();
log("channel: follow again brings it back to the list", t.includes("Fulgor — Annunci"));

// ============ 5. STICKER FULGOR ============
await openChat(/Sofia M\./);
await page.getByRole("button", { name: "emoji" }).click();
await wait(400);
await clickBtn("Sticker");
await wait(400);
t = await text();
log("stickers: Fulgor pack visible in the tray", t.includes("Fulgor"));
await page.locator('img[src*="/stickers/fulgor-bolt"]').first().click();
await wait(500);
const stickerInThread = await page.locator('img[src*="/stickers/fulgor-bolt"]').count();
log("stickers: Fulgor bolt sent and visible in the thread", stickerInThread >= 1, `imgs=${stickerInThread}`);
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await openChat(/Sofia M\./);
const stickerAfter = await page.locator('img[src*="/stickers/fulgor-bolt"]').count();
log("stickers: sent sticker persists after reload", stickerAfter >= 1, `imgs=${stickerAfter}`);

// ============ 6. STABLECOIN ============
await goWallet();
t = await text();
log(
  "stablecoins: seed balances in Wallet rows",
  /250\s*USDS/.test(t) && /150\s*USDe/.test(t) && /200\s*DAI/.test(t) && /100\s*RLUSD/.test(t) && /120\s*PYUSD/.test(t),
);
// Send 10 USDS
await clickBtn("Invia");
await wait(400);
await page.getByRole("button", { name: /Fulgor/ }).first().click();
await wait(400);
await page.getByRole("button", { name: /Sky Dollar/ }).first().click();
await wait(400);
for (const k of ["1", "0"]) await page.getByRole("button", { name: k, exact: true }).click();
await clickBtn("Invia");
await confirmBio("Face ID");
await wait(400);
t = await text();
log("stablecoins: 10 USDS payment posted", t.includes("10 USDS"));
await goWallet();
t = await text();
log("stablecoins: USDS balance exactly 240 after send", /240\s*USDS/.test(t));
// Payment request in DAI
await backToChats();
await clickBtn("Chat");
await wait(300);
await openChat(/Sofia M\./);
await clickBtn("Allega");
await wait(400);
await clickBtn("Richiedi");
await wait(400);
await page.locator('input[placeholder="0,00"]').fill("5");
await page.getByRole("button", { name: "DAI", exact: true }).click();
await wait(300);
await clickBtn("Invia richiesta");
await wait(500);
t = await text();
log("stablecoins: payment request in DAI shows 5 DAI", t.includes("5 DAI") && t.includes("Richiesta di pagamento"));
await page.reload({ waitUntil: "networkidle" });
await wait(800);
await goWallet();
t = await text();
log("stablecoins: USDS 240 persists after reload", /240\s*USDS/.test(t));

console.log("\n--- console errors ---");
console.log(JSON.stringify(consoleErrors, null, 2));
console.log("--- page errors ---");
console.log(JSON.stringify(pageErrors, null, 2));
console.log(`\nTOTAL: ${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();

// Group P tests: @menzioni, esporta chat, link chiamate, muto con durata, swipe-to-reply.
// One browser, fresh context per section.
import { chromium } from "playwright";
import { writeFileSync, readFileSync } from "node:fs";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

// Tiny 1x1 PNG for the view-once photo (export section).
writeFileSync(
  "/tmp/p-export-photo.png",
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
);


// Fixture CoinGecko per la sezione market (20 crypto, prezzi fissi).
const MARKET_COINS = [
  ["bitcoin", "Bitcoin", "btc", 67432.1, 2.34],
  ["ethereum", "Ethereum", "eth", 3521.55, -1.12],
  ["tether", "Tether", "usdt", 1, 0.01],
  ["binancecoin", "BNB", "bnb", 598.4, 0.87],
  ["solana", "Solana", "sol", 172.33, 4.56],
  ["ripple", "XRP", "xrp", 0.6234, -0.45],
  ["dogecoin", "Dogecoin", "doge", 0.1582, 3.21],
  ["cardano", "Cardano", "ada", 0.4512, -2.03],
  ["avalanche", "Avalanche", "avax", 36.78, 1.44],
  ["chainlink", "Chainlink", "link", 17.92, -0.88],
  ["polkadot", "Polkadot", "dot", 7.15, 0.32],
  ["tron", "TRON", "trx", 0.1187, 0.05],
  ["polygon", "Polygon", "matic", 0.7231, -1.77],
  ["litecoin", "Litecoin", "ltc", 84.2, 1.09],
  ["cosmos", "Cosmos", "atom", 9.41, -0.64],
  ["uniswap", "Uniswap", "uni", 11.28, 2.01],
  ["stellar", "Stellar", "xlm", 0.1123, -0.21],
  ["filecoin", "Filecoin", "fil", 5.67, 0.98],
  ["aptos", "Aptos", "apt", 8.93, -3.12],
  ["arbitrum", "Arbitrum", "arb", 1.24, 1.55],
].map(([id, name, symbol, price, change]) => ({
  id,
  name,
  symbol,
  image: `https://assets.coingecko.com/coins/images/${id}.png`,
  current_price: price,
  price_change_percentage_24h: change,
}));
const MARKET_COINS_JSON = JSON.stringify(MARKET_COINS);

const browser = await chromium.launch();

async function section(name, opts, fn) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  if (opts?.clipboard) await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  if (opts?.clock) await page.clock.install({ time: Date.now() });
  if (opts?.init) await opts.init(page);
  const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.getByText("FulgorChat").first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  try {
    await fn(page, text);
  } catch (e) {
    log(name + " section crashed", false, String(e).slice(0, 200));
  }
  await context.close();
}

await section("mention", {}, async (page, text) => {

const composer = () => page.getByPlaceholder("Messaggio");
const groupRow = () => page.getByRole("button", { name: /Team design/ }).first();
const backBtn = () => page.getByRole("button", { name: "Indietro" }).first();

// --- Gruppo: selettore @ ---
await groupRow().click();
await page.waitForTimeout(600);
await composer().fill("@");
await page.waitForTimeout(400);
let t = await text();
log("picker @ appears in group with members", t.includes("Menziona un membro") && t.includes("Sofia M.") && t.includes("Liam Carter") && t.includes("Guido"));

// Filtro mentre si scrive
await page.keyboard.type("sof");
await page.waitForTimeout(300);
t = await text();
const picker = page.locator("text=Menziona un membro").locator("xpath=ancestor::div[contains(@class,'absolute')][1]");
log("picker filters while typing", (await picker.innerText()).includes("Sofia M.") && !(await picker.innerText()).includes("Liam Carter"));

// Esc chiude il selettore
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
t = await text();
log("Esc closes the picker", !t.includes("Menziona un membro"));

// Si riapre digitando @ di nuovo, e la selezione inserisce @Nome + spazio
await composer().fill("@");
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Sofia M\./ }).last().click();
await page.waitForTimeout(300);
const draftVal = await composer().inputValue();
log("picking a member inserts @Nome + space", draftVal === "@Sofia M. ", draftVal);

// Invio: la menzione è evidenziata nella bolla
await page.keyboard.type("ciao");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
const hlSofia = page.locator("span.font-bold.text-accent", { hasText: "@Sofia M." });
log("mention highlighted in bubble (gold + bold)", (await hlSofia.count()) > 0);

// In lista: nessun badge @ (la menzione era Sofia, non me)
await backBtn().click();
await page.waitForTimeout(500);
const rowAfterSofia = groupRow();
log("no @ badge when mention is not me", (await rowAfterSofia.locator('[title="Ti ha menzionato"]').count()) === 0);

// Menzione a me stesso: selettore, invio, badge in lista
await groupRow().click();
await page.waitForTimeout(500);
await composer().fill("@gu");
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Guido/ }).last().click();
await page.waitForTimeout(300);
const draftMe = await composer().inputValue();
log("picking myself inserts @Guido + space", draftMe === "@Guido ", draftMe);
await page.keyboard.type("ok");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
const hlMe = page.locator("span.font-bold.text-accent", { hasText: "@Guido" });
log("mention to me highlighted in bubble", (await hlMe.count()) > 0);
await backBtn().click();
await page.waitForTimeout(500);
const rowAfterMe = groupRow();
log("@ badge in chat list when mention is me", (await rowAfterMe.locator('[title="Ti ha menzionato"]').count()) > 0);

// --- Chat 1:1: il @ non apre il selettore ---
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
await composer().fill("@");
await page.waitForTimeout(400);
t = await text();
log("no @ picker in 1:1 chat", !t.includes("Menziona un membro"));

// --- Persistenza dopo reload ---
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await groupRow().click();
await page.waitForTimeout(600);
const hlAfterReload = page.locator("span.font-bold.text-accent", { hasText: "@Guido" });
log("mention still highlighted after reload", (await hlAfterReload.count()) > 0);
const hlSofiaReload = page.locator("span.font-bold.text-accent", { hasText: "@Sofia M." });
log("earlier mention still highlighted after reload", (await hlSofiaReload.count()) > 0);

});

await section("export", {}, async (page, text) => {

// ---- 1:1 Sofia: send a fresh text message + a message to delete for everyone
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
await page.getByPlaceholder("Messaggio").fill("ciao export prova");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
let t = await text();
log("message sent", t.includes("ciao export prova"));

await page.getByPlaceholder("Messaggio").fill("da eliminare export");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
const delBubble = page.locator("text=da eliminare export").first();
const delBox = await delBubble.boundingBox();
await page.mouse.move(delBox.x + delBox.width / 2, delBox.y + delBox.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Elimina" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Elimina per tutti" }).click();
await page.waitForTimeout(500);
t = await text();
log("message deleted for everyone", !t.includes("da eliminare export"));

// ---- View-once photo: attach -> toggle view-once -> pick photo -> send from editor
await page.getByRole("button", { name: "Allega" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Visualizza una volta" }).click();
await page.waitForTimeout(300);
await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles("/tmp/p-export-photo.png");
await page.getByText("Strumenti").first().waitFor({ timeout: 5000 });
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Invia" }).last().click();
await page.waitForTimeout(800);
t = await text();
log("view-once photo sent", t.includes("Foto · visualizza una volta"));

// ---- Open Info, export, capture the download
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("info screen opens", t.includes("Info contatto"));
await page.getByRole("button", { name: "Esporta chat" }).scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await page.screenshot({ path: "screenshots/lotto4-02-export.png" });
const dlPromise = page.waitForEvent("download", { timeout: 10000 });
await page.getByRole("button", { name: "Esporta chat" }).click();
const dl = await dlPromise;
const fileName = dl.suggestedFilename();
await dl.saveAs("/tmp/p-export-sofia.txt");
const sofia = readFileSync("/tmp/p-export-sofia.txt", "utf8");
log("download filename is fulgorchat-sofia-m.txt", fileName === "fulgorchat-sofia-m.txt", fileName);
log("export header has chat name + export date", sofia.startsWith("Sofia M.") && /Esportata il \d{2}\/\d{2}\/\d{4}/.test(sofia), sofia.slice(0, 120));
log("export has senders + seed texts", sofia.includes("Sofia M.:") && sofia.includes("Tu:") && sofia.includes("Ehi! Sei online?") && sofia.includes("Ti ho appena mandato i contratti"), sofia.slice(0, 400));
log("export has fresh message with timestamp", /\[30\/12\/2026 \d{2}:\d{2}\] Tu: ciao export prova/.test(sofia) || /\[\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\] Tu: ciao export prova/.test(sofia), sofia.slice(0, 500));
log("export has payment line with amount", sofia.includes("Fulgor inviato: 250 FULGOR") && sofia.includes("$12.50"), sofia.slice(0, 500));
log("export marks deleted + view-once as unavailable", (sofia.match(/Messaggio non disponibile/g) || []).length >= 2, sofia.slice(0, 600));
log("export leaks no deleted text or view-once media", !sofia.includes("da eliminare export") && !sofia.includes("data:image") && !sofia.includes("blob:"), sofia.slice(0, 300));

// ---- Group: Team design info -> export (Info back -> thread, back again -> list)
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: /Team design/ }).first().click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: /Team design/ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("group info screen opens", t.includes("Info gruppo"));
const dlPromise2 = page.waitForEvent("download", { timeout: 10000 });
await page.getByRole("button", { name: "Esporta chat" }).click();
const dl2 = await dlPromise2;
const fileName2 = dl2.suggestedFilename();
await dl2.saveAs("/tmp/p-export-group.txt");
const group = readFileSync("/tmp/p-export-group.txt", "utf8");
log("group download filename", fileName2 === "fulgorchat-team-design.txt", fileName2);
log("group export has group name + senders + texts", group.startsWith("Team design") && group.includes("Team design:") && group.includes("Tu:"), group.slice(0, 400));

});

await section("calllink", { clipboard: true }, async (page, text) => {

// Open the Calls tab
await page.getByRole("button", { name: /Chiamate/ }).first().click();
await page.waitForTimeout(600);
let t = await text();
log("calls screen shows call links section", t.includes("Link per le chiamate"), t.slice(0, 200));
log("calls screen shows demo disclaimer", t.includes("Link demo"), t.slice(0, 300));
log("calls screen shows create link button", (await page.getByRole("button", { name: "Crea link per la chiamata" }).count()) > 0);

// Create a link
await page.getByRole("button", { name: "Crea link per la chiamata" }).click();
await page.waitForTimeout(500);
t = await text();
log("toast confirms link created", t.includes("Link per la chiamata creato"), t.slice(0, 200));
const linkMatch = t.match(/https:\/\/fulgor\.chat\/call\/[a-z0-9]{8}/);
log("created link appears in list with fulgor.chat/call format", Boolean(linkMatch), linkMatch ? linkMatch[0] : t.slice(0, 300));
const createdUrl = linkMatch ? linkMatch[0] : "";
log("link shows creator and time", /Creato da te · oggi \d{2}:\d{2}/.test(t), t.slice(0, 400));

// Copy the link
await page.getByRole("button", { name: "Copia link" }).first().click();
await page.waitForTimeout(500);
t = await text();
log("copy shows copied toast", t.includes("Link copiato"), t.slice(0, 200));
let clipboard = "";
try {
  clipboard = await page.evaluate(() => navigator.clipboard.readText());
} catch (e) {
  clipboard = `clipboard read failed: ${e.message}`;
}
log("clipboard holds the created link", clipboard === createdUrl, `clipboard=${clipboard} expected=${createdUrl}`);

// Screenshot: calls screen with a created link
await page.screenshot({ path: "screenshots/lotto4-03-calllink.png" });

// Persistence after reload
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Chiamate/ }).first().click();
await page.waitForTimeout(600);
t = await text();
log("link persists after reload", createdUrl !== "" && t.includes(createdUrl), t.slice(0, 300));

// Join the link: tapping it opens the simulated call screen
await page.getByRole("button", { name: createdUrl }).first().click();
await page.waitForTimeout(600);
t = await text();
log("tapping the link opens incoming simulated call", t.includes("Accetta") && t.includes("Rifiuta"), t.slice(0, 300));
await page.getByRole("button", { name: "Accetta" }).first().click();
await page.waitForTimeout(800);
t = await text();
log("accepting opens the simulated call screen", (await page.getByLabel("Termina").count()) > 0, t.slice(0, 200));
// End the call to clean up
await page.getByLabel("Termina").first().click();
await page.waitForTimeout(500);

});

await section("mute", { clock: true }, async (page, text) => {
const flags = async () => page.evaluate(() => JSON.parse(localStorage.getItem("fc-flags") || "{}"));
const muteIconInList = () =>
  page.evaluate(() => {
    const row = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Sofia M.") && b.querySelector("svg.lucide-bell-off"));
    return Boolean(row);
  });
const openInfo = async () => {
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file):
  // se la schermata Info è già aperta non fa nulla, altrimenti ci torna dalla lista.
  if ((await text()).includes("Info contatto")) return;
  const header = page.getByRole("button", { name: /Sofia M\./ }).first();
  try {
    await header.click({ timeout: 5000 });
  } catch {
    await page.getByRole("button", { name: "Chat", exact: true }).first().click().catch(() => {});
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /Sofia M\./ }).first().click();
  }
  await page.waitForTimeout(500);
  // Se siamo finiti nel thread (header con il nome), apriamo Info; se siamo già in Info, basta.
  if (!(await text()).includes("Info contatto")) {
    await page.getByRole("button", { name: /Sofia M\./ }).first().click();
    await page.waitForTimeout(500);
  }
};
const openMuteSheet = async () => {
  if (await page.getByRole("button", { name: "8 ore", exact: true }).count()) return; // foglio già aperto
  const row = page.getByRole("button", { name: /Silenzia notifiche/ }).first();
  try {
    await row.click({ timeout: 5000 });
  } catch {
    await openInfo();
    await page.getByRole("button", { name: /Silenzia notifiche/ }).first().click();
  }
  await page.waitForTimeout(400);
};
const backToChats = async () => {
  // Torna alla lista chat; tollera un reload HMR che ci ha già riportato alla lista.
  for (let i = 0; i < 2; i++) {
    const back = page.getByRole("button", { name: "Indietro" }).first();
    try {
      await back.click({ timeout: 3000 });
    } catch {
      break;
    }
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(300);
};

// 1. Info screen: the mute row opens a sheet with the three durations
await openInfo();
let t = await text();
log("info screen opens", t.includes("Info contatto") && t.includes("Silenzia notifiche"));
await openMuteSheet();
t = await text();
log(
  "mute sheet offers 8h / 1 week / Always",
  t.includes("8 ore") && t.includes("1 settimana") && t.includes("Sempre"),
  t.slice(0, 300),
);
log("sheet has no Unmute when not muted", !t.includes("Riattiva notifiche"));

// 2. Mute 8 hours: icon in chat list + flag with a future mutedUntil
await page.getByRole("button", { name: "8 ore", exact: true }).click();
await page.waitForTimeout(500);
let f = await flags();
const now = Date.now();
log(
  "8h mute persists mutedUntil ~8h ahead",
  typeof f.sofia?.mutedUntil === "number" && f.sofia.mutedUntil > now && f.sofia.mutedUntil <= now + 8 * 3600 * 1000 + 60000,
  JSON.stringify(f.sofia),
);
await backToChats();
log("mute icon shown in chat list", await muteIconInList());

// 3. Persistence after reload
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(1500);
log("mute icon still shown after reload", await muteIconInList(), (await text()).slice(0, 200));

// 4. Mute 1 week
await openInfo();
await openMuteSheet();
await page.getByRole("button", { name: "1 settimana", exact: true }).click();
await page.waitForTimeout(500);
f = await flags();
log(
  "1 week mute persists mutedUntil ~7d ahead",
  typeof f.sofia?.mutedUntil === "number" && f.sofia.mutedUntil > Date.now() + 6 * 24 * 3600 * 1000,
  JSON.stringify(f.sofia),
);

// 5. Mute forever (still on the Info screen from step 4)
await openMuteSheet();
t = await text();
log("sheet offers Unmute when muted", t.includes("Riattiva notifiche"));
await page.getByRole("button", { name: "Sempre", exact: true }).click();
await page.waitForTimeout(500);
f = await flags();
log("forever mute persists mutedUntil null", f.sofia?.mutedUntil === null && f.sofia?.mute === true, JSON.stringify(f.sofia));
await backToChats();
log("mute icon still shown for forever mute", await muteIconInList());

// 6. Unmute from the sheet (still on the Info screen from step 5)
await openMuteSheet();
await page.getByRole("button", { name: "Riattiva notifiche", exact: true }).click();
await page.waitForTimeout(500);
f = await flags();
log("unmute clears the flag", !f.sofia?.mute && f.sofia?.mutedUntil === undefined, JSON.stringify(f.sofia));
await backToChats();
log("mute icon gone after unmute", !(await muteIconInList()));

// 7. Expiry: mute 8h, fast-forward 9h -> the purge interval unmutes automatically
await openInfo();
await openMuteSheet();
await page.getByRole("button", { name: "8 ore", exact: true }).click();
await page.waitForTimeout(500);
await backToChats();
log("mute icon shown before expiry", await muteIconInList());
await page.clock.fastForward(9 * 3600 * 1000 + 31000);
await page.waitForTimeout(800);
f = await flags();
log("8h mute auto-expires after 9h", !f.sofia?.mute && f.sofia?.mutedUntil === undefined, JSON.stringify(f.sofia));
log("mute icon gone after expiry", !(await muteIconInList()));

await page.clock.resume().catch(() => {});
});

await section("swipe", {}, async (page, text) => {
// --- Swipe-right-to-reply (gesto WhatsApp) ---
async function longPress(loc) {
  const box = await loc.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await page.waitForTimeout(400);
}
async function swipeRight(loc, px = 90) {
  // Parti dal bordo sinistro della riga del messaggio (la riga è larga tutto
  // lo schermo): così il trascinamento resta dentro la viewport anche per i
  // messaggi propri, che stanno a destra.
  const row = loc.locator("xpath=ancestor::div[@id][starts-with(@id, 'msg-')][1]");
  const box = await row.boundingBox();
  const startX = box.x + 12;
  const cy = box.y + box.height / 2;
  await page.mouse.move(startX, cy);
  await page.mouse.down();
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(startX + (px * i) / steps, cy);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
}
async function send(msg) {
  await page.getByPlaceholder("Messaggio").fill(msg);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
}

await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);

// 1. Il menu long-press NON ha più la voce "Rispondi"
const seed = page.locator("text=Ti ho appena mandato i contratti").first();
await seed.scrollIntoViewIfNeeded();
await longPress(seed);
log("long-press menu has no Rispondi voice", (await page.locator("button", { hasText: "Rispondi" }).count()) === 0);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
// chiudi il menu toccando un punto neutro della conversazione se ancora aperto
const menuStill = await page.locator("button", { hasText: "Inoltra" }).count();
if (menuStill > 0) {
  await page.mouse.click(195, 120);
  await page.waitForTimeout(300);
}

// 2. Swipe lungo su un messaggio ricevuto apre la bozza di citazione
await swipeRight(seed, 90);
let t = await text();
log("long swipe opens quote draft (Sofia M. + snippet)", t.includes("Sofia M.") && t.includes("contratti"), t.slice(0, 200));
await page.getByRole("button", { name: "Chiudi" }).last().click();
await page.waitForTimeout(400);
log("X cancels the swipe reply draft", (await page.locator("text=Ti ho appena mandato i contratti").count()) === 1);

// 3. Swipe corto: niente bozza, la bolla torna indietro
await swipeRight(seed, 30);
t = await text();
log("short swipe does not open quote draft", (await page.locator("text=Ti ho appena mandato i contratti").count()) === 1 && !t.includes("Sofia M.\ncontratti"));

// 4. Swipe su un messaggio di pagamento
const pay = page.locator("text=250 FULGOR").first();
await pay.scrollIntoViewIfNeeded();
await swipeRight(pay, 90);
t = await text();
log("swipe on payment message opens quote draft", t.includes("FULGOR"), t.slice(0, 200));
await page.getByRole("button", { name: "Chiudi" }).last().click();
await page.waitForTimeout(400);

// 5. Swipe su un proprio messaggio e invio con citazione
await send("ciao swipe");
const mine = page.locator("text=ciao swipe").first();
await mine.scrollIntoViewIfNeeded();
await swipeRight(mine, 90);
t = await text();
log("swipe on own message opens quote draft (Tu)", t.includes("Tu") && t.includes("ciao swipe"), t.slice(-200));
await send("risposta via swipe");
await page.waitForTimeout(400);
const quoteBtn = page.locator("button", { hasText: "ciao swipe" });
log("sent bubble shows quote block after swipe reply", (await quoteBtn.count()) === 1 && (await quoteBtn.first().innerText()).includes("Tu"));
});

await section("gift", { init: async (page) => {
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
} }, async (page, text) => {
const COIN = 100_000_000;
const consoleErrors = [];
const pageErrors = [];
page.on("console", (m) => {
  if (m.type() === "error" && !/ERR_TUNNEL_CONNECTION_FAILED|grok\.com|fonts\.g/.test(m.text())) consoleErrors.push(m.text());
});
page.on("pageerror", (e) => pageErrors.push(String(e)));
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
});

await section("qr", { init: async (page) => {
// Same WebAuthn stub as wallet-test.mjs: headless Chromium cannot complete a
// userVerification-required ceremony, so stub create/get and assert the app
// asks for UV required. The real ceremony runs on the phone's biometrics.
await page.addInitScript(() => {
  window.__bioCalls = [];
  window.__bioFakeCred = { id: "stub-cred", rawId: new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2]).buffer, type: "public-key" };
  try {
    Object.defineProperty(navigator.credentials, "create", {
      value: async (opts) => {
        window.__bioCalls.push({ op: "create", uv: opts?.publicKey?.authenticatorSelection?.userVerification, rp: opts?.publicKey?.rp?.name });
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
const failedRequests = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => pageErrors.push(String(e)));
page.on("requestfailed", (r) => failedRequests.push(`${r.url()} :: ${r.failure()?.errorText}`));
page.on("response", (r) => {
  if (r.status() >= 400) failedRequests.push(`${r.url()} :: HTTP ${r.status()}`);
});
} }, async (page, text) => {
const balanceOf = async () => {
  const t = await text();
  const m = t.match(/Saldo disponibile\s*([\d.,]+)\s*FULGOR/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
};
const clickBtn = async (name, exact = true) => {
  await page.getByRole("button", { name, exact }).first().click();
};
const approx = (a, b) => a !== null && b !== null && Math.abs(a - b) < 0.00000001;
const goWallet = async () => {
  const back = page.getByRole("button", { name: "Indietro" }).first();
  if (await back.count()) await back.click().catch(() => {});
  await page.waitForTimeout(300);
  await clickBtn("Wallet");
  await page.waitForTimeout(500);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForTimeout(1000);
log("app renders chats", (await text()).includes("FulgorChat"));
log("webauthn stub installed", (await page.evaluate(() => window.__bioStubError)) === undefined);

await goWallet();
const bal0 = await balanceOf();
log("wallet shows balance 1250 FULGOR", approx(bal0, 1250), `balance=${bal0}`);
let t = await text();
log("wallet shows both QR entries", t.includes("Mostra QR per ricevere") && t.includes("Inquadra per pagare"));

// --- (a) Show QR to receive ---
await clickBtn("Mostra QR per ricevere");
await page.waitForTimeout(900);
t = await text();
const addrMatch = t.match(/tful1[0-9a-f]{44}/);
log("show QR: key-derived tful1 address visible", !!addrMatch, addrMatch ? addrMatch[0] : "");
log("show QR: canvas QR drawn", (await page.locator("canvas").count()) > 0);
log("show QR: optional amount field shown", t.includes("Importo (facoltativo)"));
// Set an amount: the QR payload then becomes a fulgor://pay URI.
await page.locator("#qr-show-amount").fill("25");
await page.waitForTimeout(600);
const qrPayload = await page.evaluate(() => {
  const c = document.querySelector("canvas");
  return c ? c.toDataURL().length : 0;
});
log("show QR: QR redraws with amount set", qrPayload > 1000, `dataUrlLen=${qrPayload}`);
await page.screenshot({ path: "screenshots/lotto4-07-qr.png" });
await clickBtn("Indietro");
await page.waitForTimeout(400);
t = await text();
log("show QR: sheet closes back to wallet", t.includes("Saldo disponibile"));

// --- (b) Scan to pay: screen opens, honest no-camera note ---
await clickBtn("Inquadra per pagare");
await page.waitForTimeout(900);
t = await text();
log("scan screen opens with hint + demo note", t.includes("Inquadra il QR") && t.includes("scansione è simulata"), t.slice(0, 300));
log("scan screen shows no-camera state in headless", t.includes("Fotocamera non disponibile"));
log("scan screen offers simulate + paste", t.includes("Simula scansione") && t.includes("incolla il contenuto di un QR"));

// --- (c) Invalid QR via paste shows an honest error ---
await page.locator("#qr-paste").fill("https://example.com/not-a-fulgor-qr");
await clickBtn("Verifica codice");
await page.waitForTimeout(400);
t = await text();
log("invalid QR (paste): honest error shown", t.includes("QR non valido"));
log("invalid QR: still on scan screen", t.includes("Simula scansione"));

// --- (d) Simulated scan -> confirm sheet -> bio -> exact debit ---
await clickBtn("Simula scansione");
await page.waitForTimeout(600);
t = await text();
log("simulated scan: confirm sheet shows demo address + 10 FULGOR", t.includes("Conferma pagamento") && /10\s*FULGOR/.test(t) && t.includes("tful1deadbeef"), t.slice(0, 300));
await clickBtn("Conferma e paga");
await page.waitForTimeout(500);
const bioShown = (await page.getByText("Conferma biometrica").count()) > 0;
log("confirm: biometric sheet opens", bioShown);
if (bioShown) {
  await clickBtn("Face ID");
  await page.waitForTimeout(1200);
}
t = await text();
log("confirm: toast Invio confermato", t.includes("Invio confermato"));
const bioCalls = await page.evaluate(() => window.__bioCalls);
log(
  "biometric: QR pay goes through real bioVerify (UV required)",
  bioCalls.some((c) => (c.op === "create" || c.op === "get") && c.uv === "required"),
  JSON.stringify(bioCalls),
);
await goWallet();
const bal1 = await balanceOf();
log("balance after QR pay of 10 is exactly 1240", approx(bal1, 1240), `balance=${bal1}`);

// --- (e) Plain-address QR (no amount): confirm sheet asks for the amount ---
await clickBtn("Inquadra per pagare");
await page.waitForTimeout(700);
const myAddr = addrMatch ? addrMatch[0] : "tful1deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdead";
await page.locator("#qr-paste").fill(myAddr);
await clickBtn("Verifica codice");
await page.waitForTimeout(500);
t = await text();
log("plain-address QR: confirm sheet asks for amount", t.includes("Conferma pagamento") && t.includes("Importo (facoltativo)"));
await page.locator("#qr-confirm-amount").fill("5");
await clickBtn("Conferma e paga");
await page.waitForTimeout(500);
if ((await page.getByText("Conferma biometrica").count()) > 0) {
  await clickBtn("Face ID");
  await page.waitForTimeout(1200);
}
await goWallet();
const bal2 = await balanceOf();
log("plain-address QR pay of 5 debits exactly", approx(bal2, 1235), `balance=${bal2}`);

// --- (f) Over-limit QR pay is blocked before biometrics ---
await clickBtn("Inquadra per pagare");
await page.waitForTimeout(700);
await page.locator("#qr-paste").fill(`fulgor://pay?addr=${myAddr}&amount=600&coin=FULGOR`);
await clickBtn("Verifica codice");
await page.waitForTimeout(500);
t = await text();
log("over-limit QR (600): confirm sheet shows limit warning", t.includes("Massimo 500 per invio"));
log("over-limit QR: pay button disabled", (await page.getByRole("button", { name: "Conferma e paga" }).isDisabled().catch(() => false)));
await clickBtn("Annulla");
await page.waitForTimeout(300);
});

await section("scheduled", { clock: true }, async (page, text) => {
const scheduled = async () => page.evaluate(() => JSON.parse(localStorage.getItem("fc-scheduled") || "[]"));
const composer = () => page.getByPlaceholder("Messaggio");

const openThread = async () => {
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file).
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await composer().count()) return;
    try {
      await page.getByRole("button", { name: /Sofia M\./ }).first().click({ timeout: 5000 });
    } catch {
      /* riprova */
    }
    try {
      await composer().waitFor({ timeout: 5000 });
      await page.waitForTimeout(400);
      return;
    } catch {
      /* riprova */
    }
  }
  throw new Error("thread Sofia non aperto dopo 3 tentativi");
};

const longPressSend = async () => {
  const btn = page.getByRole("button", { name: "Invia", exact: true });
  const box = await btn.boundingBox();
  if (!box) return false;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.clock.fastForward(600); // il timer long-press (500 ms) usa il clock finto
  await page.mouse.up();
  await page.waitForTimeout(400);
  return (await text()).includes("Invia senza notifica");
};

const plusOneMin = () =>
  page.evaluate(() => {
    const d = new Date(Date.now() + 60000);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  });

const scheduleCurrentDraft = async () => {
  // Apre il foglio opzioni (ritenta una volta se un reload HMR ha perso la bozza).
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await longPressSend()) break;
    await page.waitForTimeout(300);
  }
  await page.getByRole("button", { name: "Programma messaggio", exact: true }).click();
  await page.waitForTimeout(400);
  const at = await plusOneMin();
  await page.locator('input[type="datetime-local"]').fill(at);
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Programma", exact: true }).click();
  await page.waitForTimeout(500);
};

const openScheduledView = async () => {
  await page.getByRole("button", { name: "Messaggi programmati", exact: true }).click();
  await page.waitForTimeout(500);
};
const closeOverlay = async () => {
  await page.mouse.click(195, 100); // tocco sul backdrop sopra il foglio
  await page.waitForTimeout(400);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await openThread();

// 1. Long-press Invia apre il foglio con le opzioni
await composer().fill("Programmato alfa 4821");
let opened = await longPressSend();
log("long-press Invia apre il foglio opzioni", opened && (await text()).includes("Programma messaggio"));
await page.getByRole("button", { name: "Programma messaggio", exact: true }).click();
await page.waitForTimeout(400);
let t = await text();
log("foglio programma mostra data/ora", t.includes("Scegli data e ora") && (await page.locator('input[type="datetime-local"]').count()) === 1);
await page.screenshot({ path: "screenshots/lotto4-08-scheduled.png" });

// 2. Programma a +1 minuto: non in chat, in coda
const atStr = await plusOneMin();
await page.locator('input[type="datetime-local"]').fill(atStr);
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Programma", exact: true }).click();
await page.waitForTimeout(500);
t = await text();
log("dopo la conferma il composer si svuota", (await composer().inputValue()) === "");
log("messaggio programmato NON in chat", !t.includes("Programmato alfa 4821"));
let list = await scheduled();
log(
  "messaggio in coda fc-scheduled con at ~+1min",
  list.length === 1 && list[0].text === "Programmato alfa 4821" && list[0].chatId === "sofia" && list[0].at > Date.now() && list[0].at <= Date.now() + 120000,
  JSON.stringify(list[0]),
);

// 3. Vista Messaggi programmati lo elenca
await openScheduledView();
t = await text();
log("vista programmati elenca il messaggio", t.includes("Messaggi programmati") && t.includes("Programmato alfa 4821"));
await closeOverlay();

// 4. Avanti di 61s: il purge lo consegna in chat
await page.clock.fastForward(61000);
await page.waitForTimeout(800);
t = await text();
log("dopo 61s il messaggio compare in chat", t.includes("Programmato alfa 4821"));
list = await scheduled();
log("coda svuotata dopo la consegna", list.length === 0, JSON.stringify(list));

// 5. Annulla ne elimina uno dalla coda
await composer().fill("Programmato beta 7390");
await scheduleCurrentDraft();
list = await scheduled();
log("secondo messaggio in coda", list.length === 1 && list[0].text === "Programmato beta 7390", JSON.stringify(list[0]));
await openScheduledView();
await page.getByRole("button", { name: "Annulla", exact: true }).click();
await page.waitForTimeout(500);
list = await scheduled();
log("Annulla lo elimina dalla coda", list.length === 0, JSON.stringify(list));
t = await text();
log("dopo Annulla non è più nella vista", !t.includes("Programmato beta 7390"));
await closeOverlay();

// 6. Persistenza dopo reload
await composer().fill("Programmato gamma 1156");
await scheduleCurrentDraft();
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(1200);
list = await scheduled();
log("coda persiste dopo reload", list.length === 1 && list[0].text === "Programmato gamma 1156", JSON.stringify(list));
await openThread();
await openScheduledView();
t = await text();
log("vista programmati dopo reload lo elenca", t.includes("Programmato gamma 1156"));
});

await section("silent", {}, async (page, text) => {
const composer = () => page.getByPlaceholder("Messaggio");
const sofiaMsgs = async () =>
  page.evaluate(() => {
    const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
    const c = chats.find((x) => x.id === "sofia");
    return c ? c.messages : [];
  });

const openThread = async () => {
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file).
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await composer().count()) return;
    try {
      await page.getByRole("button", { name: /Sofia M\./ }).first().click({ timeout: 5000 });
    } catch {
      /* riprova */
    }
    try {
      await composer().waitFor({ timeout: 5000 });
      await page.waitForTimeout(400);
      return;
    } catch {
      /* riprova */
    }
  }
  throw new Error("thread Sofia non aperto dopo 3 tentativi");
};

const longPressSend = async () => {
  const btn = page.getByRole("button", { name: "Invia", exact: true });
  const box = await btn.boundingBox();
  if (!box) return false;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650); // timer long-press 500 ms (orologio reale qui)
  await page.mouse.up();
  await page.waitForTimeout(400);
  return (await text()).includes("Invia senza notifica");
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await openThread();

// 1. Long-press Invia apre il foglio con l'opzione silenziosa
await composer().fill("Silenzioso delta 9024");
let opened = await longPressSend();
let t = await text();
log("long-press Invia apre il foglio opzioni", opened, t.slice(0, 300));
log("foglio mostra la riga esplicativa sul silenzioso", t.includes("senza notifica né suono"));
await page.screenshot({ path: "screenshots/lotto4-10-silent.png" });

// 2. Invia senza notifica: messaggio in chat con silent: true
await page.getByRole("button", { name: "Invia senza notifica", exact: true }).click();
await page.waitForTimeout(600);
t = await text();
log("messaggio silenzioso inviato in chat", t.includes("Silenzioso delta 9024"));
let msgs = await sofiaMsgs();
const silentMsg = msgs.find((m) => m.text === "Silenzioso delta 9024");
log("flag silent: true in fc-chats", silentMsg?.silent === true, JSON.stringify(silentMsg));

// 3. Invio normale (tap): nessun flag silent
await composer().fill("Normale epsilon 3371");
await page.getByRole("button", { name: "Invia", exact: true }).click();
await page.waitForTimeout(600);
t = await text();
log("messaggio normale inviato in chat", t.includes("Normale epsilon 3371"));
msgs = await sofiaMsgs();
const normalMsg = msgs.find((m) => m.text === "Normale epsilon 3371");
log("invio normale senza flag silent", normalMsg !== undefined && normalMsg.silent === undefined, JSON.stringify(normalMsg));

// 4. Il tap normale non apre il foglio
await composer().fill("Tap zeta 5588");
await page.getByRole("button", { name: "Invia", exact: true }).click();
await page.waitForTimeout(500);
t = await text();
log("tap breve invia senza aprire il foglio", t.includes("Tap zeta 5588") && !t.includes("Opzioni di invio"));
});

await section("saved", {}, async (page, text) => {
const sleep = (ms) => page.waitForTimeout(ms);
const composerVisible = async () => (await page.getByPlaceholder("Messaggio").count()) > 0;

// Click nativo sulla riga chat (il click sintetico via mouse può perdersi se un
// reload HMR avviene nel frattempo; il click DOM è istantaneo).
const clickChatRow = (name) =>
  page.evaluate((n) => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.includes(n));
    if (!b) return false;
    b.click();
    return true;
  }, name);

const openChat = async (name) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    await clickChatRow(name);
    await sleep(600);
    if (await composerVisible()) return true;
    await sleep(700);
  }
  return false;
};

const backToList = async () => {
  for (let i = 0; i < 3; i++) {
    if (!(await composerVisible())) return;
    await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === "Indietro");
      b?.click();
    });
    await sleep(500);
  }
};

const sendMessage = async (msg, chatName) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (!(await composerVisible())) await openChat(chatName);
      const box = page.getByPlaceholder("Messaggio").first();
      await box.click({ timeout: 8000 });
      await box.fill(msg);
      // Invio con Enter (enterSends è il default); fallback sul pulsante
      // Invia del composer (l'ultimo dei pulsanti "Invia" presenti nel DOM).
      await box.press("Enter");
      await sleep(500);
      if ((await text()).includes(msg)) return true;
      await page.getByRole("button", { name: "Invia" }).last().click({ timeout: 8000 });
      await sleep(500);
      if ((await text()).includes(msg)) return true;
    } catch {
      /* reload HMR nel frattempo: riprova */
    }
    await sleep(700);
  }
  return false;
};

const longPressSave = async (msg, chatName) => {
  // Long-press sul messaggio finché non compare il pulsante di salvataggio.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!(await composerVisible())) await openChat(chatName);
    const el = page.getByText(msg).first();
    try {
      await el.scrollIntoViewIfNeeded({ timeout: 8000 });
      const box = await el.boundingBox();
      if (!box) continue;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await sleep(650);
      await page.mouse.up();
      await sleep(400);
    } catch {
      await sleep(500);
      continue;
    }
    if ((await page.getByRole("button", { name: "Salva nei messaggi salvati" }).count()) > 0) return true;
    await sleep(500);
  }
  return false;
};

try {
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(1200);

  // 1. "Messaggi salvati" in cima alla lista chat.
  const body1 = await text();
  const idxSaved = body1.indexOf("Messaggi salvati");
  const idxSofia = body1.indexOf("Sofia M.");
  log("saved-chat in cima alla lista", idxSaved >= 0 && idxSofia > 0 && idxSaved < idxSofia, `saved@${idxSaved} sofia@${idxSofia}`);

  // 2. Si apre come una chat normale: si scrive un appunto, persiste dopo reload.
  const opened = await openChat("Messaggi salvati");
  log("apre il thread Messaggi salvati", opened);
  const sent = await sendMessage("Appunto di prova salvato", "Messaggi salvati");
  log("appunto inviato nel thread", sent);
  await page.reload();
  await page.waitForTimeout(1000);
  await openChat("Messaggi salvati");
  const t2b = await text();
  log("appunto persiste dopo reload", t2b.includes("Appunto di prova salvato"));

  // 3. Long-press in un'altra chat -> "Salva nei messaggi salvati" + toast.
  await backToList();
  await openChat("Sofia M.");
  const sent2 = await sendMessage("Messaggio da salvare 456", "Sofia M.");
  log("messaggio di prova inviato a Sofia", sent2);
  const menuOpened = await longPressSave("Messaggio da salvare 456", "Sofia M.");
  log("long-press apre il menu con Salva nei messaggi salvati", menuOpened);
  if (menuOpened) {
    await page.getByRole("button", { name: "Salva nei messaggi salvati" }).first().click();
    await sleep(300);
    const toast = await text();
    log("toast di conferma salvataggio", toast.includes("Messaggio salvato nei Messaggi salvati"));
  } else {
    log("toast di conferma salvataggio", false, "pulsante Salva non trovato");
  }

  // 4. Il messaggio compare nei Messaggi salvati...
  await backToList();
  await openChat("Messaggi salvati");
  const t4 = await text();
  log("messaggio salvato presente nei Messaggi salvati", t4.includes("Messaggio da salvare 456"));
  // ...e resta anche nell'originale.
  await backToList();
  await openChat("Sofia M.");
  const t5 = await text();
  log("messaggio originale resta in Sofia", t5.includes("Messaggio da salvare 456"));

  // Screenshot: lista chat con "Messaggi salvati" in cima.
  await backToList();
  await sleep(500);
  await page.screenshot({ path: "screenshots/lotto4-09-saved.png" });
} catch (err) {
  log("test crashato", false, String(err));
}
});

await section("pinned", {}, async (page, text) => {
const chats = async () => page.evaluate(() => JSON.parse(localStorage.getItem("fc-chats") || "[]"));
const sofia = async () => (await chats()).find((c) => c.id === "sofia");
const pinnedIds = async () => (await sofia())?.pinned ?? [];
const msgId = async (txt) => (await sofia())?.messages.find((m) => m.text === txt)?.id;
const bar = () => page.locator('[aria-label="Messaggi fissati"]');
const barText = async () => ((await bar().innerText().catch(() => "")) || "").replace(/\s+/g, " ");

const openSofia = async () => {
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file).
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
const sendMsg = async (txt) => {
  await openSofia();
  await page.getByPlaceholder("Messaggio").fill(txt);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
};
const longPressMsg = async (txt) => {
  // Riprova se il menu non si apre (reload HMR di un altro agente durante la pressione).
  for (let i = 0; i < 3; i++) {
    await openSofia();
    const id = await msgId(txt);
    const bubble = page.locator(`#msg-${id}`);
    await bubble.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const box = await bubble.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await page.waitForTimeout(400);
    if (
      (await page.getByRole("button", { name: "Fissa", exact: true }).count()) > 0 ||
      (await page.getByRole("button", { name: "Rimuovi dai fissati", exact: true }).count()) > 0
    )
      return true;
  }
  return false;
};
const pinMsg = async (txt) => {
  if (!(await longPressMsg(txt))) throw new Error(`menu long-press non aperto per ${txt}`);
  await page.getByRole("button", { name: "Fissa", exact: true }).click();
  await page.waitForTimeout(500);
};
const hasFlash = async (txt) => {
  const id = await msgId(txt);
  return page.evaluate((mid) => {
    const el = document.getElementById(`msg-${mid}`);
    return Boolean(el) && el.className.includes("ring-2");
  }, id);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// 1. Open Sofia thread and send 4 distinct messages
await openSofia();
for (const txt of ["pin uno", "pin due", "pin tre", "pin quattro"]) await sendMsg(txt);
let t = await text();
log("4 test messages sent", ["pin uno", "pin due", "pin tre", "pin quattro"].every((s) => t.includes(s)));

// 2. Long-press -> "Fissa": the pinned bar appears with the message
await longPressMsg("pin uno");
log("long-press menu shows Fissa", (await page.getByRole("button", { name: "Fissa", exact: true }).count()) > 0);
await page.getByRole("button", { name: "Fissa", exact: true }).click();
await page.waitForTimeout(500);
log("pinned bar shows after pin", (await bar().count()) > 0 && (await barText()).includes("pin uno"), await barText());
log("pinned persists in fc-chats", (await pinnedIds()).length === 1, JSON.stringify(await pinnedIds()));

// 3. Tap the pinned item in the bar -> jumps to the message (gold ring flash)
await bar().locator("button", { hasText: "pin uno" }).first().click();
await page.waitForTimeout(400);
log("tap on pinned bar jumps to message (ring flash)", await hasFlash("pin uno"));

// 4. Pin two more -> bar shows 3 pinned
for (const txt of ["pin due", "pin tre"]) await pinMsg(txt);
let bt = await barText();
log("bar shows 3 pinned messages", (await pinnedIds()).length === 3 && ["pin uno", "pin due", "pin tre"].every((s) => bt.includes(s)), bt);

// 5. Pinning a 4th shows the limit toast and stays at 3
await longPressMsg("pin quattro");
await page.getByRole("button", { name: "Fissa", exact: true }).click();
await page.waitForTimeout(300);
t = await text();
log("4th pin shows limit toast", t.includes("Puoi fissare al massimo 3 messaggi"), t.slice(0, 300));
log("still 3 pinned after 4th attempt", (await pinnedIds()).length === 3);

// 6. Long-press a pinned message -> menu offers "Rimuovi dai fissati"
await longPressMsg("pin due");
const dueId = await msgId("pin due");
log(
  "pinned message menu shows Rimuovi dai fissati",
  (await page.locator(`#msg-${dueId}`).getByRole("button", { name: "Rimuovi dai fissati", exact: true }).count()) > 0,
);
await page.locator(`#msg-${dueId}`).getByRole("button", { name: "Rimuovi dai fissati", exact: true }).click();
await page.waitForTimeout(500);
log("unpin from menu removes from bar", (await pinnedIds()).length === 2 && !(await barText()).includes("pin due"), await barText());
// 7. Unpin from the bar X
await bar().getByRole("button", { name: "Rimuovi dai fissati", exact: true }).first().click();
await page.waitForTimeout(500);
log("unpin from bar X removes it", (await pinnedIds()).length === 1 && !(await barText()).includes("pin uno"), await barText());

// 8. Persistence after reload: re-pin one more, reload, bar still shows both
await longPressMsg("pin uno");
await page.getByRole("button", { name: "Fissa", exact: true }).click();
await page.waitForTimeout(500);
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await openSofia();
await page.waitForTimeout(500);
log(
  "pinned bar persists after reload",
  (await pinnedIds()).length === 2 && (await barText()).includes("pin uno") && (await barText()).includes("pin tre"),
  await barText(),
);
});

await section("videomsg", {}, async (page, text) => {
const bubble = () => page.locator('[data-videomsg="true"]').last();
const bubbleInfo = () =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll('[data-videomsg="true"]')].pop();
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const video = el.querySelector("video");
    return {
      borderRadius: cs.borderRadius,
      width: Math.round(r.width),
      height: Math.round(r.height),
      hasVideo: Boolean(video),
      src: video?.currentSrc ?? "",
      paused: video ? video.paused : null,
      readyState: video ? video.readyState : null,
    };
  });
const inThread = async () => (await page.getByPlaceholder(/Messaggio/).count()) > 0;
const openThread = async () => {
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file).
  for (let i = 0; i < 3; i++) {
    if (await inThread()) return true;
    if ((await text()).includes("Registra un video messaggio")) return true; // registratore già aperto
    // Se siamo nella schermata Info, il pulsante "Messaggio" porta nel thread.
    const toThread = page.getByRole("button", { name: "Messaggio", exact: true }).first();
    if (await toThread.count()) {
      await toThread.click().catch(() => {});
      await page.waitForTimeout(500);
      continue;
    }
    const row = page.getByRole("button", { name: /Sofia M\./ }).first();
    try {
      await row.click({ timeout: 4000 });
    } catch {
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(500);
  }
  return await inThread();
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

const openRecorder = async () => {
  // Il videomessaggio tondo si apre dalla tendina allegati (+): tile
  // "Video messaggio". Il pulsante video basso non esiste più.
  const openViaAttach = async () => {
    // La bolla videomessaggio tonda in chat è un <button> con lo stesso nome
    // accessibile ("Video messaggio"): il selettore va limitato alla tendina
    // allegati, altrimenti dopo il primo invio si clicca la bolla (play/pausa)
    // invece del tile e il registratore non si apre. Il foglio esiste nel DOM
    // solo quando è aperto, quindi la sua presenza dice se è aperto o chiuso.
    const sheet = page.locator("div.shrink-0.grid-cols-4");
    const tile = sheet.getByRole("button", { name: "Video messaggio", exact: true });
    if ((await sheet.count()) === 0) {
      // "Allega" è un toggle: si clicca solo se il foglio è chiuso.
      await page.getByRole("button", { name: "Allega", exact: true }).click();
      try {
        await tile.waitFor({ state: "attached", timeout: 5000 });
      } catch {
        return false;
      }
    }
    await tile.first().click();
    await page.waitForTimeout(800);
    return (await text()).includes("Registra un video messaggio");
  };
  // Resiliente a un reload HMR a metà test (altri agenti toccano gli stessi file):
  // se la pagina torna alla lista, rientra nel thread e riprova.
  for (let i = 0; i < 3; i++) {
    if ((await text()).includes("Registra un video messaggio")) return true;
    await openThread();
    try {
      if (await openViaAttach()) return true;
    } catch {
      await page.waitForTimeout(500);
      continue;
    }
    await page.waitForTimeout(800);
  }
  return (await text()).includes("Registra un video messaggio");
};

// 1. Il thread si apre e la testata ha il pulsante video accanto alla cornetta
log("thread Sofia si apre", await openThread(), (await text()).slice(0, 200));
log(
  "pulsante video in testata (Videochiamata)",
  (await page.getByRole("button", { name: "Videochiamata", exact: true }).count()) >= 1,
);

// 2. Il registratore si apre con nota onesta (demo senza fotocamera)
log("registratore video si apre", await openRecorder(), (await text()).slice(0, 300));
let t = await text();
log(
  "nota onesta: registrazione vera con fotocamera, simulata senza",
  t.includes("La registrazione vera usa la fotocamera") && t.includes("simulata"),
  t.slice(0, 400),
);
log("pulsante Simula registrazione presente", t.includes("Simula registrazione"));

// 3. Simula registrazione -> in chat compare la bolla tonda con il video
await page.getByRole("button", { name: "Simula registrazione", exact: true }).click();
await page.waitForTimeout(1200);
await bubble().scrollIntoViewIfNeeded().catch(() => {});
let info = await bubbleInfo();
log("bolla videomsg presente dopo l'invio", info !== null, JSON.stringify(info));
log(
  "bolla circolare (176x176, border-radius 50%)",
  info !== null && info.width === 176 && info.height === 176 && (info.borderRadius === "50%" || info.borderRadius === "88px"),
  JSON.stringify(info),
);
log(
  "bolla contiene il video demo",
  info !== null && info.hasVideo && info.src.includes("cat.mp4"),
  JSON.stringify(info),
);

// 4. Tap = play/pausa
await bubble().click();
await page.waitForTimeout(800);
info = await bubbleInfo();
log("tap 1: il video parte", info !== null && info.paused === false, JSON.stringify(info));
await bubble().click();
await page.waitForTimeout(400);
info = await bubbleInfo();
log("tap 2: il video si mette in pausa", info !== null && info.paused === true, JSON.stringify(info));

// 5. Screenshot della bolla tonda in chat
await bubble().scrollIntoViewIfNeeded().catch(() => {});
await page.waitForTimeout(400);
await page.screenshot({ path: "screenshots/lotto4-12-videomsg.png" });
log("screenshot salvato", true);

// 6. Persistenza dopo reload: la bolla c'è ancora (il clip demo è un asset,
// quindi l'URL sopravvive al salvataggio di fc-chats)
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(1000);
await openThread();
await page.waitForTimeout(800);
await bubble().scrollIntoViewIfNeeded().catch(() => {});
info = await bubbleInfo();
log("bolla videomsg presente dopo reload", info !== null, JSON.stringify(info));
log(
  "bolla ancora circolare dopo reload",
  info !== null && info.width === info.height && info.width > 0 && (info.borderRadius === "50%" || info.borderRadius === "88px"),
  JSON.stringify(info),
);
log(
  "video ancora riproducibile dopo reload",
  info !== null && info.hasVideo && info.src.includes("cat.mp4"),
  JSON.stringify(info),
);

// 7. Una sola icona video: in testata, accanto alla cornetta (chiamata
// vocale); il composer non ha più il pulsante video. Il tap in testata
// apre la videochiamata; il videomessaggio tondo resta nella tendina
// allegati (+).
await page.screenshot({ path: "screenshots/lotto4-18-video.png" });
log("screenshot lotto4-18-video.png (icona video in testata)", true);
const videoBtns = page.getByRole("button", { name: "Videochiamata", exact: true });
log("una sola icona video (quella in testata)", (await videoBtns.count()) === 1);
log("testata con chiamata vocale e video", (await page.getByRole("button", { name: "Chiamata", exact: true }).count()) >= 1);
// Tocco sul pulsante in testata -> schermata videochiamata
await videoBtns.first().click();
await page.waitForTimeout(1000);
t = await text();
log("tocco sul pulsante in testata apre la videochiamata", t.includes("In chiamata") && t.includes("Sofia M."), t.slice(0, 300));
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(600);
log("videochiamata terminata, si torna nel thread", await openThread());
// Tile "Video messaggio" nella tendina allegati -> registratore video tondo
log("tile allegati apre il registratore", await openRecorder());
});

await section("spoiler", {}, async (page, text) => {
const SECRET = "Il finale del film è sorprendente";
const NORMAL = "Ci vediamo domani alle dieci";
const composer = () => page.getByPlaceholder("Messaggio");
const spoilerToggle = () => page.getByRole("button", { name: "Invia come spoiler" });
const sendBtn = () => page.getByRole("button", { name: "Invia", exact: true });
const hiddenSpoiler = () => page.locator('[data-spoiler="hidden"]');
const spoilerMsg = async () => {
  const all = await page.evaluate(() => JSON.parse(localStorage.getItem("fc-chats") || "[]"));
  const flat = all.flatMap((c) => c.messages || []);
  return flat.find((m) => m.text === SECRET);
};
const openChat = async () => {
  for (let i = 0; i < 4; i++) {
    if (await composer().count()) return true;
    await page.getByRole("button", { name: /Sofia M\./ }).first().click({ timeout: 8000 }).catch(() => {});
    try {
      await composer().waitFor({ timeout: 6000 });
      return true;
    } catch {
      await page.waitForTimeout(600);
    }
  }
  return false;
};
const backToChats = async () => {
  for (let i = 0; i < 3; i++) {
    if (!(await composer().count())) return true;
    await page.getByRole("button", { name: "Indietro" }).first().click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(600);
  }
  return !(await composer().count());
};
const ensureSpoilerOn = async () => {
  for (let i = 0; i < 3; i++) {
    if ((await spoilerToggle().getAttribute("aria-pressed").catch(() => null)) === "true") return true;
    await spoilerToggle().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
  }
  return false;
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
log("thread opens", await openChat());

// 1. Il pulsante spoiler esiste ed è disattivo all'inizio
log("spoiler toggle present in composer", (await spoilerToggle().count()) === 1);
log("spoiler toggle off by default", (await spoilerToggle().getAttribute("aria-pressed")) === "false");

// 2. Attivo lo spoiler, invio il messaggio segreto
log("spoiler toggle turns on", await ensureSpoilerOn());
await composer().fill(SECRET);
await sendBtn().click();
try {
  await hiddenSpoiler().first().waitFor({ timeout: 8000 });
} catch {}
log("toggle resets to off after send", (await spoilerToggle().getAttribute("aria-pressed").catch(() => "?")) === "false");

// 3. La bolla spoiler è nascosta: overlay + testo sfocato
log("hidden spoiler bubble rendered", (await hiddenSpoiler().count()) === 1);
const blur = await page.evaluate(() => {
  const el = document.querySelector("[data-spoiler-blur]");
  return el ? getComputedStyle(el).filter : "";
});
log("spoiler text is blurred (computed filter)", blur.includes("blur"), blur);
const overlayText = await page.evaluate(() => {
  const btn = document.querySelector('[data-spoiler="hidden"]');
  const overlay = btn?.querySelector("span:last-child");
  return overlay ? overlay.textContent ?? "" : "";
});
log("spoiler overlay shows label", overlayText.includes("Spoiler"), overlayText);
const stored = await spoilerMsg();
log("spoiler flag persisted in fc-chats", stored?.spoiler === true, JSON.stringify(stored)?.slice(0, 120));

// 3b. Anteprima in lista chat: "Spoiler", non il testo in chiaro
log("back to chat list", await backToChats());
let t = await text();
log("chat list preview shows Spoiler label", t.includes("Spoiler"), t.slice(0, 300));
log("chat list preview does not leak spoiler text", !t.includes(SECRET));
log("thread reopens", await openChat());
try {
  await hiddenSpoiler().first().waitFor({ timeout: 8000 });
} catch {}

// 4. Tap sulla bolla -> testo leggibile
await hiddenSpoiler().first().click({ timeout: 5000 });
await page.waitForTimeout(400);
log("spoiler revealed after tap (no hidden bubble)", (await hiddenSpoiler().count()) === 0);
t = await text();
log("spoiler text readable after reveal", t.includes(SECRET));

// 5. Invio normale senza spoiler resta in chiaro
await composer().fill(NORMAL);
await sendBtn().click();
await page.waitForTimeout(600);
log("normal message has no spoiler bubble", (await hiddenSpoiler().count()) === 0);
t = await text();
log("normal message shown in clear", t.includes(NORMAL));

// 6. Persistenza dopo reload: la bolla spoiler è di nuovo nascosta
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
log("thread reopens after reload", await openChat());
try {
  await hiddenSpoiler().first().waitFor({ timeout: 8000 });
} catch {}
log("spoiler still hidden after reload", (await hiddenSpoiler().count()) === 1);
const stored2 = await spoilerMsg();
log("spoiler flag still true after reload", stored2?.spoiler === true);
t = await text();
log("normal message still in clear after reload", t.includes(NORMAL));

// 7. Barra dei fissati: lo spoiler fissato mostra "Spoiler", non il testo
const longPressSpoiler = async () => {
  for (let i = 0; i < 3; i++) {
    const storedMsg = await spoilerMsg();
    if (!storedMsg) return false;
    const bubble = page.locator(`#msg-${storedMsg.id}`);
    await bubble.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const box = await bubble.boundingBox();
    if (!box) continue;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await page.waitForTimeout(400);
    if ((await page.getByRole("button", { name: "Fissa", exact: true }).count()) > 0) return true;
  }
  return false;
};
log("long-press opens menu on spoiler bubble", await longPressSpoiler());
await page.getByRole("button", { name: "Fissa", exact: true }).click();
await page.waitForTimeout(500);
const barText = await page.locator('[aria-label="Messaggi fissati"]').innerText().catch(() => "");
log("pinned bar shows Spoiler label, not the text", barText.includes("Spoiler") && !barText.includes(SECRET), barText);
await page.locator('[aria-label="Messaggi fissati"]').getByRole("button", { name: "Rimuovi dai fissati", exact: true }).first().click();
await page.waitForTimeout(500);

// 8. Vista speciali: lo spoiler tra i speciali mostra "Spoiler", non il testo
log("long-press opens menu again for starring", await longPressSpoiler());
await page.getByRole("button", { name: "Speciale", exact: true }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("info screen opens", t.includes("Info contatto"));
await page.getByRole("button", { name: /Messaggi importanti/ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("starred view shows Spoiler label, not the text", t.includes("Messaggi importanti") && t.includes("Spoiler") && !t.includes(SECRET), t.slice(0, 300));
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Indietro" }).first().click();
await page.waitForTimeout(500);
log("thread reopens after starred check", await openChat());
await longPressSpoiler();
await page.getByRole("button", { name: "Togli speciale", exact: true }).click().catch(() => {});
await page.waitForTimeout(400);

// 9. Export: il txt non contiene il testo dello spoiler
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Esporta chat" }).scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
const dlPromise = page.waitForEvent("download", { timeout: 10000 });
await page.getByRole("button", { name: "Esporta chat" }).click();
const dl = await dlPromise;
await dl.saveAs("/tmp/p-export-spoiler.txt");
const exported = readFileSync("/tmp/p-export-spoiler.txt", "utf8");
log("export shows Spoiler placeholder, not the secret text", exported.includes("Spoiler") && !exported.includes(SECRET), exported.slice(0, 300));
});

await section("stickers", {}, async (page, text) => {
const PACKS = ["Espressioni", "Scene", "Emozioni", "Vita quotidiana"];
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
});

await section("market", { init: async (page) => {
await page.addInitScript(() => {
  window.__openCalls = [];
  window.open = (url, target, features) => {
    window.__openCalls.push({ url, target, features });
    return null;
  };
});
await page.route("**/api.coingecko.com/**", (route) =>
  route.fulfill({ status: 200, contentType: "application/json", body: MARKET_COINS_JSON }),
);
} }, async (page, text) => {
const marketBtn = () => page.getByRole("button", { name: "Mercato crypto", exact: true });
const sheet = () => page.locator(".fixed.inset-0.z-50");
const closeBtn = () => sheet().locator("header button");
const goSettings = async () => {
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Impostazioni" }).first().click();
  await page.waitForTimeout(500);
};
const backToChats = async () => {
  await page.getByRole("button", { name: "Indietro" }).first().click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(500);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// 1. Cerchio visibile di default, primo nella riga degli stati
log("cerchio Mercato visibile di default", (await marketBtn().count()) === 1);
const orderOk = await page.evaluate(() => {
  const mkt = document.querySelector('button[aria-label="Mercato crypto"]');
  if (!mkt) return false;
  const row = mkt.closest("div.flex.gap-3.overflow-x-auto");
  if (!row) return false;
  return row.querySelector("button") === mkt;
});
log("cerchio Mercato primo nella riga degli stati", orderOk);

// Screenshot: lista chat con il cerchio Mercato in cima vicino agli stati
await page.screenshot({ path: "screenshots/lotto4-17-market-top.png" });
log("screenshot lotto4-17-market-top.png", true);

// 2. Tocco -> foglio aperto DENTRO l'app, nessuna nuova scheda
await marketBtn().click();
await page.waitForTimeout(1200);
log("foglio Mercato crypto aperto in-app", (await sheet().count()) === 1 && (await text()).includes("Mercato crypto"));
log("nessuna nuova scheda aperta", page.context().pages().length === 1);
log("X di chiusura ben visibile", (await closeBtn().count()) === 1 && (await closeBtn().boundingBox().then((b) => (b ? b.width : 0))) >= 44);

// 3. Listino caricato: 20 crypto con prezzo e variazione
const t = await text();
log("listino con 20 crypto", t.includes("Bitcoin") && t.includes("Ethereum") && t.includes("Arbitrum"));
log("prezzo formattato in USD", t.includes("$67,432.10") && t.includes("$3,521.55"));
log("variazione 24h mostrata", t.includes("+2.34%") && t.includes("-1.12%"));

// Screenshot: foglio aperto con X visibile
await page.screenshot({ path: "screenshots/lotto4-16-market.png" });
log("screenshot lotto4-16-market.png", true);

// 4. "Apri CoinMarketCap" -> window.open con l'URL giusto
await page.getByRole("button", { name: "Apri CoinMarketCap" }).click();
await page.waitForTimeout(400);
const openCalls = await page.evaluate(() => window.__openCalls);
log(
  "Apri CoinMarketCap chiama window.open con coinmarketcap.com",
  openCalls.some((c) => c.url === "https://coinmarketcap.com" && c.target === "_blank"),
  JSON.stringify(openCalls),
);
log("riga onesta sul sito non incorporabile", t.includes("non si può incorporare") || (await text()).includes("non si può incorporare"));

// 5. X chiude il foglio all'istante
await closeBtn().click();
await page.waitForTimeout(400);
log("X chiude il foglio", (await sheet().count()) === 0);

// 6. Toggle OFF in Impostazioni -> icona sparita; toggle ON -> ricompare
await goSettings();
const row = page.getByRole("button", { name: "Icona mercato crypto" });
await row.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
log("voce Icona mercato crypto in Impostazioni", (await row.count()) === 1);
log("toggle ON di default", (await row.getAttribute("aria-pressed")) === "true");
await row.click();
await page.waitForTimeout(400);
log("toggle OFF", (await row.getAttribute("aria-pressed")) === "false");
await backToChats();
log("icona sparita con toggle OFF", (await marketBtn().count()) === 0);
// Persistenza OFF dopo reload
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
log("icona resta nascosta dopo reload (OFF persistente)", (await marketBtn().count()) === 0);
// Riattiva
await goSettings();
const row2 = page.getByRole("button", { name: "Icona mercato crypto" });
await row2.scrollIntoViewIfNeeded();
await row2.click();
await page.waitForTimeout(400);
log("toggle ON di nuovo", (await row2.getAttribute("aria-pressed")) === "true");
await backToChats();
log("icona ricompare con toggle ON", (await marketBtn().count()) === 1);
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
log("icona presente dopo reload (ON persistente)", (await marketBtn().count()) === 1);

// ---- Pagina 2: errore API -> messaggio onesto + Riprova ----
const page2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page2.route("**/api.coingecko.com/**", (route) => route.fulfill({ status: 500, body: "errore" }));
await page2.goto(BASE, { waitUntil: "networkidle" });
await page2.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page2.waitForTimeout(800);
await page2.getByRole("button", { name: "Mercato crypto", exact: true }).click();
await page2.waitForTimeout(1200);
let t2 = await page2.locator("body").innerText();
log("errore API: messaggio onesto", t2.includes("Non è stato possibile caricare il listino"));
log("errore API: pulsante Riprova", (await page2.getByRole("button", { name: "Riprova" }).count()) === 1);
await page2.unroute("**/api.coingecko.com/**");
await page2.route("**/api.coingecko.com/**", (route) =>
  route.fulfill({ status: 200, contentType: "application/json", body: MARKET_COINS_JSON }),
);
await page2.getByRole("button", { name: "Riprova" }).click();
await page2.waitForTimeout(1200);
t2 = await page2.locator("body").innerText();
log("Riprova carica il listino", t2.includes("Bitcoin") && t2.includes("$67,432.10"));
});

const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);
await browser.close();
process.exit(fails ? 1 : 0);

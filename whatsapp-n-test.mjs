// Lotto 3 (n) tests — merged: archived/pinned/chat-lock, view-once/live location,
// broadcast/community, screen share. One browser, one fresh context per section
// (isolated localStorage), one shared results log.
import { chromium } from "playwright";

const BASE = "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();

// ---------- Section 1: archived, pinned (max 3, pin order), single-chat lock ----------
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const listText = async () => (await page.locator("section.flex.min-h-0.flex-1.flex-col").first().innerText()).replace(/\s+/g, " ");
  const pressPin = async (digits) => {
    for (const d of digits) {
      await page.getByRole("button", { name: d, exact: true }).click();
      await page.waitForTimeout(120);
    }
  };
  // Long-press a chat row (by visible name) to open its action menu.
  const longPressChat = async (nameRe) => {
    const row = page.getByRole("button", { name: nameRe }).first();
    // Centra la riga nella lista: in basso la tab bar copre le righe e il long-press finirebbe su di essa.
    await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    const box = await row.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await page.waitForTimeout(400);
  };
  const menuHas = async (label) => (await page.getByRole("button", { name: label }).count()) > 0;
  // Chiude il menu contestuale: il backdrop ignora i click entro 700 ms dall'apertura,
  // quindi si attende prima di cliccare.
  const dismissMenu = async () => {
    await page.waitForTimeout(500);
    await page.mouse.click(195, 120);
    await page.waitForTimeout(400);
  };

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);

  // ---------- (a) Archive via long-press ----------
  await longPressChat(/Sofia M\./);
  log("archive menu shows Archivia", await menuHas("Archivia"));
  await page.getByRole("button", { name: "Archivia" }).click();
  await page.waitForTimeout(500);
  let t = await listText();
  log("archived row appears with count 1", t.includes("Archiviate") && t.includes("Archiviate 1"));
  log("archived chat gone from main list", !(await page.getByRole("button", { name: /Sofia M\./ }).count()));

  // ---------- (b) Open archived, restore ----------
  await page.getByRole("button", { name: /Archiviate/ }).first().click();
  await page.waitForTimeout(500);
  t = await listText();
  log("archived list shows Sofia with readable preview", t.includes("Sofia M.") && t.includes("Perfetto. Ci vediamo alle 7!"));
  await longPressChat(/Sofia M\./);
  log("archive menu shows Ripristina", await menuHas("Ripristina"));
  await page.getByRole("button", { name: "Ripristina" }).click();
  await page.waitForTimeout(500);
  t = await listText();
  log("restored chat back in main list", t.includes("Sofia M.") && !t.includes("Archiviate"));

  // ---------- (c) Archive + reload persists ----------
  await longPressChat(/Sofia M\./);
  await page.getByRole("button", { name: "Archivia" }).click();
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  t = await listText();
  log("archive persists after reload", t.includes("Archiviate 1"));
  await page.getByRole("button", { name: /Archiviate/ }).first().click();
  await page.waitForTimeout(500);
  await longPressChat(/Sofia M\./);
  await page.getByRole("button", { name: "Ripristina" }).click();
  await page.waitForTimeout(500);

  // ---------- (d) Pin 3 chats in pinning order ----------
  await longPressChat(/Liam Carter/);
  await page.getByRole("button", { name: "Fissa in alto" }).click();
  await page.waitForTimeout(400);
  await longPressChat(/Emma Wilson/);
  await page.getByRole("button", { name: "Fissa in alto" }).click();
  await page.waitForTimeout(400);
  await longPressChat(/Noah Kim/);
  await page.getByRole("button", { name: "Fissa in alto" }).click();
  await page.waitForTimeout(500);
  t = await listText();
  const iLiam = t.indexOf("Liam Carter");
  const iEmma = t.indexOf("Emma Wilson");
  const iNoah = t.indexOf("Noah Kim");
  const iSofia = t.indexOf("Sofia M.");
  log("3 pinned chats on top in pinning order", iLiam > -1 && iEmma > iLiam && iNoah > iEmma && iSofia > iNoah);
  await longPressChat(/Liam Carter/);
  log("pinned chat menu shows Togli da in alto", await menuHas("Togli da in alto"));
  await dismissMenu();

  // ---------- (e) 4th pin refused with toast ----------
  await longPressChat(/Ava Chen/);
  await page.getByRole("button", { name: "Fissa in alto" }).click();
  await page.waitForTimeout(300);
  t = await text();
  log("4th pin shows max-3 toast", t.includes("Puoi fissare al massimo 3 chat"));
  await longPressChat(/Ava Chen/);
  log("4th chat stays unpinned", await menuHas("Fissa in alto"));
  await dismissMenu();

  // ---------- (f) Unpin one -> 4th becomes pinnable ----------
  await longPressChat(/Noah Kim/);
  await page.getByRole("button", { name: "Togli da in alto" }).click();
  await page.waitForTimeout(400);
  await longPressChat(/Ava Chen/);
  await page.getByRole("button", { name: "Fissa in alto" }).click();
  await page.waitForTimeout(500);
  await longPressChat(/Ava Chen/);
  log("after unpin, 4th chat can be pinned", await menuHas("Togli da in alto"));
  await dismissMenu();

  // ---------- (g) Pin order persists after reload ----------
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  t = await listText();
  const gLiam = t.indexOf("Liam Carter");
  const gEmma = t.indexOf("Emma Wilson");
  const gAva = t.indexOf("Ava Chen");
  const gSofia = t.indexOf("Sofia M.");
  log("pin order persists after reload", gLiam > -1 && gEmma > gLiam && gAva > gEmma && gSofia > gAva);

  // ---------- Set up app-lock PIN (needed to lock a chat) ----------
  await page.getByRole("button", { name: "Impostazioni" }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Sicurezza" }).first().click();
  await page.waitForTimeout(500);
  await page.getByPlaceholder("PIN a 6 cifre").fill("123456");
  await page.getByRole("button", { name: "Imposta PIN" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "PIN", exact: true }).click();
  await page.waitForTimeout(300);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  t = await text();
  log("app lock screen on reload", t.includes("App bloccata"));
  await pressPin("123456");
  await page.waitForTimeout(600);
  t = await text();
  log("PIN unlocks app", !t.includes("App bloccata") && t.includes("FulgorChat"));

  // ---------- (h) Lock a chat ----------
  await longPressChat(/Ava Chen/);
  log("menu shows Blocca chat", await menuHas("Blocca chat"));
  await page.getByRole("button", { name: "Blocca chat" }).click();
  await page.waitForTimeout(500);
  t = await listText();
  log("locked chat gone from main list, locked row count 1", !t.includes("Ava Chen") && t.includes("Chat bloccate 1"));

  // ---------- (i) Open locked folder: auth required, preview hidden ----------
  await page.getByRole("button", { name: /Chat bloccate/ }).first().click();
  await page.waitForTimeout(500);
  t = await text();
  log("locked folder asks for auth", t.includes("App bloccata"));
  await pressPin("123456");
  await page.waitForTimeout(600);
  t = await listText();
  log("locked folder shows chat with hidden preview", t.includes("Ava Chen") && t.includes("Chat bloccata") && !t.includes("Sto arrivando"));

  // ---------- (j) Unlock from folder ----------
  await longPressChat(/Ava Chen/);
  log("locked folder menu shows Sblocca chat", await menuHas("Sblocca chat"));
  await page.getByRole("button", { name: "Sblocca chat" }).click();
  await page.waitForTimeout(500);
  t = await listText();
  log("unlocked chat back in main list", t.includes("Ava Chen") && !t.includes("Chat bloccate"));

  // ---------- (k) Lock persists after reload ----------
  await longPressChat(/Ava Chen/);
  await page.getByRole("button", { name: "Blocca chat" }).click();
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await pressPin("123456");
  await page.waitForTimeout(600);
  t = await listText();
  log("lock persists after reload", t.includes("Chat bloccate 1") && !t.includes("Ava Chen"));

  // Clean state: turn the app lock off again
  await page.getByRole("button", { name: "Impostazioni" }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Sicurezza" }).first().click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Disattivato" }).click();
  await page.waitForTimeout(300);

  await page.close();
}

// ---------- Section 2: view-once + live location ----------
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    geolocation: { latitude: 45.92, longitude: 10.88 },
    permissions: ["geolocation"],
  });
  const page = await context.newPage();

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
  const openChat = async (nameRe) => {
    await page.getByRole("button", { name: nameRe }).first().click();
    await wait(600);
  };
  const openAttach = async () => {
    await page.getByRole("button", { name: "Allega" }).click();
    await wait(400);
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
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
    await wait(800);
  };
  const readChats = async () =>
    await page.evaluate(() => JSON.parse(localStorage.getItem("fc-chats") || "[]"));

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
  await wait(800);

  // (a) + (f) attach sheet: view-once toggle + live location tile
  await openChat(/Sofia M\./);
  await openAttach();
  let t = await text();
  log("viewonce: toggle 'Visualizza una volta' in attach sheet", t.includes("Visualizza una volta"));
  log("liveloc: tile 'Posizione in tempo reale' in attach sheet", t.includes("Posizione in tempo reale"));

  // (b) send a photo with view-once: card without image preview.
  let sent = false;
  for (let attempt = 1; attempt <= 3 && !sent; attempt++) {
    if (!(await text()).includes("Foto · visualizza una volta")) {
      if ((await page.getByRole("button", { name: "Allega" }).count()) === 0) await openChat(/Sofia M\./);
      if ((await page.getByRole("button", { name: /Visualizza una volta/ }).count()) === 0) await openAttach();
      await page.getByRole("button", { name: /Visualizza una volta/ }).first().click();
      await wait(300);
      await page.locator('input[accept="image/*"]').first().setInputFiles("attachments/1000168678.jpg");
      try {
        await page.locator("canvas").first().waitFor({ timeout: 10000 });
        await wait(500);
        await page.getByRole("button", { name: "Invia", exact: true }).first().click({ timeout: 10000 });
        await wait(800);
      } catch {
        await wait(500);
      }
    }
    sent = (await text()).includes("Foto · visualizza una volta");
  }
  log("viewonce: card 'Foto · visualizza una volta' in thread", sent);
  const previewImgs = await page.locator('img[src^="blob:"], img[src^="data:"]').count();
  log("viewonce: no image preview in thread", previewImgs === 0, `previewImgs=${previewImgs}`);

  // (c) tap opens fullscreen once
  await page.getByRole("button", { name: /Foto · visualizza una volta/ }).first().click();
  await wait(600);
  const overlay = page.locator("div.z-30.bg-black");
  log("viewonce: tap opens fullscreen viewer", (await overlay.count()) === 1 && (await overlay.locator("img").count()) === 1);

  // (d) after viewing: 'Già visualizzato', second tap does not reopen
  await page.mouse.click(20, 20);
  await wait(500);
  t = await text();
  log("viewonce: card becomes 'Già visualizzato' after viewing", t.includes("Già visualizzato"));
  await page.getByText("Già visualizzato").first().click().catch(() => {});
  await wait(400);
  log("viewonce: second tap does not reopen viewer", (await overlay.count()) === 0);

  // (e) persistence after reload: still viewed, never a preview
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
  await wait(800);
  await openChat(/Sofia M\./);
  t = await text();
  log("viewonce: 'Già visualizzato' persists after reload", t.includes("Già visualizzato"));
  const previewImgs2 = await page.locator('img[src^="blob:"], img[src^="data:"]').count();
  log("viewonce: still no image preview after reload", previewImgs2 === 0, `previewImgs=${previewImgs2}`);

  // (g) live location 15 min
  await openAttach();
  await clickBtn("Posizione in tempo reale");
  await wait(400);
  t = await text();
  log("liveloc: duration sheet offers 15 minuti / 1 ora / 8 ore", t.includes("15 minuti") && t.includes("1 ora") && t.includes("8 ore"));
  await clickBtn("15 minuti");
  await wait(800);
  t = await text();
  log("liveloc: active card 'Stai condividendo la posizione in tempo reale'", t.includes("Stai condividendo la posizione in tempo reale"));
  log("liveloc: card shows expiry 'fino alle'", /fino alle \d{2}:\d{2}/.test(t));
  log("liveloc: 'Interrompi' button present", t.includes("Interrompi"));

  // (h) Interrompi -> terminata
  await clickBtn("Interrompi");
  await wait(500);
  t = await text();
  log("liveloc: stop turns card into 'terminata'", t.includes("Posizione in tempo reale terminata"));

  // (i) expiry: injected live message with past liveUntil shows terminata
  await injectMsg("sofia", {
    id: "live-expired-1",
    mine: true,
    kind: "livelocation",
    mediaUrl: "https://www.openstreetmap.org/?mlat=45.92&mlon=10.88#map=16/45.92/10.88",
    lat: 45.92,
    lng: 10.88,
    liveUntil: Date.now() - 60000,
    sentAt: Date.now() - 60000,
  });
  await openChat(/Sofia M\./);
  t = await text();
  log("liveloc: expired live location shows 'terminata'", t.includes("Posizione in tempo reale terminata"));

  // (i2) the 30s purge tick marks a just-expired live location as ended in storage.
  await injectMsg("sofia", {
    id: "live-purge-1",
    mine: true,
    kind: "livelocation",
    mediaUrl: "https://www.openstreetmap.org/?mlat=45.92&mlon=10.88#map=16/45.92/10.88",
    lat: 45.92,
    lng: 10.88,
    liveUntil: Date.now() + 2000,
    sentAt: Date.now(),
  });
  // Node-side polling: a dev-page reload mid-wait restarts the tick, so poll
  // localStorage directly and tolerate reloads.
  let purgeMarked = false;
  for (let i = 0; i < 45 && !purgeMarked; i++) {
    await wait(2000);
    try {
      const chats = await readChats();
      const m = chats.find((x) => x.id === "sofia")?.messages.find((x) => x.id === "live-purge-1");
      purgeMarked = m?.liveEnded === true;
    } catch {
      /* page mid-reload: retry */
    }
  }
  log("liveloc: purge tick marks expired live location liveEnded in storage", purgeMarked);

  // (j) active live location survives reload until expiry
  await injectMsg("sofia", {
    id: "live-active-1",
    mine: true,
    kind: "livelocation",
    mediaUrl: "https://www.openstreetmap.org/?mlat=45.92&mlon=10.88#map=16/45.92/10.88",
    lat: 45.92,
    lng: 10.88,
    liveUntil: Date.now() + 8 * 3600 * 1000,
    sentAt: Date.now(),
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
  await wait(800);
  await openChat(/Sofia M\./);
  t = await text();
  log(
    "liveloc: active live location survives reload (sharing + Interrompi)",
    t.includes("Stai condividendo la posizione in tempo reale") && t.includes("Interrompi"),
  );
  const stored = await readChats();
  const liveMsg = stored.find((c) => c.id === "sofia")?.messages.find((m) => m.id === "live-active-1");
  log("liveloc: liveUntil persisted in fc-chats", typeof liveMsg?.liveUntil === "number" && liveMsg.liveUntil > Date.now());

  console.log("\n--- console errors (media) ---");
  console.log(JSON.stringify(consoleErrors, null, 2));
  console.log("--- page errors (media) ---");
  console.log(JSON.stringify(pageErrors, null, 2));

  await context.close();
}

// ---------- Section 3: broadcast lists + community ----------
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => pageErrors.push(String(e)));

  const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const wait = (ms) => page.waitForTimeout(ms);
  const backToChats = async () => {
    const back = page.getByRole("button", { name: "Indietro" }).first();
    if (await back.count()) await back.click().catch(() => {});
    await wait(400);
  };
  const sheet = () => page.locator("div.fixed.inset-0").last();
  const MSG = "Ciao a tutti broadcast";

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
  await wait(800);

  // (a) voce "Nuova lista broadcast" nel menu nuovo (TabBar)
  log("bc: voce Nuova lista broadcast nel menu nuovo", (await page.getByRole("button", { name: "Nuova lista broadcast" }).count()) > 0);

  // (b) creazione: 1 contatto -> errore; 2 contatti -> lista creata
  await page.getByRole("button", { name: "Nuova lista broadcast" }).click();
  await wait(500);
  await page.getByPlaceholder("Es. Clienti").fill("BC Prova");
  await page.getByRole("button", { name: /Sofia M\./ }).first().click();
  await wait(200);
  await page.getByRole("button", { name: /Crea lista broadcast/ }).click();
  await wait(400);
  let t = await text();
  log("bc: 1 contatto mostra errore", t.includes("Scegli almeno 2 contatti"));
  await page.getByRole("button", { name: /Liam Carter/ }).first().click();
  await wait(200);
  await page.getByRole("button", { name: /Crea lista broadcast/ }).click();
  await wait(600);
  t = await text();
  log("bc: lista creata e thread aperto", t.includes("BC Prova") && t.includes("Lista broadcast creata"));

  // lista visibile in chats con badge megafono
  await backToChats();
  t = await text();
  log("bc: lista visibile in chats con badge Lista broadcast", t.includes("BC Prova") && t.includes("Lista broadcast"));

  // (c) invio messaggio nella lista -> thread + chat 1:1 di entrambi
  await page.getByRole("button", { name: /BC Prova/ }).first().click();
  await wait(500);
  await page.getByPlaceholder("Messaggio").fill(MSG);
  await page.getByRole("button", { name: "Invia" }).click();
  await wait(600);
  t = await text();
  log("bc: messaggio visibile nel thread della lista", t.includes(MSG));
  await backToChats();
  const previews = await page.evaluate(() => {
    const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
    const pick = (id) => chats.find((c) => c.id === id);
    return {
      sofia: pick("sofia")?.previewRaw,
      liam: pick("liam")?.previewRaw,
      sofiaHas: (pick("sofia")?.messages ?? []).some((m) => m.text === "Ciao a tutti broadcast"),
      liamHas: (pick("liam")?.messages ?? []).some((m) => m.text === "Ciao a tutti broadcast"),
    };
  });
  log("bc: fan-out in chat 1:1 di Sofia", previews.sofiaHas === true, `preview=${previews.sofia}`);
  log("bc: fan-out in chat 1:1 di Liam", previews.liamHas === true, `preview=${previews.liam}`);
  log("bc: anteprime 1:1 aggiornate", previews.sofia === MSG && previews.liam === MSG);

  // (d) persistenza broadcast dopo reload
  await page.reload({ waitUntil: "networkidle" });
  await wait(800);
  t = await text();
  log("bc: lista persiste dopo reload", t.includes("BC Prova") && t.includes("Lista broadcast"));

  // (e) voce Community in cima alla lista chat
  log("cm: voce Community presente", (await page.getByRole("button", { name: "Community", exact: true }).count()) > 0);

  // (f) crea community con nome/descrizione -> home con gruppo annunci
  await page.getByRole("button", { name: "Community", exact: true }).click();
  await wait(500);
  t = await text();
  log("cm: elenco vuoto + pulsante Crea community", t.includes("Nessuna community ancora") && t.includes("Crea community"));
  await page.getByRole("button", { name: "Crea community", exact: true }).first().click();
  await wait(400);
  await sheet().getByPlaceholder("Es. Fulgor Fans").fill("Community Prova");
  await sheet().getByPlaceholder("Di cosa parla questa community?").fill("Gruppi di prova");
  await sheet().getByRole("button", { name: "Crea community", exact: true }).click();
  await wait(600);
  t = await text();
  log(
    "cm: community creata, home con annunci",
    t.includes("Community Prova") && t.includes("Gruppi di prova") && t.includes("Community Prova · Annunci") && t.includes("Annunci"),
  );

  // (g) aggiungi un gruppo esistente alla community
  await page.getByRole("button", { name: "Aggiungi gruppi", exact: true }).click();
  await wait(400);
  t = await text();
  log("cm: foglio aggiungi gruppi elenca i gruppi", t.includes("Scegli i gruppi da aggiungere") && t.includes("Team design"));
  await sheet().getByRole("button", { name: /Team design/ }).first().click();
  await wait(200);
  await sheet().getByRole("button", { name: /Aggiungi gruppi/ }).click();
  await wait(500);
  t = await text();
  log("cm: gruppo aggiunto e visibile nella home", t.includes("Team design"));

  // (h) gruppo annunci in sola lettura per non-admin
  await page.evaluate(() => {
    const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
    const ann = chats.find((c) => (c.name || "").endsWith("· Annunci"));
    if (ann) ann.admins = ["sofia"];
    localStorage.setItem("fc-chats", JSON.stringify(chats));
  });
  await page.reload({ waitUntil: "networkidle" });
  await wait(800);
  await page.getByRole("button", { name: /Community Prova · Annunci/ }).first().click();
  await wait(600);
  t = await text();
  log("cm: annunci bloccato per non-admin (banner)", t.includes("Solo gli amministratori possono scrivere"));
  log("cm: annunci bloccato per non-admin (no input)", (await page.getByPlaceholder("Messaggio").count()) === 0);
  // ripristina admin e torna alla home community
  await page.evaluate(() => {
    const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
    const ann = chats.find((c) => (c.name || "").endsWith("· Annunci"));
    if (ann) ann.admins = ["me"];
    localStorage.setItem("fc-chats", JSON.stringify(chats));
  });
  await page.reload({ waitUntil: "networkidle" });
  await wait(800);
  await page.getByRole("button", { name: "Community", exact: true }).click();
  await wait(500);
  await page.getByRole("button", { name: /Community Prova/ }).first().click();
  await wait(500);

  // (i) rimuovi gruppo dalla community
  await page.getByRole("button", { name: "Rimuovi" }).first().click();
  await wait(500);
  t = await text();
  log("cm: gruppo rimosso sparisce dalla home", !t.includes("Team design") && t.includes("Community Prova · Annunci"));

  // (j) persistenza community dopo reload
  await page.reload({ waitUntil: "networkidle" });
  await wait(800);
  t = await text();
  log("cm: community persiste dopo reload", t.includes("BC Prova"));
  await page.getByRole("button", { name: "Community", exact: true }).click();
  await wait(500);
  t = await text();
  log("cm: elenco community persiste dopo reload", t.includes("Community Prova"));
  await page.getByRole("button", { name: /Community Prova/ }).first().click();
  await wait(500);
  t = await text();
  log("cm: home community persiste dopo reload (annunci)", t.includes("Community Prova · Annunci"));

  console.log("\n--- console errors (broadcast/community) ---");
  console.log(JSON.stringify(consoleErrors, null, 2));
  console.log("--- page errors (broadcast/community) ---");
  console.log(JSON.stringify(pageErrors, null, 2));

  await page.close();
}

// ---------- Section 4: screen share in a call ----------
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // Headless has no real screen to share: force the simulated-preview path.
  await page.addInitScript(() => {
    if (navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices) {
      Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", { value: undefined, configurable: true });
    }
  });
  const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);

  // (a) Start a voice call from the calls tab -> share button present
  await page.getByRole("button", { name: "Chiamate" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Chiamata", exact: true }).nth(0).click();
  await page.waitForTimeout(1500);
  let t = await text();
  log("call screen opens", t.includes("In chiamata"));
  log("share screen button present", await page.getByRole("button", { name: "Condividi schermo" }).count() === 1);

  // (b) Toggle on -> active sharing state with simulated preview
  await page.getByRole("button", { name: "Condividi schermo" }).click();
  await page.waitForTimeout(600);
  t = await text();
  log("sharing state visible", t.includes("Stai condividendo lo schermo"));
  log("simulated preview label shown", t.includes("Anteprima simulata (demo)"));
  log("button becomes stop sharing", await page.getByRole("button", { name: "Interrompi condivisione" }).count() === 1);

  // (c) Toggle off -> state gone, button back
  await page.getByRole("button", { name: "Interrompi condivisione" }).click();
  await page.waitForTimeout(400);
  t = await text();
  log("stop sharing hides state", !t.includes("Stai condividendo lo schermo"));
  log("button back to share screen", await page.getByRole("button", { name: "Condividi schermo" }).count() === 1);

  // (d) Second toggle on/off works again
  await page.getByRole("button", { name: "Condividi schermo" }).click();
  await page.waitForTimeout(400);
  t = await text();
  log("second toggle on works", t.includes("Stai condividendo lo schermo"));
  await page.getByRole("button", { name: "Interrompi condivisione" }).click();
  await page.waitForTimeout(400);
  t = await text();
  log("second toggle off works", !t.includes("Stai condividendo lo schermo"));

  // (e) End call, start a new one -> sharing reset
  await page.getByRole("button", { name: "Termina" }).click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Chiamata", exact: true }).nth(0).click();
  await page.waitForTimeout(1500);
  t = await text();
  log("new call has sharing reset", t.includes("In chiamata") && !t.includes("Stai condividendo lo schermo"));
  log("new call share button back to start state", await page.getByRole("button", { name: "Condividi schermo" }).count() === 1);
  await page.getByRole("button", { name: "Termina" }).click();
  await page.waitForTimeout(400);

  await page.close();
}

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

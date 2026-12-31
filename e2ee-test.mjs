// FulgorChat — E2EE chat 1:1, test (lotto 2b).
// Due contesti browser = due utenti reali contro il dev server con auth ON
// (porta 8081, PGLite) e email/password abilitata SOLO in locale
// (src/lib/auth/email-password.ts: in repo resta false — mai da pushare).
// Uso: node e2ee-test.mjs
//
// Cosa verifica (il DB PGLite del dev server è in-memory nel suo processo,
// quindi "cosa vede il server" si osserva sulle risposte delle server
// function, che restituiscono i corpi così come sono memorizzati):
//  - A→B e B→A in DM: i corpi che il server memorizza/inoltra sono buste
//    `e2ee.v1.…` e non contengono mai il testo in chiaro (né in risposta né
//    in richiesta); i destinatari vedono il chiaro decifrato in locale.
//  - Il badge E2EE vero compare nella testata della thread 1:1 reale.
//  - Un terzo utente con altre chiavi NON decifra (modulo crypto reale,
//    importato in pagina dal bundle dev di Vite).
//  - Manomissione di un byte del cifrato → fallimento del tag AES-GCM.
//  - Round-trip media cifrata a livello crypto (senza upload: il token Blob
//    non è ottenibile in locale).
//  - I messaggi di gruppo restano in chiaro sul server (verifica onesta).
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:8081/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + detail : ""}`);
};

const suffix = Math.random().toString(36).slice(2, 8);
const A = { name: "Alice", handle: `alice${suffix}`, email: `alice-${suffix}@test.local`, pass: "password123" };
const B = { name: "Bob", handle: `bob${suffix}`, email: `bob-${suffix}@test.local`, pass: "password123" };
const SECRET_AB = `segreto-e2ee-a-b-${suffix}`;
const SECRET_BA = `segreto-e2ee-b-a-${suffix}`;
const GROUP_TEXT = `ciao gruppo in chiaro ${suffix}`;

// Tutto ciò che transita in rete (richieste + risposte): il server non deve
// mai vedere i segreti dei DM, ma deve vedere le buste e2ee.v1 e il chiaro
// dei gruppi.
const netStrings = [];
function collectStrings(value) {
  if (typeof value === "string") {
    netStrings.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) collectStrings(v);
    return;
  }
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectStrings(v);
  }
}
async function watchNetwork(page) {
  page.on("request", (req) => {
    const data = req.postData();
    if (data) {
      try {
        collectStrings(JSON.parse(data));
      } catch {
        collectStrings(data);
      }
    }
  });
  page.on("response", async (res) => {
    try {
      const text = await res.text();
      if (!text) return;
      try {
        collectStrings(JSON.parse(text));
      } catch {
        collectStrings(text);
      }
    } catch {
      /* corpo non leggibile: si salta */
    }
  });
}

const browser = await chromium.launch();
const consoleErrors = [];
const pageErrors = [];

async function newUserContext() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // Quirk Origin (vedi real-chat-test.mjs): le POST /api/auth/* passano via
  // fetch di Node con Origin 8080; le GET passano dirette.
  await ctx.route("**/api/auth/**", async (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      await route.continue();
      return;
    }
    const res = await fetch(req.url(), {
      method: req.method(),
      headers: { ...req.headers(), origin: "http://127.0.0.1:8080", referer: "http://127.0.0.1:8080/login" },
      body: req.postDataBuffer() ?? undefined,
    });
    const headers = {};
    res.headers.forEach((v, k) => {
      headers[k] = headers[k] ? [].concat(headers[k], v) : v;
    });
    const body = await res.arrayBuffer();
    await route.fulfill({ status: res.status, headers, body: Buffer.from(body) });
  });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  await watchNetwork(page);
  return { ctx, page };
}

async function signup(page, u) {
  await page.goto(`${BASE}login`);
  await page
    .waitForResponse((r) => r.url().includes("/api/auth/get-session"), { timeout: 15000 })
    .catch(() => undefined);
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Non hai un account? Registrati" }).click();
  await page.getByPlaceholder("Nome visualizzato").fill(u.name);
  await page.getByPlaceholder("Email").fill(u.email);
  await page.getByPlaceholder("Password (min. 8 caratteri)").fill(u.pass);
  await page.getByRole("button", { name: "Crea account" }).click();
  await page.getByText("Scegli il tuo nome su FulgorChat").waitFor({ timeout: 15000 });
}

async function onboard(page, u) {
  await page.getByPlaceholder("es. fulgor_fan").fill(u.handle);
  await page.getByPlaceholder("Come ti vedono gli altri").fill(u.name);
  await page.getByRole("button", { name: "Inizia a chattare" }).click();
  await page.getByText("Scegli il tuo nome su FulgorChat").waitFor({ state: "detached", timeout: 15000 });
}

async function openNewChat(page, query) {
  await page.getByRole("button", { name: "Contatti" }).click();
  await page.getByRole("button", { name: "Nuova chat" }).click();
  await page.getByPlaceholder("Cerca per nome o @nomeutente").fill(query);
}

async function sendInThread(page, text) {
  await page.getByPlaceholder("Messaggio").fill(text);
  await page.keyboard.press("Enter");
  await page.getByText(text).first().waitFor({ timeout: 10000 });
}

const { ctx: ctxA, page: pageA } = await newUserContext();
const { ctx: ctxB, page: pageB } = await newUserContext();

try {
  // A e B si iscrivono + onboarding (l'identità E2EE si pubblica qui)
  await signup(pageA, A);
  await onboard(pageA, A);
  await pageA.waitForTimeout(1500);
  log("A signup + onboarding", true, `@${A.handle}`);
  await signup(pageB, B);
  await onboard(pageB, B);
  await pageB.waitForTimeout(1500);
  log("B signup + onboarding", true, `@${B.handle}`);

  // A trova B e apre il DM: la testata mostra il badge E2EE vero
  await openNewChat(pageA, B.handle);
  await pageA.getByText(`@${B.handle}`).first().waitFor({ timeout: 10000 });
  await pageA.getByText(`@${B.handle}`).first().click();
  await pageA.getByPlaceholder("Messaggio").waitFor({ timeout: 10000 });
  await pageA.getByText("Crittografia end-to-end").first().waitFor({ timeout: 15000 });
  log("Badge E2EE nella testata del DM", true);
  await pageA.screenshot({ path: "screenshots/e2ee-badge.png" });

  // A→B: il segreto viaggia cifrato, B lo legge in chiaro
  await sendInThread(pageA, SECRET_AB);
  log("A invia il segreto in DM", true);
  await pageB.getByText(A.name, { exact: true }).first().waitFor({ timeout: 15000 });
  await pageB.getByText(A.name, { exact: true }).first().click();
  await pageB.getByText(SECRET_AB).waitFor({ timeout: 10000 });
  log("B riceve e decifra il segreto di A", true);
  await pageB.screenshot({ path: "screenshots/e2ee-thread-b.png" });

  // B→A: stessa cosa al contrario
  await sendInThread(pageB, SECRET_BA);
  await pageA.getByText(SECRET_BA).waitFor({ timeout: 15000 });
  log("A riceve e decifra il segreto di B", true);

  // Gruppo: il chiaro resta in chiaro sul server (verifica onesta)
  await pageA.getByRole("button", { name: "Indietro" }).click();
  await openNewChat(pageA, B.handle);
  await pageA.getByRole("button", { name: "Crea gruppo", exact: true }).first().click();
  await pageA.getByText(`@${B.handle}`).first().waitFor({ timeout: 10000 });
  await pageA.getByText(`@${B.handle}`).first().click();
  await pageA.getByPlaceholder("Nome del gruppo").fill("Gruppo E2EE Test");
  await pageA.getByRole("button", { name: "Crea gruppo", exact: true }).last().click();
  await pageA.getByPlaceholder("Messaggio").waitFor({ timeout: 10000 });
  await sendInThread(pageA, GROUP_TEXT);
  await pageB.getByRole("button", { name: "Indietro" }).click();
  await pageB.getByText("Gruppo E2EE Test", { exact: true }).first().waitFor({ timeout: 15000 });
  await pageB.getByText("Gruppo E2EE Test", { exact: true }).first().click();
  await pageB.getByText(GROUP_TEXT).waitFor({ timeout: 10000 });
  log("B riceve il messaggio di gruppo", true);

  // ── Cosa ha visto il server (rete intercettata) ──────────────────────
  await pageA.waitForTimeout(3000); // lascia arrivare gli ultimi poll
  const e2eeBodies = netStrings.filter((s) => s.startsWith("e2ee.v1."));
  log("Il server ha visto buste e2ee.v1", e2eeBodies.length >= 2, `${e2eeBodies.length} buste`);
  const leakedAB = netStrings.some((s) => s.includes(SECRET_AB));
  const leakedBA = netStrings.some((s) => s.includes(SECRET_BA));
  log("Il segreto A→B non transita mai in chiaro", !leakedAB);
  log("Il segreto B→A non transita mai in chiaro", !leakedBA);
  const groupPlain = netStrings.some((s) => s === GROUP_TEXT);
  log("Il messaggio di gruppo è in chiaro sul server", groupPlain);
  const groupEncrypted = netStrings.some((s) => s.startsWith("e2ee.v1.") && s.includes("gruppo"));
  log("Nessuna busta E2EE per i gruppi", !groupEncrypted);

  // ── Crypto a livello modulo (import reale dal bundle dev) ─────────────
  const cryptoChecks = await pageA.evaluate(async () => {
    const m = await import("/src/lib/chat/crypto.ts");
    const out = {};
    const me = await m.getOrCreateIdentity();
    // Busta reale da decifrare: la cifra per me stesso (ECDH con la mia
    // pubblica) così la chiave di chat è quella giusta.
    const ct = await m.encryptForPeer("prova-crypto", "self-test", me.publicJwk);
    out.selfRoundTrip = (await m.decryptFromPeer(ct, "self-test", me.publicJwk)) === "prova-crypto";
    out.format = ct.startsWith("e2ee.v1.");
    // Terzo utente C con altre chiavi: non decifra.
    const c = await m.generateIdentityKeyPair();
    const cFp = await m.publicKeyFingerprint(c.publicJwk);
    const cKey = await m.deriveChatKey(c.privateJwk, cFp, me.publicJwk);
    try {
      await m.decryptWithChatKey(ct, cKey);
      out.thirdPartyFails = false;
    } catch {
      out.thirdPartyFails = true;
    }
    // Manomissione di un byte del cifrato → tag AES-GCM fallito.
    const parts = ct.split(".");
    const tamperedCt = parts[2].slice(0, -1) + (parts[2].slice(-1) === "A" ? "B" : "A");
    const tampered = `${parts[0]}.${parts[1]}.${tamperedCt}`;
    try {
      await m.decryptFromPeer(tampered, "self-test", me.publicJwk);
      out.tamperFails = false;
    } catch {
      out.tamperFails = true;
    }
    // Media: cifrare byte → cifrato diverso dal chiaro → decifra corretta.
    const bytes = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    const enc = await m.encryptMediaBytes(bytes);
    out.mediaDiffers = !enc.ciphertext.every((v, i) => v === bytes[i]);
    const dec = await m.decryptMediaBytes(enc.ciphertext, enc.key, enc.iv);
    out.mediaRoundTrip = dec.length === bytes.length && dec.every((v, i) => v === bytes[i]);
    // Busta media: l'envelope JSON cifrato si apre con la chiave di chat.
    const envelope = await m.encryptForPeer(
      JSON.stringify({ mediaUrl: "https://blob.test/x", mediaKey: enc.key, mediaIv: enc.iv }),
      "self-test",
      me.publicJwk,
    );
    const opened = JSON.parse(await m.decryptFromPeer(envelope, "self-test", me.publicJwk));
    out.envelopeRoundTrip = opened.mediaKey === enc.key && opened.mediaIv === enc.iv;
    return out;
  });
  log("Crypto: round-trip busta con chiave giusta", cryptoChecks.selfRoundTrip);
  log("Crypto: formato e2ee.v1", cryptoChecks.format);
  log("Crypto: terzo utente non decifra", cryptoChecks.thirdPartyFails);
  log("Crypto: byte manomesso → tag fallito", cryptoChecks.tamperFails);
  log("Crypto: media cifrata ≠ chiaro", cryptoChecks.mediaDiffers);
  log("Crypto: round-trip media", cryptoChecks.mediaRoundTrip);
  log("Crypto: envelope media (JSON cifrato)", cryptoChecks.envelopeRoundTrip);
} catch (err) {
  log("ERRORE", false, String(err?.message ?? err));
  try {
    await pageA.screenshot({ path: "screenshots/e2ee-error-a.png" });
  } catch {}
  try {
    await pageB.screenshot({ path: "screenshots/e2ee-error-b.png" });
  } catch {}
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
if (consoleErrors.length) console.log("CONSOLE ERRORS:", consoleErrors.slice(0, 5));
if (pageErrors.length) console.log("PAGE ERRORS:", pageErrors.slice(0, 5));
process.exit(failed.length ? 1 : 0);

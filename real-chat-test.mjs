// FulgorChat — chat vera, test E2E (lotto 2; il lotto 3 lo estende con E2EE).
// Due contesti browser = due utenti reali contro il dev server con auth ON
// (porta 8081, PGLite) e email/password abilitata SOLO in locale
// (src/lib/auth/email-password.ts: in repo resta false — mai da pushare).
// Uso: node real-chat-test.mjs
// Better Auth accetta come trusted origin solo il loopback sulla porta 8080:
// il browser manderebbe Origin 8081 (header vietato, non sovrascrivibile via
// route.continue), quindi le POST /api/auth/* sono inoltrate via fetch di
// Node con Origin 8080 (quirk solo di test; in produzione vale
// BETTER_AUTH_URL).
//
// Asserzioni E2EE (lotto 3, confluite da e2ee-test.mjs):
//  - i corpi dei DM 1:1 che il server memorizza/inoltra sono buste
//    `e2ee.v1.…` e non contengono mai il testo in chiaro (né in richiesta né
//    in risposta); i destinatari vedono il chiaro decifrato in locale.
//  - Il badge E2EE vero compare nella testata della thread 1:1 reale.
//  - Un terzo utente con altre chiavi NON decifra (modulo crypto reale,
//    importato in pagina dal bundle dev di Vite).
//  - Manomissione di un byte del cifrato → fallimento del tag AES-GCM.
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
const DM_PLAIN_A = "Ciao Bob, chat vera!";
const DM_PLAIN_B = "Ciao Alice, ti leggo!";
const GROUP_TEXT = "Ciao gruppo!";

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
  // Quirk Origin (vedi testa del file): il browser riscriverebbe Origin a
  // 8081 (header vietato), quindi le POST /api/auth/* vengono inoltrate
  // tramite fetch di Node con Origin 8080 e la risposta rimandata al browser
  // (cookie di sessione inclusi). Le GET passano dirette.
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
  // La sessione in risoluzione rimonta la pagina di login (quirk preesistente
  // del lotto 1): aspettare che /api/auth/get-session risponda prima di
  // toccare il selettore, altrimenti il tap va perso.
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
  // Non-exact: il testo del fumetto condivide l'elemento con ora/spunte.
  await page.getByText(text).first().waitFor({ timeout: 10000 });
}

const { ctx: ctxA, page: pageA } = await newUserContext();
const { ctx: ctxB, page: pageB } = await newUserContext();

try {
  // A si iscrive + onboarding
  await signup(pageA, A);
  log("A signup → onboarding", true);
  await pageA.screenshot({ path: "screenshots/real-final-signup.png" });
  await onboard(pageA, A);
  log("A onboarding handle", true, `@${A.handle}`);
  await pageA.waitForTimeout(1500);

  // B si iscrive + onboarding
  await signup(pageB, B);
  log("B signup → onboarding", true);
  await onboard(pageB, B);
  log("B onboarding handle", true, `@${B.handle}`);
  await pageB.waitForTimeout(1500);

  // A trova B e apre il DM: la testata mostra il badge E2EE vero
  await openNewChat(pageA, B.handle);
  await pageA.getByText(`@${B.handle}`).first().waitFor({ timeout: 10000 });
  log("A trova B per handle", true);
  await pageA.getByText(`@${B.handle}`).first().click();
  await pageA.getByPlaceholder("Messaggio").waitFor({ timeout: 10000 });
  log("A apre il DM con B", true);
  await pageA.getByText("Crittografia end-to-end").first().waitFor({ timeout: 15000 });
  log("Badge E2EE nella testata del DM", true);

  // A invia, B riceve entro il poll
  await sendInThread(pageA, DM_PLAIN_A);
  log("A invia il messaggio", true);
  await pageB.getByText(A.name, { exact: true }).first().waitFor({ timeout: 15000 });
  log("B vede la conversazione in lista", true);
  await pageB.screenshot({ path: "screenshots/real-final-list.png" });
  await pageB.getByText(A.name, { exact: true }).first().click();
  await pageB.getByText(DM_PLAIN_A).waitFor({ timeout: 10000 });
  log("B riceve il messaggio di A", true);

  // B legge → A vede la spunta di lettura
  await pageA.locator('[aria-label="Visto"]').first().waitFor({ timeout: 20000 });
  log("A vede la ricevuta di lettura", true);

  // Indicatore di digitazione: A digita, B lo vede nell'header del thread
  await pageA.getByPlaceholder("Messaggio").fill("sto scrivendo");
  await pageB.getByText(`${A.name} sta scrivendo…`).waitFor({ timeout: 10000 });
  log("B vede 'sta scrivendo…'", true);
  await pageA.getByPlaceholder("Messaggio").fill("");

  // Segreto E2EE A→B: B lo legge in chiaro decifrato in locale
  await sendInThread(pageA, SECRET_AB);
  await pageB.getByText(SECRET_AB).waitFor({ timeout: 10000 });
  log("B riceve e decifra il segreto di A", true);

  // B risponde, A riceve
  await sendInThread(pageB, DM_PLAIN_B);
  await pageA.getByText(DM_PLAIN_B).waitFor({ timeout: 15000 });
  log("A riceve la risposta di B", true);

  // Segreto E2EE B→A: A lo legge in chiaro decifrato in locale
  await sendInThread(pageB, SECRET_BA);
  await pageA.getByText(SECRET_BA).waitFor({ timeout: 15000 });
  log("A riceve e decifra il segreto di B", true);
  await pageA.screenshot({ path: "screenshots/real-final-exchange.png" });

  // Gruppo: A crea il gruppo con B e scrive
  await pageA.getByRole("button", { name: "Indietro" }).click();
  await openNewChat(pageA, B.handle);
  await pageA.getByRole("button", { name: "Crea gruppo", exact: true }).first().click();
  await pageA.getByText(`@${B.handle}`).first().waitFor({ timeout: 10000 });
  await pageA.getByText(`@${B.handle}`).first().click();
  await pageA.getByPlaceholder("Nome del gruppo").fill("Gruppo Test");
  await pageA.getByRole("button", { name: "Crea gruppo", exact: true }).last().click();
  await pageA.getByPlaceholder("Messaggio").waitFor({ timeout: 10000 });
  log("A crea il gruppo con B", true);
  await sendInThread(pageA, GROUP_TEXT);
  await pageB.getByRole("button", { name: "Indietro" }).click();
  await pageB.getByText("Gruppo Test", { exact: true }).first().waitFor({ timeout: 15000 });
  log("B vede il gruppo in lista", true);
  await pageB.getByText("Gruppo Test", { exact: true }).first().click();
  await pageB.getByText(GROUP_TEXT).waitFor({ timeout: 10000 });
  log("B riceve il messaggio di gruppo", true);
  await pageB.screenshot({ path: "screenshots/real-final-group.png" });

  // ── Cosa ha visto il server (rete intercettata) ──────────────────────
  await pageA.waitForTimeout(3000); // lascia arrivare gli ultimi poll
  const e2eeBodies = netStrings.filter((s) => s.startsWith("e2ee.v1."));
  log("Il server ha visto buste e2ee.v1", e2eeBodies.length >= 4, `${e2eeBodies.length} buste`);
  const leakedAB = netStrings.some((s) => s.includes(SECRET_AB));
  const leakedBA = netStrings.some((s) => s.includes(SECRET_BA));
  log("Il segreto A→B non transita mai in chiaro", !leakedAB);
  log("Il segreto B→A non transita mai in chiaro", !leakedBA);
  const leakedPlainA = netStrings.some((s) => s.includes(DM_PLAIN_A));
  const leakedPlainB = netStrings.some((s) => s.includes(DM_PLAIN_B));
  log("Il messaggio DM di A non transita mai in chiaro", !leakedPlainA);
  log("Il messaggio DM di B non transita mai in chiaro", !leakedPlainB);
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
    return out;
  });
  log("Crypto: round-trip busta con chiave giusta", cryptoChecks.selfRoundTrip);
  log("Crypto: formato e2ee.v1", cryptoChecks.format);
  log("Crypto: terzo utente non decifra", cryptoChecks.thirdPartyFails);
  log("Crypto: byte manomesso → tag fallito", cryptoChecks.tamperFails);

  // Modalità demo: torna alle chat locali intatte, poi di nuovo reale
  await pageA.getByRole("button", { name: "Indietro" }).click();
  await pageA.getByRole("button", { name: "Impostazioni" }).click();
  await pageA.getByText("Modalità demo").waitFor({ timeout: 10000 });
  await pageA.getByText("Modalità demo").click();
  await pageA.getByRole("button", { name: "Indietro" }).click();
  await pageA.getByText("Sofia").first().waitFor({ timeout: 10000 });
  log("Modalità demo: chat locali intatte", true);
  await pageA.getByRole("button", { name: "Impostazioni" }).click();
  await pageA.getByText("Modalità demo").click();
  await pageA.getByRole("button", { name: "Indietro" }).click();
  await pageA.getByText("Gruppo Test", { exact: true }).first().waitFor({ timeout: 10000 });
  log("Ritorno alla modalità reale", true);
} catch (err) {
  log("ERRORE", false, String(err?.message ?? err));
  try {
    await pageA.screenshot({ path: "screenshots/real-error-a.png" });
  } catch {}
  try {
    await pageB.screenshot({ path: "screenshots/real-error-b.png" });
  } catch {}
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
if (consoleErrors.length) console.log("CONSOLE ERRORS:", consoleErrors.slice(0, 5));
if (pageErrors.length) console.log("PAGE ERRORS:", pageErrors.slice(0, 5));
process.exit(failed.length ? 1 : 0);

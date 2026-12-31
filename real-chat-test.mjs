// FulgorChat — chat vera, test E2E (lotto 2; il lotto 3 lo estende).
// Due contesti browser = due utenti reali contro il dev server con auth ON
// (porta 8081, PGLite) e email/password abilitata SOLO in locale
// (src/lib/auth/email-password.ts: in repo resta false — mai da pushare).
// Uso: node real-chat-test.mjs
// Better Auth accetta come trusted origin solo il loopback sulla porta 8080:
// il browser manderebbe Origin 8081 (header vietato, non sovrascrivibile via
// route.continue), quindi le POST /api/auth/* sono inoltrate via fetch di
// Node con Origin 8080 (quirk solo di test; in produzione vale
// BETTER_AUTH_URL).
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
  await pageA.screenshot({ path: "screenshots/real-signup.png" });
  await onboard(pageA, A);
  log("A onboarding handle", true, `@${A.handle}`);
  await pageA.waitForTimeout(1500);

  // B si iscrive + onboarding
  await signup(pageB, B);
  log("B signup → onboarding", true);
  await onboard(pageB, B);
  log("B onboarding handle", true, `@${B.handle}`);
  await pageB.waitForTimeout(1500);

  // A trova B e apre il DM
  await openNewChat(pageA, B.handle);
  await pageA.getByText(`@${B.handle}`).first().waitFor({ timeout: 10000 });
  log("A trova B per handle", true);
  await pageA.getByText(`@${B.handle}`).first().click();
  await pageA.getByPlaceholder("Messaggio").waitFor({ timeout: 10000 });
  log("A apre il DM con B", true);

  // A invia, B riceve entro il poll
  await sendInThread(pageA, "Ciao Bob, chat vera!");
  log("A invia il messaggio", true);
  await pageB.getByText(A.name, { exact: true }).first().waitFor({ timeout: 15000 });
  log("B vede la conversazione in lista", true);
  await pageB.screenshot({ path: "screenshots/real-chat-list.png" });
  await pageB.getByText(A.name, { exact: true }).first().click();
  await pageB.getByText("Ciao Bob, chat vera!").waitFor({ timeout: 10000 });
  log("B riceve il messaggio di A", true);

  // B legge → A vede la spunta di lettura
  await pageA.locator('[aria-label="Visto"]').first().waitFor({ timeout: 20000 });
  log("A vede la ricevuta di lettura", true);

  // Indicatore di digitazione: A digita, B lo vede nell'header del thread
  await pageA.getByPlaceholder("Messaggio").fill("sto scrivendo");
  await pageB.getByText(`${A.name} sta scrivendo…`).waitFor({ timeout: 10000 });
  log("B vede 'sta scrivendo…'", true);
  await pageA.getByPlaceholder("Messaggio").fill("");
  await pageA.screenshot({ path: "screenshots/real-exchange.png" });

  // B risponde, A riceve
  await sendInThread(pageB, "Ciao Alice, ti leggo!");
  await pageA.getByText("Ciao Alice, ti leggo!").waitFor({ timeout: 15000 });
  log("A riceve la risposta di B", true);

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
  await sendInThread(pageA, "Ciao gruppo!");
  await pageB.getByRole("button", { name: "Indietro" }).click();
  await pageB.getByText("Gruppo Test", { exact: true }).first().waitFor({ timeout: 15000 });
  log("B vede il gruppo in lista", true);
  await pageB.getByText("Gruppo Test", { exact: true }).first().click();
  await pageB.getByText("Ciao gruppo!").waitFor({ timeout: 10000 });
  log("B riceve il messaggio di gruppo", true);
  await pageB.screenshot({ path: "screenshots/real-group.png" });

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

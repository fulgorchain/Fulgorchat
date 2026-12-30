// Group P tests: @menzioni nei gruppi.
// Playwright, viewport mobile 390x844, dev server 127.0.0.1:8080.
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

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

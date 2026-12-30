// Group C tests: create group, description, invite link, members, admins, send mode.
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

// Open group creation tab
await page.getByRole("button", { name: "Nuovo gruppo" }).click();
await page.waitForTimeout(500);
await page.getByPlaceholder("Es. Famiglia").fill("Test Squad");
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.getByRole("button", { name: /Liam Carter/ }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: /Crea gruppo/ }).click();
await page.waitForTimeout(600);
let t = await text();
log("group created and thread opens", t.includes("Test Squad"));

// Open info screen
await page.getByRole("button", { name: /Test Squad/ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("group info opens", t.includes("Info gruppo"));
log("invite link shown", t.includes("https://fulgor.chat/join/"));
log("participants listed", t.includes("Sofia M.") && t.includes("Liam Carter"));
log("admin badge for self", t.includes("Sei admin"));
log("send mode selector shown", t.includes("Chi può scrivere") && t.includes("Solo admin"));

// Edit description
await page.getByPlaceholder("Descrivi il gruppo").fill("Gruppo di prova");
await page.getByRole("button", { name: "Salva" }).click();
await page.waitForTimeout(400);
t = await text();
log("description saved (toast)", t.includes("Descrizione salvata"));

// Add a member
await page.getByRole("button", { name: "Aggiungi partecipanti" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Emma Wilson/ }).first().click();
await page.getByRole("button", { name: "Aggiungi partecipanti" }).last().click();
await page.waitForTimeout(500);
t = await text();
log("member added", t.includes("Emma Wilson") && t.includes("Partecipante aggiunto"));

// Make Sofia admin
await page.getByRole("button", { name: "Rendi admin" }).first().click();
await page.waitForTimeout(400);
t = await text();
log("admin promoted", t.includes("Rimuovi admin") && (t.match(/Amministratori/g) || []).length >= 1);

// Set send mode to admins only (user is admin, composer must still work)
await page.getByRole("button", { name: "Solo admin" }).click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Messaggio" }).click();
await page.waitForTimeout(500);
t = await text();
log("admin can still write in admins-only group", await page.getByPlaceholder("Messaggio").count() > 0);

// Demote self via localStorage, reload, composer must be blocked
await page.evaluate(() => {
  const chats = JSON.parse(localStorage.getItem("fc-chats") || "[]");
  const g = chats.find((c) => c.name === "Test Squad");
  if (g) g.admins = ["sofia"];
  localStorage.setItem("fc-chats", JSON.stringify(chats));
});
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Test Squad/ }).first().click();
await page.waitForTimeout(600);
t = await text();
log("non-admin composer blocked", t.includes("Solo gli amministratori possono scrivere"));
log("no message input when blocked", (await page.getByPlaceholder("Messaggio").count()) === 0);

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

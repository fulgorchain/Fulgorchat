// Group A tests: edit, message info, delete for me, info screen, disappearing, starred view.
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

// Open Sofia thread
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(600);
// Send a message to edit/delete
await page.getByPlaceholder("Messaggio").fill("ciao prova modifica");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
let t = await text();
log("message sent", t.includes("ciao prova modifica"));

// Long-press the message to open the action menu
const bubble = page.locator("text=ciao prova modifica").first();
const box = await bubble.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
t = await text();
log("action menu shows Edit", (await page.getByRole("button", { name: "Modifica" }).count()) > 0);
log("action menu shows Info", (await page.getByRole("button", { name: "Info messaggio" }).count()) > 0);

// Message info sheet
await page.getByRole("button", { name: "Info messaggio" }).click();
await page.waitForTimeout(400);
t = await text();
log("message info sheet shows Sent/Delivered/Read", t.includes("Inviato") && t.includes("Consegnato") && t.includes("Letto"), t.slice(0, 200));
await page.getByRole("button", { name: "Annulla" }).first().click();
await page.waitForTimeout(300);

// Edit the message (long-press again, then Edit)
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Modifica" }).click();
await page.waitForTimeout(400);
await page.locator("textarea").first().fill("ciao modificato");
await page.getByRole("button", { name: "Salva" }).click();
await page.waitForTimeout(500);
t = await text();
log("edited message shows new text + Modificato", t.includes("ciao modificato") && t.includes("Modificato"));

// Delete for me (long-press again, then trash -> Elimina per me)
const bubble2 = page.locator("text=ciao modificato").first();
const box2 = await bubble2.boundingBox();
await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Elimina" }).click();
await page.waitForTimeout(400);
t = await text();
log("delete confirm offers both options", t.includes("Elimina per me") && t.includes("Elimina per tutti"));
await page.getByRole("button", { name: "Elimina per me" }).click();
await page.waitForTimeout(500);
t = await text();
log("delete for me removes the message", !t.includes("ciao modificato"));

// Info screen: tap the name in the header
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("info screen opens", t.includes("Info contatto") && t.includes("Messaggi effimeri"));
log("info screen shows media/starred/wallpaper/mute/block", t.includes("Media condivisi") && t.includes("Messaggi importanti") && t.includes("Sfondo chat") && t.includes("Silenzia notifiche") && t.includes("Blocca"));

// Disappearing messages: set 24h
await page.getByRole("button", { name: "24 ore" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Messaggio" }).click();
await page.waitForTimeout(500);
t = await text();
log("disappearing banner in thread", t.includes("Messaggi effimeri: spariscono dopo 24 ore"));

// Starred view: star a message, then info -> starred
const seed = page.locator("text=Ti ho appena mandato i contratti").first();
const sbox = await seed.boundingBox();
await page.mouse.move(sbox.x + sbox.width / 2, sbox.y + sbox.height / 2);
await page.mouse.down();
await page.waitForTimeout(600);
await page.mouse.up();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Speciale" }).first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Sofia M\./ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("starred count shown in info", /Messaggi importanti\s*1/.test(t), t.slice(0, 300));
await page.getByRole("button", { name: /Messaggi importanti/ }).first().click();
await page.waitForTimeout(500);
t = await text();
log("starred screen lists the message", t.includes("Messaggi importanti") && t.includes("contratti"));

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

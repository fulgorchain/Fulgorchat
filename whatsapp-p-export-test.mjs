// Group P tests: export chat (Esporta chat) — 1:1 + group, download .txt,
// view-once / deleted messages never leak content.
import { chromium } from "playwright";
import { writeFileSync, readFileSync } from "node:fs";

const BASE = "http://127.0.0.1:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

// Tiny 1x1 PNG for the view-once photo.
writeFileSync(
  "/tmp/p-export-photo.png",
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 30000 });
await page.waitForTimeout(800);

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

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);

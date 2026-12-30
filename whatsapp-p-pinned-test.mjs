// Group P tests: pinned messages in chat (max 3, pinned bar, jump, unpin, persistence).
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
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

await browser.close();
const fails = results.filter(([s]) => s === "FAIL").length;
console.log(`\nTOTAL: ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);

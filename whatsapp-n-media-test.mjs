// Lotto 3 (worker N): visualizza una volta + posizione in tempo reale.
import { chromium } from "playwright";

const BASE = process.env.FC_BASE ?? "http://localhost:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + detail : ""}`);
};

const browser = await chromium.launch();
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
// Retry loop: other workers reload the dev page while testing, which drops
// the in-memory editor state; re-do the (fast) send flow if that happens.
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
await page.screenshot({ path: "screenshots/lotto3-03-viewonce.png" });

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
await page.screenshot({ path: "screenshots/lotto3-04-livelocation.png" });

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

console.log("\n--- console errors ---");
console.log(JSON.stringify(consoleErrors, null, 2));
console.log("--- page errors ---");
console.log(JSON.stringify(pageErrors, null, 2));
console.log(`\nTOTAL: ${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();

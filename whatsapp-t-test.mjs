// Flip camera tests: switch front/rear camera live during a video call.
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

// Stub getUserMedia: mock tracks that report the requested facingMode.
// window.__gumCalls records every requested facingMode; setting
// window.__flipFail makes the "environment" request reject (no rear camera).
await page.addInitScript(() => {
  window.__gumCalls = [];
  window.__flipFail = false;
  const makeVideoTrack = (facing) => {
    const tr = {
      kind: "video",
      enabled: true,
      readyState: "live",
      stop() {
        tr.readyState = "ended";
      },
      getSettings() {
        return { facingMode: facing };
      },
    };
    return tr;
  };
  const makeAudioTrack = () => ({ kind: "audio", enabled: true, readyState: "live", stop() {} });
  if (navigator.mediaDevices) {
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const v = constraints?.video;
      const facing = v && typeof v === "object" && v.facingMode ? String(v.facingMode) : "user";
      window.__gumCalls.push(facing);
      if (window.__flipFail && facing === "environment") throw new Error("no rear camera");
      const videoTrack = v ? makeVideoTrack(facing) : null;
      const audioTrack = makeAudioTrack();
      const tracks = [...(videoTrack ? [videoTrack] : []), audioTrack];
      return {
        getTracks: () => tracks,
        getVideoTracks: () => (videoTrack ? [videoTrack] : []),
        getAudioTracks: () => [audioTrack],
      };
    };
  }
});

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// Start a video call from the Calls tab (first contact's video button)
await page.getByRole("button", { name: "Chiamate" }).click();
await page.waitForTimeout(500);
const videoBtns = await page.getByRole("button", { name: "Videochiamata", exact: true }).count();
log("video call buttons in calls tab", videoBtns > 0, `count=${videoBtns}`);
await page.getByRole("button", { name: "Videochiamata", exact: true }).nth(0).click();
await page.waitForTimeout(1500);
let t = await text();
log("video call screen opens", t.includes("In chiamata"), t.slice(0, 150));
log("flip button present in video call", (await page.getByRole("button", { name: "Gira fotocamera" }).count()) === 1);
log("front camera label shown", t.includes("Fotocamera anteriore"));
const mirroredBefore = await page.evaluate(() => document.querySelector("video")?.style.transform || "");
log("front preview is mirrored", mirroredBefore === "scaleX(-1)", `transform=${mirroredBefore}`);
const gumCalls1 = await page.evaluate(() => window.__gumCalls);
log("initial acquisition requested front camera", gumCalls1.includes("user"), JSON.stringify(gumCalls1));

// Flip to rear camera
await page.getByRole("button", { name: "Gira fotocamera" }).click();
await page.waitForTimeout(600);
t = await text();
log("rear camera label shown after flip", t.includes("Fotocamera posteriore"), t.slice(0, 150));
const mirroredAfter = await page.evaluate(() => document.querySelector("video")?.style.transform || "");
log("rear preview is NOT mirrored", mirroredAfter === "", `transform=${mirroredAfter}`);
const gumCalls2 = await page.evaluate(() => window.__gumCalls);
log("flip re-acquired with rear facingMode", gumCalls2.includes("environment"), JSON.stringify(gumCalls2));
log("call still live after flip", t.includes("In chiamata"));

// Screenshot: call screen with the flip button (rear active, gold highlight)
await page.screenshot({ path: "screenshots/lotto4-24-flip.png" });

// Flip back to front
await page.getByRole("button", { name: "Gira fotocamera" }).click();
await page.waitForTimeout(600);
t = await text();
log("front camera label shown after flipping back", t.includes("Fotocamera anteriore"));
const mirroredBack = await page.evaluate(() => document.querySelector("video")?.style.transform || "");
log("front preview mirrored again", mirroredBack === "scaleX(-1)", `transform=${mirroredBack}`);

// Failure path: rear camera unavailable -> toast, call stays on front
await page.evaluate(() => {
  window.__flipFail = true;
});
await page.getByRole("button", { name: "Gira fotocamera" }).click();
await page.waitForTimeout(500);
t = await text();
log("flip failure shows toast", t.includes("Impossibile cambiare fotocamera"), t.slice(0, 200));
log("still on front camera after failed flip", t.includes("Fotocamera anteriore"));
log("call still live after failed flip", t.includes("In chiamata"));
await page.evaluate(() => {
  window.__flipFail = false;
});

// End the video call
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(600);

// Audio-only call: no flip button, no camera label
await page.getByRole("button", { name: "Chiamate" }).click().catch(() => {});
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Chiamata", exact: true }).nth(0).click();
await page.waitForTimeout(1500);
t = await text();
log("audio call screen opens", t.includes("In chiamata"), t.slice(0, 150));
log("no flip button in audio-only call", (await page.getByRole("button", { name: "Gira fotocamera" }).count()) === 0);
log("no camera label in audio-only call", !t.includes("Fotocamera anteriore") && !t.includes("Fotocamera posteriore"));
await page.getByRole("button", { name: "Termina" }).click();
await page.waitForTimeout(500);

await browser.close();
console.log("DONE", JSON.stringify(results.map((r) => r.slice(0, 2))));

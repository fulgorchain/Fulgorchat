// Group P tests: icona Mercato crypto in lista chat + foglio listino CoinGecko
// + interruttore Impostazioni (default ON, persistente).
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:8080/";
const results = [];
const log = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + String(detail).slice(0, 200) : ""}`);
};

const COINS = [
  ["bitcoin", "Bitcoin", "btc", 67432.1, 2.34],
  ["ethereum", "Ethereum", "eth", 3521.55, -1.12],
  ["tether", "Tether", "usdt", 1, 0.01],
  ["binancecoin", "BNB", "bnb", 598.4, 0.87],
  ["solana", "Solana", "sol", 172.33, 4.56],
  ["ripple", "XRP", "xrp", 0.6234, -0.45],
  ["dogecoin", "Dogecoin", "doge", 0.1582, 3.21],
  ["cardano", "Cardano", "ada", 0.4512, -2.03],
  ["avalanche", "Avalanche", "avax", 36.78, 1.44],
  ["chainlink", "Chainlink", "link", 17.92, -0.88],
  ["polkadot", "Polkadot", "dot", 7.15, 0.32],
  ["tron", "TRON", "trx", 0.1187, 0.05],
  ["polygon", "Polygon", "matic", 0.7231, -1.77],
  ["litecoin", "Litecoin", "ltc", 84.2, 1.09],
  ["cosmos", "Cosmos", "atom", 9.41, -0.64],
  ["uniswap", "Uniswap", "uni", 11.28, 2.01],
  ["stellar", "Stellar", "xlm", 0.1123, -0.21],
  ["filecoin", "Filecoin", "fil", 5.67, 0.98],
  ["aptos", "Aptos", "apt", 8.93, -3.12],
  ["arbitrum", "Arbitrum", "arb", 1.24, 1.55],
].map(([id, name, symbol, price, change]) => ({
  id,
  name,
  symbol,
  image: `https://assets.coingecko.com/coins/images/${id}.png`,
  current_price: price,
  price_change_percentage_24h: change,
}));
const COINS_JSON = JSON.stringify(COINS);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(() => {
  window.__openCalls = [];
  window.open = (url, target, features) => {
    window.__openCalls.push({ url, target, features });
    return null;
  };
});
await page.route("**/api.coingecko.com/**", (route) =>
  route.fulfill({ status: 200, contentType: "application/json", body: COINS_JSON }),
);
const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const marketBtn = () => page.getByRole("button", { name: "Mercato crypto", exact: true });
const sheet = () => page.locator(".fixed.inset-0.z-50");
const closeBtn = () => sheet().locator("header button");
const goSettings = async () => {
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Impostazioni" }).first().click();
  await page.waitForTimeout(500);
};
const backToChats = async () => {
  await page.getByRole("button", { name: "Indietro" }).first().click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(500);
};

await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);

// 1. Icona visibile di default, vicino a Community
log("icona Mercato visibile di default", (await marketBtn().count()) === 1);
const orderOk = await page.evaluate(() => {
  const btns = [...document.querySelectorAll("button")];
  const comm = btns.find((b) => b.textContent?.includes("Community"));
  const mkt = btns.find((b) => b.getAttribute("aria-label") === "Mercato crypto");
  if (!comm || !mkt) return false;
  return comm.compareDocumentPosition(mkt) & Node.DOCUMENT_POSITION_FOLLOWING ? true : false;
});
log("icona Mercato dopo la riga Community", orderOk);

// 2. Tocco -> foglio aperto DENTRO l'app, nessuna nuova scheda
await marketBtn().click();
await page.waitForTimeout(1200);
log("foglio Mercato crypto aperto in-app", (await sheet().count()) === 1 && (await text()).includes("Mercato crypto"));
log("nessuna nuova scheda aperta", page.context().pages().length === 1);
log("X di chiusura ben visibile", (await closeBtn().count()) === 1 && (await closeBtn().boundingBox().then((b) => (b ? b.width : 0))) >= 44);

// 3. Listino caricato: 20 crypto con prezzo e variazione
const t = await text();
log("listino con 20 crypto", t.includes("Bitcoin") && t.includes("Ethereum") && t.includes("Arbitrum"));
log("prezzo formattato in USD", t.includes("$67,432.10") && t.includes("$3,521.55"));
log("variazione 24h mostrata", t.includes("+2.34%") && t.includes("-1.12%"));

// Screenshot: foglio aperto con X visibile
await page.screenshot({ path: "screenshots/lotto4-16-market.png" });
log("screenshot lotto4-16-market.png", true);

// 4. "Apri CoinMarketCap" -> window.open con l'URL giusto
await page.getByRole("button", { name: "Apri CoinMarketCap" }).click();
await page.waitForTimeout(400);
const openCalls = await page.evaluate(() => window.__openCalls);
log(
  "Apri CoinMarketCap chiama window.open con coinmarketcap.com",
  openCalls.some((c) => c.url === "https://coinmarketcap.com" && c.target === "_blank"),
  JSON.stringify(openCalls),
);
log("riga onesta sul sito non incorporabile", t.includes("non si può incorporare") || (await text()).includes("non si può incorporare"));

// 5. X chiude il foglio all'istante
await closeBtn().click();
await page.waitForTimeout(400);
log("X chiude il foglio", (await sheet().count()) === 0);

// 6. Toggle OFF in Impostazioni -> icona sparita; toggle ON -> ricompare
await goSettings();
const row = page.getByRole("button", { name: "Icona mercato crypto" });
await row.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
log("voce Icona mercato crypto in Impostazioni", (await row.count()) === 1);
log("toggle ON di default", (await row.getAttribute("aria-pressed")) === "true");
await row.click();
await page.waitForTimeout(400);
log("toggle OFF", (await row.getAttribute("aria-pressed")) === "false");
await backToChats();
log("icona sparita con toggle OFF", (await marketBtn().count()) === 0);
// Persistenza OFF dopo reload
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
log("icona resta nascosta dopo reload (OFF persistente)", (await marketBtn().count()) === 0);
// Riattiva
await goSettings();
const row2 = page.getByRole("button", { name: "Icona mercato crypto" });
await row2.scrollIntoViewIfNeeded();
await row2.click();
await page.waitForTimeout(400);
log("toggle ON di nuovo", (await row2.getAttribute("aria-pressed")) === "true");
await backToChats();
log("icona ricompare con toggle ON", (await marketBtn().count()) === 1);
await page.reload({ waitUntil: "networkidle" });
await page.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
log("icona presente dopo reload (ON persistente)", (await marketBtn().count()) === 1);

// ---- Pagina 2: errore API -> messaggio onesto + Riprova ----
const page2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page2.route("**/api.coingecko.com/**", (route) => route.fulfill({ status: 500, body: "errore" }));
await page2.goto(BASE, { waitUntil: "networkidle" });
await page2.getByText("FulgorChat").first().waitFor({ timeout: 10000 });
await page2.waitForTimeout(800);
await page2.getByRole("button", { name: "Mercato crypto", exact: true }).click();
await page2.waitForTimeout(1200);
let t2 = await page2.locator("body").innerText();
log("errore API: messaggio onesto", t2.includes("Non è stato possibile caricare il listino"));
log("errore API: pulsante Riprova", (await page2.getByRole("button", { name: "Riprova" }).count()) === 1);
await page2.unroute("**/api.coingecko.com/**");
await page2.route("**/api.coingecko.com/**", (route) =>
  route.fulfill({ status: 200, contentType: "application/json", body: COINS_JSON }),
);
await page2.getByRole("button", { name: "Riprova" }).click();
await page2.waitForTimeout(1200);
t2 = await page2.locator("body").innerText();
log("Riprova carica il listino", t2.includes("Bitcoin") && t2.includes("$67,432.10"));
await browser.close();

const fails = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - fails}/${results.length} PASS`);
process.exit(fails ? 1 : 0);

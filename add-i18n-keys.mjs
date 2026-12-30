// Adds new i18n keys to all 15 packs in src/lib/i18n.ts.
// Usage: node add-i18n-keys.mjs new-keys.json
// new-keys.json: { "keyName": { "it": "...", "en": "...", "es": "...", "fr": "...", "de": "...", "pt": "..." }, ... }
// Languages without a translation get the English text (the runtime falls back to Italian for missing keys,
// but every pack is typed Record<CopyKey, string> so all keys must exist).
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("usage: node add-i18n-keys.mjs <keys.json>");
  process.exit(1);
}
const keys = JSON.parse(readFileSync(file, "utf8"));
const path = "src/lib/i18n.ts";
let src = readFileSync(path, "utf8");

const PACKS = ["it", "en", "es", "fr", "de", "pt", "zh", "ja", "ru", "ar", "hi", "ko", "tr", "nl", "pl"];
// Split the file into pack segments by the pack declarations.
const starts = PACKS.map((lang) => {
  const re = lang === "it" ? /^const it = \{$/m : new RegExp(`^const ${lang}: Record<CopyKey, string> = \\{$`, "m");
  const m = src.match(re);
  if (!m || m.index === undefined) throw new Error(`pack ${lang} not found`);
  return { lang, index: m.index };
}).sort((a, b) => a.index - b.index);

let out = "";
let cursor = 0;
for (let i = 0; i < starts.length; i++) {
  const { lang, index } = starts[i];
  const end = i + 1 < starts.length ? starts[i + 1].index : src.length;
  const segment = src.slice(index, end);
  // Anchor: the deleteMsg line, present once in every pack.
  const anchor = segment.match(/^  deleteMsg: ".*",\r?$/m);
  if (!anchor || anchor.index === undefined) throw new Error(`anchor deleteMsg not found in pack ${lang}`);
  const insertAt = anchor.index + anchor[0].length;
  const lines = Object.entries(keys)
    .map(([key, vals]) => {
      const v = vals[lang] ?? vals.en ?? vals.it;
      return `  ${key}: ${JSON.stringify(v)},`;
    })
    .join("\n");
  out += src.slice(cursor, index) + segment.slice(0, insertAt) + "\n" + lines + segment.slice(insertAt);
  cursor = end;
}
out += src.slice(cursor);
writeFileSync(path, out);
console.log(`added ${Object.keys(keys).length} keys to ${PACKS.length} packs`);

/**
 * FulgorChat — crittografia end-to-end delle chat 1:1 (lotto 2b).
 *
 * Disegno (docs/real-chat-design.md, sezione E2EE):
 * - Chiave identità per utente per dispositivo: coppia ECDH P-256 (WebCrypto).
 *   Privata in localStorage (`fc-e2ee-priv`, stessa classe di custodia della
 *   chiave wallet `fc-key`); pubblica (JWK) pubblicata sul server
 *   (`public_keys`, via `publishPublicKey`). Nuovo dispositivo = nuova coppia.
 * - Chiave di chat: ECDH(privata mia, pubblica peer) → HKDF-SHA256 →
 *   AES-256-GCM. La chiave derivata è deterministica per coppia di identità,
 *   quindi una rotazione della chiave del peer non brucia i vecchi messaggi:
 *   il portachiavi locale (`fc-e2ee-keyring`) conserva le vecchie chiavi
 *   pubbliche del peer e la decifratura le prova in ordine (corrente prima).
 * - Messaggi: AES-GCM, IV casuale 96 bit, formato
 *   `e2ee.v1.<iv-base64url>.<ct-base64url>`. Il server vede solo cifrato.
 * - Media: chiave casuale per file, byte cifrati AES-GCM; chiave+IV viaggiano
 *   dentro il corpo cifrato JSON `{mediaUrl, mediaKey, mediaIv}`.
 * - Gruppi: NESSUNA cifratura — i corpi restano in chiaro sul server.
 *
 * Limiti onesti (fase 1, vedi il design doc):
 * - Niente forward secrecy (ECDH statico): chiave dispositivo rubata →
 *   vecchi messaggi esposti. Ratchet = fase 2.
 * - Niente verifica chiavi fuori banda (trust-on-first-use via elenco server:
 *   un server compromesso potrebbe fare MITM). Numeri di sicurezza = fase 2.
 * - Chiavi legate al dispositivo, nessun backup in fase 1.
 * - Metadati visibili al server (chi parla con chi, quando, dimensioni).
 */
import {
  getPublicKey as getPublicKeyFn,
  publishPublicKey as publishPublicKeyFn,
} from "@/lib/chat/server";

export const E2EE_PREFIX = "e2ee.v1.";
export const E2EE_PRIV_KEY = "fc-e2ee-priv";
export const E2EE_PUB_FP_KEY = "fc-e2ee-pub-fp";
export const E2EE_KEYRING_KEY = "fc-e2ee-keyring";

/** HKDF fisso: il segreto ECDH è già unico per coppia di identità. */
const HKDF_SALT = new TextEncoder().encode("fulgorchat-e2ee-v1");
const HKDF_INFO = new TextEncoder().encode("fulgorchat-chat-key-v1");

export function isE2eePacked(body: string | null | undefined): boolean {
  return typeof body === "string" && body.startsWith(E2EE_PREFIX);
}

// ── base64url (senza padding) ─────────────────────────────────────────────

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

export function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

// ── Chiave identità ────────────────────────────────────────────────────────

export type IdentityKeyPair = {
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
};

export async function generateIdentityKeyPair(): Promise<IdentityKeyPair> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveKey"],
  );
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { publicJwk, privateJwk };
}

/** JWK canonica (solo i campi che definiscono la chiave) per impronta e confronti. */
export function canonicalPublicJwk(jwk: JsonWebKey): string {
  return JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
}

export async function publicKeyFingerprint(jwk: JsonWebKey): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonicalPublicJwk(jwk)),
  );
  return b64urlEncode(new Uint8Array(digest));
}

function isValidPublicJwk(value: unknown): value is JsonWebKey {
  const o = value as Record<string, unknown> | null;
  const b64url43 = /^[A-Za-z0-9_-]{43}$/;
  return (
    !!o &&
    o.kty === "EC" &&
    o.crv === "P-256" &&
    typeof o.x === "string" &&
    typeof o.y === "string" &&
    b64url43.test(o.x) &&
    b64url43.test(o.y)
  );
}

/**
 * Identità del dispositivo: la genera al primo uso e la conserva in
 * localStorage — coppia intera (la pubblica non è ricavabile dalla privata
 * con WebCrypto senza un giro di ECDH). La privata vive in `fc-e2ee-priv`,
 * stessa classe di custodia della chiave wallet `fc-key`.
 */
export async function getOrCreateIdentity(): Promise<IdentityKeyPair> {
  const storedPair = localStorage.getItem(`${E2EE_PRIV_KEY}:pair`);
  if (storedPair) {
    try {
      const parsed = JSON.parse(storedPair) as IdentityKeyPair;
      if (isValidPublicJwk(parsed.publicJwk) && parsed.privateJwk?.kty === "EC") {
        await crypto.subtle.importKey(
          "jwk",
          parsed.privateJwk,
          { name: "ECDH", namedCurve: "P-256" },
          true,
          ["deriveKey"],
        );
        return parsed;
      }
    } catch {
      // Coppia corrotta: si rigenera sotto.
    }
  }
  const pair = await generateIdentityKeyPair();
  localStorage.setItem(`${E2EE_PRIV_KEY}:pair`, JSON.stringify(pair));
  localStorage.setItem(E2EE_PRIV_KEY, JSON.stringify(pair.privateJwk));
  return pair;
}

export async function getMyPublicKeyJwk(): Promise<JsonWebKey> {
  return (await getOrCreateIdentity()).publicJwk;
}

/**
 * Genera l'identità se manca e la pubblica sul server (una sola volta per
 * impronta: se l'impronta pubblicata è già quella corrente non si rifà la
 * chiamata). Da chiamare all'ingresso in modalità reale, dopo l'onboarding.
 */
export async function ensureE2eeIdentity(): Promise<{
  publicJwk: JsonWebKey;
  published: boolean;
}> {
  const { publicJwk } = await getOrCreateIdentity();
  const fp = await publicKeyFingerprint(publicJwk);
  if (localStorage.getItem(E2EE_PUB_FP_KEY) === fp) {
    return { publicJwk, published: true };
  }
  await publishPublicKeyFn({ data: { publicKeyJwk: canonicalPublicJwk(publicJwk) } });
  localStorage.setItem(E2EE_PUB_FP_KEY, fp);
  return { publicJwk, published: true };
}

// ── Portachiavi del peer (rotazione) ───────────────────────────────────────

type Keyring = Record<string, string[]>;

function readKeyring(): Keyring {
  try {
    return (JSON.parse(localStorage.getItem(E2EE_KEYRING_KEY) ?? "{}") ?? {}) as Keyring;
  } catch {
    return {};
  }
}

/** Ricorda una chiave pubblica del peer (la più recente prima, max 5). */
export function rememberPeerKey(peerUserId: string, publicJwk: JsonWebKey | string | null): void {
  if (!peerUserId || !publicJwk) return;
  let canonical: string;
  try {
    canonical =
      typeof publicJwk === "string"
        ? canonicalPublicJwk(JSON.parse(publicJwk) as JsonWebKey)
        : canonicalPublicJwk(publicJwk);
  } catch {
    return;
  }
  const ring = readKeyring();
  const list = ring[peerUserId] ?? [];
  const next = [canonical, ...list.filter((k) => k !== canonical)].slice(0, 5);
  ring[peerUserId] = next;
  try {
    localStorage.setItem(E2EE_KEYRING_KEY, JSON.stringify(ring));
  } catch {
    /* storage pieno: il portachiavi è un extra, non blocca la chat */
  }
}

/** Chiavi candidate per decifrare (corrente prima, poi le vecchie). */
export function peerKeyCandidates(
  peerUserId: string,
  current: JsonWebKey | string | null,
): JsonWebKey[] {
  const out: JsonWebKey[] = [];
  const seen = new Set<string>();
  const push = (raw: string | JsonWebKey | null) => {
    if (!raw) return;
    try {
      const canonical =
        typeof raw === "string"
          ? canonicalPublicJwk(JSON.parse(raw) as JsonWebKey)
          : canonicalPublicJwk(raw);
      if (seen.has(canonical)) return;
      seen.add(canonical);
      out.push(JSON.parse(canonical) as JsonWebKey);
    } catch {
      /* chiave malformata: si salta */
    }
  };
  push(current);
  for (const k of readKeyring()[peerUserId] ?? []) push(k);
  return out;
}

// ── Chiave di chat ─────────────────────────────────────────────────────────

const chatKeyCache = new Map<string, CryptoKey>();

export async function deriveChatKey(
  myPrivateJwk: JsonWebKey,
  myPublicFingerprint: string,
  peerPublicJwk: JsonWebKey,
): Promise<CryptoKey> {
  // La chiave derivata dipende da entrambe le identità: la cache è
  // indicizzata dalla coppia (impronta mia, chiave pubblica del peer).
  const cacheKey = `${myPublicFingerprint}:${canonicalPublicJwk(peerPublicJwk)}`;
  const cached = chatKeyCache.get(cacheKey);
  if (cached) return cached;
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    myPrivateJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveKey"],
  );
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    peerPublicJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  // ECDH → chiave HKDF (il segreto condiviso grezzo diventa il materiale
  // della chiave HKDF), poi HKDF-SHA256 → AES-256. Due deriveKey: la
  // privata ha uso "deriveKey" soltanto, quindi niente deriveBits.
  const hkdfBase = await crypto.subtle.deriveKey(
    { name: "ECDH", public: publicKey },
    privateKey,
    { name: "HKDF" },
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: HKDF_SALT, info: HKDF_INFO },
    hkdfBase,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  chatKeyCache.set(cacheKey, key);
  return key;
}

// ── Buste dei messaggi ─────────────────────────────────────────────────────

export async function encryptWithChatKey(plain: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(plain),
    ),
  );
  return `${E2EE_PREFIX}${b64urlEncode(iv)}.${b64urlEncode(ct)}`;
}

export async function decryptWithChatKey(packed: string, key: CryptoKey): Promise<string> {
  const rest = packed.slice(E2EE_PREFIX.length);
  const dot = rest.indexOf(".");
  if (dot <= 0) throw new Error("Formato E2EE non valido");
  const iv = b64urlDecode(rest.slice(0, dot));
  const ct = b64urlDecode(rest.slice(dot + 1));
  if (iv.length !== 12) throw new Error("Formato E2EE non valido");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  return new TextDecoder().decode(plain);
}

export class E2eeNoPeerKeyError extends Error {
  constructor() {
    super("Il peer non ha una chiave pubblica E2EE");
    this.name = "E2eeNoPeerKeyError";
  }
}

export function isNoPeerKeyError(err: unknown): boolean {
  return err instanceof E2eeNoPeerKeyError;
}

/** Cifra un testo per il peer (solo DM). La chiave del peer è obbligatoria. */
export async function encryptForPeer(
  plain: string,
  peerUserId: string,
  peerPublicJwk: JsonWebKey | string,
): Promise<string> {
  const identity = await getOrCreateIdentity();
  const peerJwk =
    typeof peerPublicJwk === "string"
      ? (JSON.parse(peerPublicJwk) as JsonWebKey)
      : peerPublicJwk;
  if (!isValidPublicJwk(peerJwk)) throw new E2eeNoPeerKeyError();
  rememberPeerKey(peerUserId, peerJwk);
  const myFp = await publicKeyFingerprint(identity.publicJwk);
  const key = await deriveChatKey(identity.privateJwk, myFp, peerJwk);
  return encryptWithChatKey(plain, key);
}

/**
 * Decifra un corpo `e2ee.v1.…` con la chiave di chat: prova la chiave
 * pubblica corrente del peer e poi le vecchie del portachiavi (rotazione).
 * Lancia se nessuna chiave apre la busta (tag AES-GCM fallito o formato
 * non valido).
 */
export async function decryptFromPeer(
  packed: string,
  peerUserId: string,
  peerPublicKeyJwk: JsonWebKey | string | null,
): Promise<string> {
  const identity = await getOrCreateIdentity();
  const myFp = await publicKeyFingerprint(identity.publicJwk);
  const candidates = peerKeyCandidates(peerUserId, peerPublicKeyJwk);
  let lastErr: unknown = null;
  for (const candidate of candidates) {
    try {
      const key = await deriveChatKey(identity.privateJwk, myFp, candidate);
      return await decryptWithChatKey(packed, key);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error("Nessuna chiave per decifrare");
}

// ── Media ──────────────────────────────────────────────────────────────────

export async function encryptMediaBytes(bytes: Uint8Array<ArrayBuffer>): Promise<{
  ciphertext: Uint8Array<ArrayBuffer>;
  key: string;
  iv: string;
}> {
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, [
    "encrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes),
  );
  return { ciphertext, key: b64urlEncode(rawKey), iv: b64urlEncode(iv) };
}

export async function decryptMediaBytes(
  ciphertext: Uint8Array<ArrayBuffer>,
  key: string,
  iv: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    b64urlDecode(key),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64urlDecode(iv) },
    cryptoKey,
    ciphertext,
  );
  return new Uint8Array(plain);
}

/** Chiave pubblica del peer dal server (una tantum, quando non è già nota). */
export async function fetchPeerPublicKey(peerUserId: string): Promise<string | null> {
  try {
    const res = await getPublicKeyFn({ data: { userId: peerUserId } });
    return res.publicKeyJwk;
  } catch {
    return null;
  }
}

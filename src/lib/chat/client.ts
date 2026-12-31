/**
 * FulgorChat — chat vera, integrazione client (lotto 2 + 2b).
 *
 * Mappa i tipi del server (`src/lib/chat/server.ts`) sui tipi esistenti
 * dell'app (`Chat`/`Msg` in `src/routes/index.tsx`) così tutto il rendering
 * esistente (bolle, ricevute, citazioni) viene riutilizzato. Contiene anche
 * il motore di sync (polling) e la compressione immagini lato client.
 *
 * E2EE (lotto 2b): il livello sync ha UN SOLO punto di passaggio per i testi
 * (`sealOutgoing` / `openIncoming` sotto) — ogni body in uscita/entrata
 * (messaggi e anteprime in lista) transita da lì. Nelle chat 1:1 i corpi
 * sono cifrati AES-GCM con la chiave di chat (ECDH + HKDF, vedi
 * `src/lib/chat/crypto.ts`); nei gruppi restano in chiaro sul server.
 * Il meccanismo locale `sealText`/`openText` (chiave dispositivo `fc-secret`)
 * è un'altra cosa: cifra solo in locale, NON è E2EE.
 */
import { useEffect, useRef } from "react";
import {
  getMessages as getMessagesFn,
  listConversations as listConversationsFn,
  sync as syncFn,
  uploadImage as uploadImageFn,
  type getMe,
} from "@/lib/chat/server";
import {
  b64ToBytes,
  bytesToB64,
  decryptFromPeer,
  decryptMediaBytes,
  encryptForPeer,
  encryptMediaBytes,
  fetchPeerPublicKey,
  isE2eePacked,
  isNoPeerKeyError,
  E2eeNoPeerKeyError,
} from "@/lib/chat/crypto";

export { ensureE2eeIdentity } from "@/lib/chat/crypto";
export { isNoPeerKeyError, E2eeNoPeerKeyError };

/** Contesto E2EE di una conversazione: chi è il peer e con che chiave. */
export type E2eePeerCtx = {
  kind: "dm" | "group";
  peerUserId?: string;
  peerPublicKeyJwk?: string | null;
};

/**
 * Punto unico di passaggio per i testi IN USCITA. Nelle chat 1:1 cifra il
 * testo con la chiave di chat del peer e restituisce la busta
 * `e2ee.v1.…`; nei gruppi restituisce il testo in chiaro (i gruppi NON sono
 * E2EE). Se la chiave pubblica del peer non è nota la chiede una volta
 * all'elenco server; se il peer non ne ha ancora una, lancia
 * `E2eeNoPeerKeyError` — mai inviare in chiaro un DM per ripiego.
 */
export async function sealOutgoing(text: string, peer?: E2eePeerCtx | null): Promise<string> {
  if (!peer || peer.kind !== "dm") return text;
  let pub = peer.peerPublicKeyJwk ?? null;
  if (!pub && peer.peerUserId) {
    pub = await fetchPeerPublicKey(peer.peerUserId);
  }
  if (!pub) throw new E2eeNoPeerKeyError();
  return encryptForPeer(text, peer.peerUserId ?? "", pub);
}

/**
 * Punto unico di passaggio per i testi IN ENTRATA. Decifra le buste
 * `e2ee.v1.…` dei DM (prova la chiave corrente del peer e le vecchie del
 * portachiavi); testi in chiaro (gruppi, messaggi pre-E2EE) passano così
 * come sono. Lancia se una busta non si apre con nessuna chiave nota.
 */
export async function openIncoming(
  body: string | null | undefined,
  peer?: E2eePeerCtx | null,
): Promise<string> {
  const text = body ?? "";
  if (!text || !peer || peer.kind !== "dm" || !isE2eePacked(text)) return text;
  return decryptFromPeer(text, peer.peerUserId ?? "", peer.peerPublicKeyJwk ?? null);
}

/** Profilo reale come lo restituisce `getMe()`. */
export type RealProfile = NonNullable<
  Awaited<ReturnType<typeof getMe>>["profile"]
> & { onboarded: boolean };

export type ServerConversation = Awaited<
  ReturnType<typeof listConversationsFn>
>[number];
export type ServerMessage = Awaited<
  ReturnType<typeof getMessagesFn>
>["messages"][number];
export type SyncBatch = Awaited<ReturnType<typeof syncFn>>;

/** Ricevuta locale per un messaggio mio: la migliore tra le ricevute altrui. */
export function receiptOf(
  msg: ServerMessage,
): "sent" | "delivered" | "read" | undefined {
  const rs = msg.receipts ?? [];
  if (rs.some((r) => r.status === "read")) return "read";
  if (rs.some((r) => r.status === "delivered")) return "delivered";
  return "sent";
}

/** Sottoinsieme di `Msg` usato per i messaggi reali. */
export type RealMsg = {
  id: string;
  mine: boolean;
  text?: string;
  kind?: "photo";
  mediaUrl?: string;
  receipt?: "sent" | "delivered" | "read";
  sentAt: number;
  replyTo?: { id: string; sender: string; snippet: string; kind: string };
};

/**
 * Mappa un messaggio server su `Msg` (stessa forma usata dalla demo).
 * `myUserId` decide `mine`; per i messaggi altrui la ricevuta resta vuota.
 * `peer` è il contesto E2EE della conversazione (DM: chiave del peer;
 * gruppo: niente cifratura). `unreadable` è l'etichetta localizzata per una
 * busta che non si apre su questo dispositivo. I media dei DM arrivano come
 * busta JSON cifrata `{mediaUrl, mediaKey, mediaIv}`: i byte si scaricano
 * dal Blob e si decifrano qui, e `mediaUrl` diventa un object URL locale.
 */
export async function toMsg(
  msg: ServerMessage,
  myUserId: string,
  peer?: E2eePeerCtx | null,
  labels?: { unreadable?: string },
): Promise<RealMsg> {
  const mine = msg.senderId === myUserId;
  const out: RealMsg = {
    id: msg.id,
    mine,
    sentAt: msg.createdAtMs,
  };
  const unreadable = labels?.unreadable ?? "🔒";
  if (msg.kind === "image") {
    out.kind = "photo";
    out.text = "";
    if (peer?.kind === "dm" && isE2eePacked(msg.body)) {
      // Media E2EE: la busta cifrata porta URL + chiave + IV del file.
      try {
        const env = JSON.parse(await openIncoming(msg.body, peer)) as {
          mediaUrl?: string;
          mediaKey?: string;
          mediaIv?: string;
          text?: string;
        };
        if (env.mediaUrl && env.mediaKey && env.mediaIv) {
          out.mediaUrl = await openMedia(env.mediaUrl, env.mediaKey, env.mediaIv);
          out.text = env.text ?? "";
        } else {
          out.text = unreadable;
        }
      } catch {
        out.mediaUrl = undefined;
        out.text = unreadable;
      }
    } else {
      out.mediaUrl = msg.mediaUrl ?? undefined;
    }
  } else {
    try {
      out.text = await openIncoming(msg.body, peer);
    } catch {
      out.text = unreadable;
    }
  }
  if (mine) out.receipt = receiptOf(msg);
  if (msg.replyTo) {
    let snippet = "";
    try {
      snippet = await openIncoming(msg.replyBody, peer);
    } catch {
      snippet = unreadable;
    }
    out.replyTo = {
      id: msg.replyTo,
      sender: msg.replySenderHandle ?? msg.senderHandle ?? "",
      snippet,
      kind: "text",
    };
  }
  return out;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const head = (parts[0] ?? "?").charAt(0);
  const tail = parts.length > 1 ? (parts[parts.length - 1] ?? "").charAt(0) : "";
  return (head + tail).toUpperCase() || "?";
}

function fmtTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Mappa una conversazione server su `Chat`. `imageLabel` è la stringa
 * localizzata per l'anteprima di un'immagine (es. "Foto"); `unreadableLabel`
 * quella per un'anteprima cifrata che non si apre su questo dispositivo.
 * L'anteprima dell'ultimo messaggio dei DM viene decifrata in locale con
 * la chiave di chat del peer; quella dei gruppi resta in chiaro. Il `Chat`
 * restituito porta con sé `peerPublicKey`/`peerUserId` per cifrare gli
 * invii successivi senza round-trip extra.
 */
export async function toChat(
  conv: ServerConversation,
  myUserId: string,
  imageLabel: string,
  unreadableLabel = "🔒",
): Promise<{
  id: string;
  name?: string;
  initials: string;
  av: string;
  handle?: string;
  peerPublicKey?: string | null;
  peerUserId?: string;
  previewRaw?: string;
  timeRaw?: string;
  unread: number;
  online?: boolean;
  group?: boolean;
  members?: number;
  photo?: string;
  messages: never[];
}> {
  const isGroup = conv.kind === "group";
  const peer = conv.peer;
  const name = isGroup
    ? (conv.name ?? "Gruppo")
    : (peer?.displayName ?? peer?.handle ?? "?");
  const lm = conv.lastMessage;
  const peerCtx: E2eePeerCtx | null = isGroup
    ? { kind: "group" }
    : peer
      ? { kind: "dm", peerUserId: peer.userId, peerPublicKeyJwk: peer.publicKeyJwk }
      : null;
  let previewRaw: string | undefined;
  if (lm) {
    if (lm.kind === "image") {
      previewRaw = imageLabel;
    } else {
      let text: string;
      try {
        text = await openIncoming(lm.body, peerCtx);
      } catch {
        text = unreadableLabel;
      }
      previewRaw =
        lm.senderId === myUserId
          ? text
          : `${peer?.displayName ?? peer?.handle ?? ""}: ${text}`.trim();
    }
  }
  return {
    id: conv.id,
    name,
    initials: initialsOf(name),
    av: "",
    handle: peer?.handle ?? undefined,
    peerPublicKey: peer?.publicKeyJwk ?? null,
    peerUserId: peer?.userId,
    previewRaw,
    timeRaw: lm ? fmtTime(lm.createdAtMs) : undefined,
    unread: conv.unreadCount,
    online: isGroup ? undefined : (peer?.online ?? false),
    group: isGroup || undefined,
    members: isGroup ? conv.memberCount : undefined,
    photo: isGroup ? (conv.photo ?? undefined) : (peer ? undefined : undefined),
    messages: [],
  };
}

// ── Sync engine ────────────────────────────────────────────────────────────

const POLL_VISIBLE_MS = 2_500;
const POLL_HIDDEN_MS = 10_000;

/**
 * Poll di `sync({since})` ogni 2,5 s (10 s a scheda nascosta), solo quando
 * `enabled` è vero (modalità reale). L'heartbeat presenza è incluso in
 * `sync` lato server. `onBatch` riceve ogni batch; `onError` gli errori
 * (il poll riprova al giro successivo senza perdere `since`).
 */
export function useRealtimeSync({
  enabled,
  onBatch,
  onError,
}: {
  enabled: boolean;
  onBatch: (batch: SyncBatch) => void;
  onError?: (err: unknown) => void;
}) {
  const sinceRef = useRef(0);
  const batchRef = useRef(onBatch);
  batchRef.current = onBatch;
  const errorRef = useRef(onError);
  errorRef.current = onError;

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: number | undefined;
    sinceRef.current = Date.now();
    const tick = async () => {
      if (stopped) return;
      try {
        const batch = await syncFn({ data: { since: sinceRef.current } });
        if (stopped) return;
        sinceRef.current = batch.nowMs;
        batchRef.current(batch);
      } catch (err) {
        errorRef.current?.(err);
      }
      if (!stopped) {
        timer = window.setTimeout(
          tick,
          document.hidden ? POLL_HIDDEN_MS : POLL_VISIBLE_MS,
        );
      }
    };
    // Primo giro subito: scalda anche le server function nel bundle client.
    void tick();
    const onVis = () => {
      // Al ritorno in primo piano il prossimo giro usa l'intervallo breve.
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [enabled]);
}

// ── Media ──────────────────────────────────────────────────────────────────

/**
 * Comprime un'immagine lato client (canvas, max ~1024 px lato lungo,
 * JPEG 0.8) e restituisce la data URL pronta per l'upload.
 */
export async function compressImage(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas non disponibile");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}

/** Upload di una data URL JPEG compressa via server function → Vercel Blob. */
export async function uploadChatImage(dataUrl: string): Promise<string> {
  const res = await uploadImageFn({ data: { dataUrl } });
  return res.url;
}

/**
 * Prepara un'immagine per l'upload in un DM: cifra i byte JPEG con una
 * chiave casuale per file (AES-GCM) e restituisce la data URL del cifrato —
 * da caricare con `uploadChatImage` (il Blob contiene byte cifrati, non un
 * JPEG: l'etichetta `image/jpeg` è solo il vettore di trasporto) — più
 * chiave e IV da mettere nella busta cifrata del messaggio. Nei gruppi
 * restituisce la data URL originale, senza cifratura.
 */
export async function encryptMediaForUpload(
  dataUrl: string,
  peer?: E2eePeerCtx | null,
): Promise<{ uploadDataUrl: string; mediaKey?: string; mediaIv?: string }> {
  if (!peer || peer.kind !== "dm") return { uploadDataUrl: dataUrl };
  const b64 = dataUrl.split(",", 2)[1] ?? "";
  const bytes = b64ToBytes(b64);
  const { ciphertext, key, iv } = await encryptMediaBytes(bytes);
  return {
    uploadDataUrl: `data:image/jpeg;base64,${bytesToB64(ciphertext)}`,
    mediaKey: key,
    mediaIv: iv,
  };
}

/** Scarica un media cifrato dal Blob e lo decifra in un object URL locale. */
export async function openMedia(mediaUrl: string, key: string, iv: string): Promise<string> {
  const res = await fetch(mediaUrl);
  if (!res.ok) throw new Error("Media non scaricabile");
  const ct = new Uint8Array(await res.arrayBuffer());
  const plain = await decryptMediaBytes(ct, key, iv);
  return URL.createObjectURL(new Blob([plain.buffer as ArrayBuffer], { type: "image/jpeg" }));
}

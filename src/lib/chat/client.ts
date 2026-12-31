/**
 * FulgorChat — chat vera, integrazione client (lotto 2).
 *
 * Mappa i tipi del server (`src/lib/chat/server.ts`) sui tipi esistenti
 * dell'app (`Chat`/`Msg` in `src/routes/index.tsx`) così tutto il rendering
 * esistente (bolle, ricevute, citazioni) viene riutilizzato. Contiene anche
 * il motore di sync (polling) e la compressione immagini lato client.
 *
 * Niente E2EE qui: la fase 1 è TLS + messaggi sul server. Però il livello
 * sync ha UN SOLO punto di passaggio per i testi (vedi `sealOutgoing` /
 * `openIncoming` sotto): il lotto 2b collegherà lì la cifratura end-to-end
 * delle chat 1:1 senza toccare il resto del codice.
 */
import { useEffect, useRef } from "react";
import {
  getMessages as getMessagesFn,
  listConversations as listConversationsFn,
  sync as syncFn,
  uploadImage as uploadImageFn,
  type getMe,
} from "@/lib/chat/server";

/**
 * Punto unico di passaggio per i testi IN USCITA (fase 1: identità — il
 * testo passa così com'è). Il lotto 2b collegherà qui la cifratura: ogni
 * body inviato al server e ogni anteprima locale devono transitare da
 * questa funzione, mai scrivere `body` grezzo altrove.
 */
export function sealOutgoing(text: string): string {
  return text;
}

/**
 * Punto unico di passaggio per i testi IN ENTRATA (fase 1: identità).
 * Ogni body letto dal server — messaggi e anteprime in lista — transita da
 * qui; il lotto 2b collegherà qui la decifratura.
 */
export function openIncoming(body: string | null | undefined): string {
  return body ?? "";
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
 */
export function toMsg(msg: ServerMessage, myUserId: string): RealMsg {
  const mine = msg.senderId === myUserId;
  const out: RealMsg = {
    id: msg.id,
    mine,
    sentAt: msg.createdAtMs,
  };
  if (msg.kind === "image") {
    out.kind = "photo";
    out.mediaUrl = msg.mediaUrl ?? undefined;
    out.text = "";
  } else {
    out.text = openIncoming(msg.body);
  }
  if (mine) out.receipt = receiptOf(msg);
  if (msg.replyTo) {
    out.replyTo = {
      id: msg.replyTo,
      sender: msg.replySenderHandle ?? msg.senderHandle ?? "",
      snippet: openIncoming(msg.replyBody),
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
 * localizzata per l'anteprima di un'immagine (es. "Foto").
 */
export function toChat(
  conv: ServerConversation,
  myUserId: string,
  imageLabel: string,
): {
  id: string;
  name?: string;
  initials: string;
  av: string;
  handle?: string;
  previewRaw?: string;
  timeRaw?: string;
  unread: number;
  online?: boolean;
  group?: boolean;
  members?: number;
  photo?: string;
  messages: never[];
} {
  const isGroup = conv.kind === "group";
  const peer = conv.peer;
  const name = isGroup
    ? (conv.name ?? "Gruppo")
    : (peer?.displayName ?? peer?.handle ?? "?");
  const lm = conv.lastMessage;
  return {
    id: conv.id,
    name,
    initials: initialsOf(name),
    av: "",
    handle: peer?.handle ?? undefined,
    previewRaw: lm
      ? lm.kind === "image"
        ? imageLabel
        : lm.senderId === myUserId
          ? openIncoming(lm.body)
          : `${peer?.displayName ?? peer?.handle ?? ""}: ${openIncoming(lm.body)}`.trim()
      : undefined,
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

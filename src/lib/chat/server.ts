/**
 * FulgorChat — chat vera, server functions (solo server).
 *
 * Ogni funzione usa `authMiddleware` e filtra OGNI query per il
 * `context.userId` verificato — mai un id mandato dal client.
 * I ritorni sono solo JSON semplice: gli istanti sono millisecondi epoch
 * (numeri), mai oggetti Date/BigInt (il layer db normalizza int8/date, ma
 * qui selezioniamo comunque epoch ms in SQL).
 *
 * Schema: migrations/0002_chat.sql (fonte unica). Disegno completo:
 * docs/real-chat-design.md.
 */
import { createServerFn } from "@tanstack/react-start";
import { put } from "@vercel/blob";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";

const HANDLE_RE = /^[a-z0-9_.]{3,20}$/;
const ONLINE_MS = 45_000;

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return e?.code === "23505" || /duplicate key/i.test(e?.message ?? "");
}

function normalizeHandle(raw: string): string {
  const handle = raw.trim().toLowerCase();
  if (!HANDLE_RE.test(handle)) {
    throw new Error(
      "Handle non valido: 3-20 caratteri, solo lettere minuscole, numeri, _ e .",
    );
  }
  return handle;
}

async function assertMember(
  sql: Awaited<ReturnType<typeof getSql>>,
  conversationId: string,
  userId: string,
): Promise<void> {
  const rows = await sql<{ n: number }>`select count(*)::bigint as n from conversation_members where conversation_id = ${conversationId} and user_id = ${userId}`;
  if (!rows[0] || rows[0].n === 0) {
    throw new Error("Conversazione non trovata");
  }
}

async function resolveHandles(
  sql: Awaited<ReturnType<typeof getSql>>,
  handles: string[],
): Promise<{ found: { userId: string; handle: string }[]; unknown: string[] }> {
  const wanted = [...new Set(handles.map((h) => h.trim().toLowerCase()).filter(Boolean))];
  const found: { userId: string; handle: string }[] = [];
  const unknown: string[] = [];
  for (const handle of wanted) {
    const rows = await sql<{ user_id: string; handle: string }>`
      select user_id, handle from profiles where lower(handle) = ${handle}`;
    if (rows[0]) found.push({ userId: rows[0].user_id, handle: rows[0].handle });
    else unknown.push(handle);
  }
  return { found, unknown };
}

async function findOrCreateDm(
  sql: Awaited<ReturnType<typeof getSql>>,
  me: string,
  peerId: string,
): Promise<string> {
  const existing = await sql<{ id: string }>`
    select c.id from conversations c
    join conversation_members m1 on m1.conversation_id = c.id and m1.user_id = ${me}
    join conversation_members m2 on m2.conversation_id = c.id and m2.user_id = ${peerId}
    where c.kind = 'dm'
      and (select count(*) from conversation_members where conversation_id = c.id) = 2`;
  if (existing[0]) return existing[0].id;
  const created = await sql<{ id: string }>`
    insert into conversations (kind, created_by) values ('dm', ${me}) returning id`;
  const id = created[0].id;
  await sql`insert into conversation_members (conversation_id, user_id, role) values (${id}, ${me}, 'admin'), (${id}, ${peerId}, 'member')`;
  return id;
}

type DbMessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_handle: string | null;
  sender_name: string | null;
  body: string;
  kind: string;
  media_url: string | null;
  reply_to: string | null;
  reply_body: string | null;
  reply_sender_handle: string | null;
  created_at_ms: number;
};

function toChatMessage(
  row: DbMessageRow,
  receipts: { userId: string; status: string; atMs: number }[],
) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    senderHandle: row.sender_handle,
    senderName: row.sender_name,
    body: row.body,
    kind: row.kind as "text" | "image",
    mediaUrl: row.media_url,
    replyTo: row.reply_to,
    replyBody: row.reply_body,
    replySenderHandle: row.reply_sender_handle,
    createdAtMs: row.created_at_ms,
    receipts,
  };
}

const MESSAGE_SELECT = `
  select m.id, m.conversation_id, m.sender_id,
    sp.handle as sender_handle, sp.display_name as sender_name,
    m.body, m.kind, m.media_url, m.reply_to,
    rm.body as reply_body, rp.handle as reply_sender_handle,
    floor(extract(epoch from m.created_at) * 1000)::bigint as created_at_ms
  from messages m
  left join profiles sp on sp.user_id = m.sender_id
  left join messages rm on rm.id = m.reply_to
  left join profiles rp on rp.user_id = rm.sender_id
`;

// ── Profilo ────────────────────────────────────────────────────────────────

export const getMe = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const users = await sql<{ id: string; name: string; email: string }>`
      select id, "name", email from "user" where id = ${context.userId}`;
    const user = users[0];
    if (!user) throw new Error("Utente non trovato");
    const profiles = await sql<{
      handle: string | null;
      display_name: string | null;
      avatar: string | null;
    }>`select handle, display_name, avatar from profiles where user_id = ${context.userId}`;
    const p = profiles[0] ?? null;
    return {
      userId: user.id,
      email: user.email,
      name: user.name,
      profile: p
        ? { handle: p.handle, displayName: p.display_name, avatar: p.avatar }
        : null,
      onboarded: Boolean(p?.handle),
    };
  });

const setProfileInput = z.object({
  handle: z.string().min(1).max(30),
  displayName: z.string().max(60),
  avatar: z.string().max(500).nullable().optional(),
});

export const setProfile = createServerFn({ method: "POST" })
  .validator((data: unknown) => setProfileInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const handle = normalizeHandle(data.handle);
    const displayName = data.displayName.trim().slice(0, 60) || handle;
    const avatar = data.avatar?.trim() || null;
    const sql = await getSql();
    try {
      await sql`
        insert into profiles (user_id, handle, display_name, avatar)
        values (${context.userId}, ${handle}, ${displayName}, ${avatar})
        on conflict (user_id) do update set
          handle = excluded.handle,
          display_name = excluded.display_name,
          avatar = excluded.avatar,
          updated_at = now()`;
    } catch (err) {
      if (isUniqueViolation(err)) throw new Error("Handle già in uso");
      throw err;
    }
    return { handle, displayName, avatar };
  });

const searchUsersInput = z.object({ q: z.string().min(1).max(50) });

export const searchUsers = createServerFn({ method: "GET" })
  .validator((data: unknown) => searchUsersInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const q = `%${data.q.trim().toLowerCase()}%`;
    const sql = await getSql();
    const rows = await sql<{
      user_id: string;
      handle: string;
      display_name: string | null;
      avatar: string | null;
      public_key_jwk: string | null;
    }>`
      select p.user_id, p.handle, p.display_name, p.avatar, pk.public_key_jwk
      from profiles p
      left join public_keys pk on pk.user_id = p.user_id
      where p.user_id <> ${context.userId}
        and p.handle is not null
        and (lower(p.handle) like ${q} or lower(p.display_name) like ${q})
      order by p.handle asc limit 20`;
    return rows.map((r) => ({
      userId: r.user_id,
      handle: r.handle,
      displayName: r.display_name,
      avatar: r.avatar,
      // Chiave pubblica E2EE del peer (null se non ha ancora pubblicato):
      // il client la usa per cifrare i DM senza round-trip extra.
      publicKeyJwk: r.public_key_jwk,
    }));
  });

// ── Chiavi pubbliche E2EE ──────────────────────────────────────────────────
// Elenco chiavi identità (migrations/0003_e2ee.sql): una riga per utente,
// l'ultima chiave pubblicata vince. Il server non vede mai le private.

const publishPublicKeyInput = z.object({
  publicKeyJwk: z.string().min(10).max(2000),
});

function isValidPublicJwk(value: unknown): value is Record<string, unknown> {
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

export const publishPublicKey = createServerFn({ method: "POST" })
  .validator((data: unknown) => publishPublicKeyInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data.publicKeyJwk);
    } catch {
      throw new Error("Chiave pubblica non valida");
    }
    if (!isValidPublicJwk(parsed)) {
      throw new Error("Chiave pubblica non valida");
    }
    const sql = await getSql();
    await sql`
      insert into public_keys (user_id, public_key_jwk)
      values (${context.userId}, ${data.publicKeyJwk})
      on conflict (user_id) do update set
        public_key_jwk = excluded.public_key_jwk,
        updated_at = now()`;
    return { ok: true };
  });

const getPublicKeyInput = z.object({ userId: z.string().min(1).max(100) });

export const getPublicKey = createServerFn({ method: "GET" })
  .validator((data: unknown) => getPublicKeyInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql<{ public_key_jwk: string }>`
      select public_key_jwk from public_keys where user_id = ${data.userId}`;
    return { publicKeyJwk: rows[0]?.public_key_jwk ?? null };
  });

// ── Conversazioni ──────────────────────────────────────────────────────────

export const listConversations = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = context.userId;
    const convs = await sql<{
      id: string;
      kind: string;
      name: string | null;
      photo: string | null;
      created_at_ms: number;
    }>`
      select c.id, c.kind, c.name, c.photo,
        floor(extract(epoch from c.created_at) * 1000)::bigint as created_at_ms
      from conversations c
      join conversation_members m on m.conversation_id = c.id
      where m.user_id = ${me}`;
    if (convs.length === 0) return [];

    const last = await sql<{
      conversation_id: string;
      id: string;
      sender_id: string;
      body: string;
      kind: string;
      created_at_ms: number;
    }>`
      select distinct on (m.conversation_id)
        m.conversation_id, m.id, m.sender_id, m.body, m.kind,
        floor(extract(epoch from m.created_at) * 1000)::bigint as created_at_ms
      from messages m
      where m.deleted_at is null
        and m.conversation_id in (select conversation_id from conversation_members where user_id = ${me})
      order by m.conversation_id, m.created_at desc, m.id desc`;

    const unread = await sql<{ conversation_id: string; n: number }>`
      select m.conversation_id, count(*)::bigint as n from messages m
      where m.sender_id <> ${me} and m.deleted_at is null
        and m.conversation_id in (select conversation_id from conversation_members where user_id = ${me})
        and not exists (
          select 1 from message_receipts r
          where r.message_id = m.id and r.user_id = ${me} and r.status = 'read')
      group by m.conversation_id`;

    const members = await sql<{
      conversation_id: string;
      user_id: string;
      handle: string | null;
      display_name: string | null;
      public_key_jwk: string | null;
      last_seen_ms: number | null;
    }>`
      select cm.conversation_id, cm.user_id, p.handle, p.display_name,
        pk.public_key_jwk,
        floor(extract(epoch from pr.last_seen_at) * 1000)::bigint as last_seen_ms
      from conversation_members cm
      left join profiles p on p.user_id = cm.user_id
      left join public_keys pk on pk.user_id = cm.user_id
      left join presence pr on pr.user_id = cm.user_id
      where cm.conversation_id in (select conversation_id from conversation_members where user_id = ${me})`;

    const now = Date.now();
    const lastByConv = new Map(last.map((m) => [m.conversation_id, m]));
    const unreadByConv = new Map(unread.map((u) => [u.conversation_id, u.n]));
    const membersByConv = new Map<string, typeof members>();
    for (const m of members) {
      const arr = membersByConv.get(m.conversation_id) ?? [];
      arr.push(m);
      membersByConv.set(m.conversation_id, arr);
    }

    return convs
      .map((c) => {
        const ms = membersByConv.get(c.id) ?? [];
        const peer =
          c.kind === "dm" ? ms.find((m) => m.user_id !== me) ?? null : null;
        const lm = lastByConv.get(c.id) ?? null;
        return {
          id: c.id,
          kind: c.kind as "dm" | "group",
          name: c.name,
          photo: c.photo,
          createdAtMs: c.created_at_ms,
          memberCount: ms.length,
          peer: peer
            ? {
                userId: peer.user_id,
                handle: peer.handle,
                displayName: peer.display_name,
                // Chiave pubblica E2EE del peer (null se non ha ancora
                // pubblicato): il client cifra i DM senza round-trip extra.
                publicKeyJwk: peer.public_key_jwk,
                online:
                  peer.last_seen_ms !== null &&
                  now - peer.last_seen_ms < ONLINE_MS,
                lastSeenMs: peer.last_seen_ms,
              }
            : null,
          lastMessage: lm
            ? {
                id: lm.id,
                senderId: lm.sender_id,
                body: lm.body,
                kind: lm.kind,
                createdAtMs: lm.created_at_ms,
              }
            : null,
          unreadCount: unreadByConv.get(c.id) ?? 0,
          sortMs: lm ? lm.created_at_ms : c.created_at_ms,
        };
      })
      .sort((a, b) => b.sortMs - a.sortMs)
      .map(({ sortMs: _sortMs, ...rest }) => rest);
  });

// ── Messaggi ───────────────────────────────────────────────────────────────

const getMessagesInput = z.object({
  conversationId: z.string().uuid(),
  before: z.number().int().positive().optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const getMessages = createServerFn({ method: "GET" })
  .validator((data: unknown) => getMessagesInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const limit = data.limit ?? 50;
    await assertMember(sql, data.conversationId, context.userId);

    const where: string[] = [
      "m.conversation_id = $1",
      "m.deleted_at is null",
    ];
    const params: unknown[] = [data.conversationId];
    if (data.before !== undefined) {
      params.push(data.before);
      where.push(`m.created_at < to_timestamp($${params.length} / 1000.0)`);
    }
    params.push(limit + 1);
    const limitParam = `$${params.length}`;

    const rows = await sql.query<DbMessageRow>(
      `${MESSAGE_SELECT} where ${where.join(" and ")} order by m.created_at desc, m.id desc limit ${limitParam}`,
      params,
    );
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);

    // Ricevute: stesso sottoinsieme di messaggi (stesso where, senza limit+1
    // ma con lo stesso filtro before) — niente parametri array.
    const receiptParams: unknown[] = [data.conversationId];
    const receiptWhere = ["m.conversation_id = $1", "m.deleted_at is null"];
    if (data.before !== undefined) {
      receiptParams.push(data.before);
      receiptWhere.push(`m.created_at < to_timestamp($${receiptParams.length} / 1000.0)`);
    }
    receiptParams.push(limit);
    const receiptRows = await sql.query<{
      message_id: string;
      user_id: string;
      status: string;
      at_ms: number;
    }>(
      `select r.message_id, r.user_id, r.status,
         floor(extract(epoch from r.at) * 1000)::bigint as at_ms
       from message_receipts r
       where r.message_id in (
         select id from messages m
         where ${receiptWhere.join(" and ")}
         order by m.created_at desc, m.id desc limit $${receiptParams.length}
       )`,
      receiptParams,
    );
    const receiptsByMsg = new Map<string, { userId: string; status: string; atMs: number }[]>();
    for (const r of receiptRows) {
      const arr = receiptsByMsg.get(r.message_id) ?? [];
      arr.push({ userId: r.user_id, status: r.status, atMs: r.at_ms });
      receiptsByMsg.set(r.message_id, arr);
    }

    return {
      messages: page
        .map((row) => toChatMessage(row, receiptsByMsg.get(row.id) ?? []))
        .reverse(),
      hasMore,
    };
  });

const sendMessageInput = z.object({
  conversationId: z.string().uuid().optional(),
  peerHandle: z.string().min(1).max(30).optional(),
  body: z.string().max(4000),
  kind: z.enum(["text", "image"]).optional(),
  mediaUrl: z.string().max(1000).optional(),
  replyTo: z.string().uuid().optional(),
});

export const sendMessage = createServerFn({ method: "POST" })
  .validator((data: unknown) => sendMessageInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const kind = data.kind ?? "text";
    const body = data.body.trim();
    if (kind === "text" && !body) throw new Error("Messaggio vuoto");
    if (kind === "image" && !data.mediaUrl) {
      throw new Error("Immagine senza URL");
    }
    if (data.mediaUrl && !/^https?:\/\//.test(data.mediaUrl)) {
      throw new Error("URL media non valido");
    }
    const sql = await getSql();
    const me = context.userId;

    let conversationId = data.conversationId ?? null;
    if (conversationId) {
      await assertMember(sql, conversationId, me);
    } else if (data.peerHandle) {
      const peerHandle = normalizeHandle(data.peerHandle);
      const peers = await sql<{ user_id: string }>`
        select user_id from profiles where lower(handle) = ${peerHandle}`;
      if (!peers[0]) throw new Error("Utente non trovato");
      if (peers[0].user_id === me) throw new Error("Non puoi scrivere a te stesso");
      conversationId = await findOrCreateDm(sql, me, peers[0].user_id);
    } else {
      throw new Error("Serve conversationId o peerHandle");
    }

    if (data.replyTo) {
      const target = await sql<{ n: number }>`
        select count(*)::bigint as n from messages
        where id = ${data.replyTo} and conversation_id = ${conversationId} and deleted_at is null`;
      if (!target[0] || target[0].n === 0) {
        throw new Error("Messaggio a cui rispondere non trovato");
      }
    }

    const inserted = await sql<DbMessageRow>`
      insert into messages (conversation_id, sender_id, body, kind, media_url, reply_to)
      values (${conversationId}, ${me}, ${body}, ${kind}, ${data.mediaUrl ?? null}, ${data.replyTo ?? null})
      returning id, conversation_id, sender_id, body, kind, media_url, reply_to,
        floor(extract(epoch from created_at) * 1000)::bigint as created_at_ms`;
    const row = inserted[0];

    // Consegna: ricevuta 'delivered' per gli altri membri.
    await sql`
      insert into message_receipts (message_id, user_id, status)
      select ${row.id}, user_id, 'delivered' from conversation_members
      where conversation_id = ${conversationId} and user_id <> ${me}
      on conflict (message_id, user_id) do nothing`;

    // Heartbeat presenza del mittente.
    await sql`
      insert into presence (user_id, status, last_seen_at)
      values (${me}, 'online', now())
      on conflict (user_id) do update set last_seen_at = now(), status = 'online'`;

    const full = await sql.query<DbMessageRow>(
      `${MESSAGE_SELECT} where m.id = $1`,
      [row.id],
    );
    return {
      conversationId,
      message: toChatMessage(full[0], []),
    };
  });

const markReadInput = z.object({
  conversationId: z.string().uuid(),
  upToMessageId: z.string().uuid(),
});

export const markRead = createServerFn({ method: "POST" })
  .validator((data: unknown) => markReadInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await assertMember(sql, data.conversationId, context.userId);
    const updated = await sql<{ message_id: string }>`
      insert into message_receipts (message_id, user_id, status, at)
      select m.id, ${context.userId}, 'read', now() from messages m
      where m.conversation_id = ${data.conversationId}
        and m.sender_id <> ${context.userId}
        and m.deleted_at is null
        and m.created_at <= (select created_at from messages where id = ${data.upToMessageId})
      on conflict (message_id, user_id) do update set status = 'read', at = now()
      returning message_id`;
    return { readCount: updated.length };
  });

const setTypingInput = z.object({
  conversationId: z.string().uuid(),
  typing: z.boolean(),
});

export const setTyping = createServerFn({ method: "POST" })
  .validator((data: unknown) => setTypingInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await assertMember(sql, data.conversationId, context.userId);
    if (data.typing) {
      await sql`
        insert into typing (conversation_id, user_id, updated_at)
        values (${data.conversationId}, ${context.userId}, now())
        on conflict (conversation_id, user_id) do update set updated_at = now()`;
    } else {
      await sql`
        delete from typing
        where conversation_id = ${data.conversationId} and user_id = ${context.userId}`;
    }
    return { ok: true };
  });

// ── Poll unico ─────────────────────────────────────────────────────────────

const syncInput = z.object({ since: z.number().int().min(0) });

export const sync = createServerFn({ method: "POST" })
  .validator((data: unknown) => syncInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = context.userId;
    const since = data.since;

    // Heartbeat presenza + pulizia pigra dei typing vecchi.
    await sql`
      insert into presence (user_id, status, last_seen_at)
      values (${me}, 'online', now())
      on conflict (user_id) do update set last_seen_at = now(), status = 'online'`;
    await sql`delete from typing where updated_at < now() - interval '8 seconds'`;

    const myConvsSql =
      "(select conversation_id from conversation_members where user_id = $2)";

    const messages = await sql.query<DbMessageRow>(
      `${MESSAGE_SELECT} where m.conversation_id in ${myConvsSql}
        and m.deleted_at is null
        and m.created_at > to_timestamp($1 / 1000.0)
       order by m.created_at asc, m.id asc limit 200`,
      [since, me],
    );

    const receiptRows = await sql<{
      message_id: string;
      conversation_id: string;
      user_id: string;
      status: string;
      at_ms: number;
    }>`
      select r.message_id, m.conversation_id, r.user_id, r.status,
        floor(extract(epoch from r.at) * 1000)::bigint as at_ms
      from message_receipts r
      join messages m on m.id = r.message_id
      where m.sender_id = ${me}
        and r.at > to_timestamp(${since} / 1000.0)
      order by r.at asc limit 200`;

    const typingRows = await sql.query<{
      conversation_id: string;
      user_id: string;
      handle: string | null;
      display_name: string | null;
    }>(
      `select t.conversation_id, t.user_id, p.handle, p.display_name
       from typing t
       left join profiles p on p.user_id = t.user_id
       where t.conversation_id in (select conversation_id from conversation_members where user_id = $1)
         and t.user_id <> $1
         and t.updated_at > now() - interval '8 seconds'`,
      [me],
    );

    const presenceRows = await sql.query<{
      user_id: string;
      last_seen_ms: number | null;
    }>(
      `select pr.user_id,
         floor(extract(epoch from pr.last_seen_at) * 1000)::bigint as last_seen_ms
       from presence pr
       where pr.user_id in (
         select user_id from conversation_members
         where conversation_id in (select conversation_id from conversation_members where user_id = $1)
       ) and pr.user_id <> $1`,
      [me],
    );

    const now = Date.now();

    return {
      nowMs: now,
      messages: messages.map((row) => toChatMessage(row, [])),
      receipts: receiptRows.map((r) => ({
        messageId: r.message_id,
        conversationId: r.conversation_id,
        userId: r.user_id,
        status: r.status as "delivered" | "read",
        atMs: r.at_ms,
      })),
      typing: typingRows.map((t) => ({
        conversationId: t.conversation_id,
        userId: t.user_id,
        handle: t.handle,
        displayName: t.display_name,
      })),
      presence: presenceRows.map((p) => ({
        userId: p.user_id,
        online: p.last_seen_ms !== null && now - p.last_seen_ms < ONLINE_MS,
        lastSeenMs: p.last_seen_ms,
      })),
    };
  });

// ── Gruppi ─────────────────────────────────────────────────────────────────

const createGroupInput = z.object({
  name: z.string().min(1).max(60),
  memberHandles: z.array(z.string().min(1).max(30)).max(100),
});

export const createGroup = createServerFn({ method: "POST" })
  .validator((data: unknown) => createGroupInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = context.userId;
    const name = data.name.trim().slice(0, 60);
    if (!name) throw new Error("Nome gruppo vuoto");
    const { found, unknown } = await resolveHandles(sql, data.memberHandles);
    const members = found.filter((f) => f.userId !== me);
    const created = await sql<{ id: string }>`
      insert into conversations (kind, name, created_by)
      values ('group', ${name}, ${me}) returning id`;
    const id = created[0].id;
    await sql`
      insert into conversation_members (conversation_id, user_id, role)
      values (${id}, ${me}, 'admin')`;
    for (const m of members) {
      await sql`
        insert into conversation_members (conversation_id, user_id, role)
        values (${id}, ${m.userId}, 'member')
        on conflict (conversation_id, user_id) do nothing`;
    }
    return {
      conversationId: id,
      addedHandles: members.map((m) => m.handle),
      unknownHandles: unknown,
    };
  });

const addMembersInput = z.object({
  conversationId: z.string().uuid(),
  memberHandles: z.array(z.string().min(1).max(30)).max(100),
});

export const addMembers = createServerFn({ method: "POST" })
  .validator((data: unknown) => addMembersInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await assertMember(sql, data.conversationId, context.userId);
    const { found, unknown } = await resolveHandles(sql, data.memberHandles);
    const added: string[] = [];
    for (const m of found) {
      if (m.userId === context.userId) continue;
      await sql`
        insert into conversation_members (conversation_id, user_id, role)
        values (${data.conversationId}, ${m.userId}, 'member')
        on conflict (conversation_id, user_id) do nothing`;
      added.push(m.handle);
    }
    return { addedHandles: added, unknownHandles: unknown };
  });

// ── Upload immagini (Vercel Blob) ──────────────────────────────────────────
// Il client comprime l'immagine (max ~1024 px, JPEG 0.8) e manda qui la data
// URL base64; il server la scrive sul Blob store con `put()` e restituisce
// l'URL pubblico, che poi viaggia come `mediaUrl` di un messaggio kind=image.
// `BLOB_READ_WRITE_TOKEN` è auto-iniettato da Vercel in produzione.
const uploadImageInput = z.object({
  dataUrl: z.string().min(1).max(8_000_000),
});

export const uploadImage = createServerFn({ method: "POST" })
  .validator((data: unknown) => uploadImageInput.parse(data))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
      data.dataUrl,
    );
    if (!m) throw new Error("Immagine non valida");
    const contentType = m[1];
    const bytes = Buffer.from(m[2], "base64");
    if (bytes.length === 0 || bytes.length > 6_000_000) {
      throw new Error("Immagine troppo grande");
    }
    const key = `chat/${context.userId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
    const blob = await put(key, bytes, {
      access: "public",
      contentType,
    });
    return { url: blob.url };
  });

-- FulgorChat — chat vera (fase 1). Schema applicativo, fonte unica.
-- Le tabelle Better Auth vivono in migrations/0001_auth.sql (copia di
-- migrations/auth/0001_auth.sql, non modificare).
--
-- profiles: handle pubblico unico (minuscolo, 3-20 caratteri [a-z0-9_.]).
-- conversations: 'dm' (2 membri) o 'group'.
-- messages: testo o immagine (media_url); reply_to per le risposte.
-- message_receipts: 'delivered' | 'read' per destinatario.
-- typing: righe piu' vecchie di ~8 s ignorate (pulizia pigra in sync).
-- presence: online se last_seen_at < 45 s; aggiornato dal polling.
-- push_subscriptions: solo per la fase 1b (notifiche push, web-push + VAPID).

create table if not exists profiles (
  user_id      text primary key references "user" ("id") on delete cascade,
  handle       text unique,
  display_name text,
  avatar       text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists conversations (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('dm', 'group')),
  name       text,
  photo      text,
  created_by text not null references "user" ("id"),
  created_at timestamptz not null default now()
);

create table if not exists conversation_members (
  conversation_id uuid not null references conversations (id) on delete cascade,
  user_id         text not null references "user" ("id") on delete cascade,
  role            text not null default 'member' check (role in ('admin', 'member')),
  joined_at       timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations (id) on delete cascade,
  sender_id       text not null references "user" ("id"),
  body            text not null default '',
  kind            text not null default 'text' check (kind in ('text', 'image')),
  media_url       text,
  reply_to        uuid references messages (id) on delete set null,
  created_at      timestamptz not null default now(),
  edited_at       timestamptz,
  deleted_at      timestamptz
);

create table if not exists message_receipts (
  message_id uuid not null references messages (id) on delete cascade,
  user_id    text not null references "user" ("id") on delete cascade,
  status     text not null check (status in ('delivered', 'read')),
  at         timestamptz not null default now(),
  primary key (message_id, user_id)
);

create table if not exists typing (
  conversation_id uuid not null references conversations (id) on delete cascade,
  user_id         text not null references "user" ("id") on delete cascade,
  updated_at      timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists presence (
  user_id      text primary key references "user" ("id") on delete cascade,
  status       text not null default 'online',
  last_seen_at timestamptz not null default now()
);

create table if not exists push_subscriptions (
  user_id    text not null references "user" ("id") on delete cascade,
  endpoint   text not null,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);

create index if not exists messages_conversation_created_idx
  on messages (conversation_id, created_at);
create index if not exists conversation_members_user_idx
  on conversation_members (user_id);
create index if not exists profiles_handle_idx
  on profiles (handle);

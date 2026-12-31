# FulgorChat — chat vera tra telefoni (disegno, fase 1)

Data: 2026-12-31. Istruzione di Fabrizio: "rendi l'app totalmente funzionante",
dopo aver scelto "Sì, rendi vera la chat tra telefoni".

## Stato di partenza

Oggi l'app è una demo su un solo telefono: chat, contatti e messaggi vivono solo
in `localStorage` (`fc-chats`, ecc.), auth e database sono OFF per scelta dello
scaffold Grok. Due persone reali non possono parlarsi.

## Scelta dell'architettura (perché questa)

Lo scaffold Grok contiene già tutto il necessario, pre-cablato e testato per
questo template — **usarlo, non reinventarlo**:

- **Auth**: Better Auth self-hosted in app su `/api/auth/*`, email/password
  (un flag in `src/lib/auth/email-password.ts`). Google/X passano dal broker
  Grok, che su Vercel non è disponibile (credenziali `GROK_AUTH_*` del deployer
  Grok) → per la fase 1 solo email/password. Niente altri metodi.
- **Database**: `src/lib/db.ts` — Neon Postgres quando `DATABASE_URL` è
  impostata, altrimenti PGLite (Postgres WASM in-process). Stessa API, stesse
  migrazioni. In dev si testa tutto contro PGLite; in produzione serve Neon.
- **Migrazioni**: `migrations/*.sql` è l'unica fonte dello schema. Vengono
  applicate a Neon al deploy (`npm run build` → `db:migrate`) e a PGLite
  all'avvio del dev server. Lo schema Better Auth sta in
  `migrations/auth/0001_auth.sql` e va copiato in `migrations/0001_auth.sql`
  (non modificarlo).
- **Server functions**: `createServerFn` + `authMiddleware`
  (`@/lib/auth/middleware`) su ogni funzione; ogni query filtrata per
  `context.userId` verificato — mai un id mandato dal client.
- **Tempo reale**: polling breve (2,5 s) verso le server functions. Vercel
  serverless (hobby) non tiene websocket aperti né connessioni SSE lunghe
  (limite 10 s): il polling è l'unico meccanismo onesto su questo hosting.
  Latenza tipica 0–3 s. Trade-off documentato, non nascosto.
- **Media**: Vercel Blob (store `fulgorchat-media`, id
  `store_8fes2iAuec4qWSxb`, regione fra1, pubblico, già creato e collegato al
  progetto; `BLOB_READ_WRITE_TOKEN` auto-iniettato da Vercel). Immagini
  compresse lato client (max ~1024 px, JPEG 0.8) prima dell'upload.

## Schema (migrations/0002_chat.sql)

- `profiles(user_id TEXT PK REFERENCES user(id), handle TEXT UNIQUE,
  display_name TEXT, avatar TEXT, created_at, updated_at)` — `handle` è il
  nome pubblico con cui ci si trova (minuscolo, unico, 3–20 caratteri,
  `[a-z0-9_.]`).
- `conversations(id UUID PK, kind TEXT 'dm'|'group', name TEXT, photo TEXT,
  created_by TEXT, created_at)`.
- `conversation_members(conversation_id, user_id, role 'admin'|'member',
  joined_at, PK(conversation_id, user_id))`.
- `messages(id UUID PK, conversation_id, sender_id, body TEXT,
  kind TEXT 'text'|'image', media_url TEXT, reply_to UUID NULL,
  created_at, edited_at NULL, deleted_at NULL)`.
- `message_receipts(message_id, user_id, status 'delivered'|'read', at,
  PK(message_id, user_id))`.
- `typing(conversation_id, user_id, updated_at, PK(...))` — righe più vecchie
  di ~8 s ignorate, pulizia pigra.
- `presence(user_id PK, status TEXT, last_seen_at)` — online se
  `last_seen_at` < 45 s; aggiornato dal polling (heartbeat).
- `push_subscriptions(user_id, endpoint TEXT PK, p256dh TEXT, auth TEXT,
  created_at)` — solo per la fase 1b (notifiche push, web-push + VAPID).
- Indici: `messages(conversation_id, created_at)`, `members(user_id)`.

## Server functions (src/lib/chat/server.ts, solo server)

Tutte con `authMiddleware`. Mai fidarsi di id dal client.

- `getMe` → profilo (handle, nome) + stato onboarding.
- `setProfile({handle, displayName})` → crea/aggiorna profilo, handle unico.
- `searchUsers({q})` → per handle/nome, senza sé stessi, solo utenti con profilo.
- `listConversations` → le mie conversazioni con ultimo messaggio, non letti,
  presenza del peer.
- `getMessages({conversationId, before?, limit})` → messaggi + ricevute.
- `sendMessage({conversationId?, peerHandle?, body, kind, mediaUrl, replyTo?})`
  → crea il dm se serve, inserisce il messaggio.
- `markRead({conversationId, upToMessageId})`.
- `setTyping({conversationId, typing})`.
- `sync({since})` → il poll unico: nuovi messaggi, ricevute, typing, presenza.
- `createGroup({name, memberHandles})` + gestione base membri.
- Upload immagini: `@vercel/blob` (`put` via server function con base64, o
  `upload()` client + `handleUpload` in route — scegliere in implementazione;
  fallback semplice: base64 via server function).

## Client (integrazione in src/routes/index.tsx + src/lib/chat/client.ts)

- Schermate iscrizione/accesso in stile app (dark/oro), con i18n in tutte e
  15 le lingue (usare lo stesso schema degli altri lotti).
- Iscrizione: email + password + handle + nome visualizzato. Accesso: email +
  password. Esci da Impostazioni (`<UserButton />` o `signOut()` da
  `@/lib/auth/client` — mai `authClient.signOut()` diretto).
- **Modalità demo intatta**: da disconnessi l'app resta esattamente com'è oggi
  (chat locali, zero regressioni per i test esistenti). Da connessi si vedono
  le conversazioni reali; un interruttore in Impostazioni ("Modalità demo",
  persistito in `fc-prefs`) torna ai dati locali. Mai cancellare
  silenziosamente le chat locali esistenti.
- Sync engine (`useRealtimeSync`): poll `sync` ogni 2,5 s (10 s a scheda
  nascosta), solo in modalità reale. I messaggi server vengono mappati sui
  tipi esistenti `Chat`/`Msg` così il rendering esistente è riutilizzato.
  Invio ottimistico + conferma server. `markRead` quando la chat è aperta.
  Indicatore "sta scrivendo" e pallino online dal polling.
- Diciture E2EE: solo dove è vero. La fase 1 era TLS + messaggi sul
  server (niente E2EE); dal lotto 2b le chat 1:1 sono E2EE (vedi sezione
  sopra) e i gruppi no — mai affermare E2EE per i gruppi, per la demo o
  per il meccanismo locale `sealText`/`openText`.

## Crittografia end-to-end delle chat 1:1 (lotto 2b)

Solo le chat 1:1 sono E2EE. I gruppi NON lo sono: i loro corpi restano in
chiaro sul server e l'UI non deve mai affermarlo (il bot Fulgor lo sa:
`CHAT_SYSTEM` dice "One-to-one chats are end-to-end encrypted; group chats
are not yet."). La sigla "(E2EE)" è stata tolta da `privateChat` in tutti i
15 pack i18n (in demo quella chat non è E2EE); in modalità reale la testata
della thread 1:1 mostra un badge vero (lucchetto + `e2eeBadge`) solo dove la
cifratura è attiva.

- **Chiave identità**: per utente per dispositivo, coppia ECDH P-256
  (WebCrypto), generata al primo uso in modalità reale (dopo l'onboarding).
  Privata in localStorage (`fc-e2ee-priv`, stessa custodia della chiave
  wallet `fc-key`); pubblica (JWK) pubblicata sul server
  (`migrations/0003_e2ee.sql`: `public_keys(user_id PK, public_key_jwk)`).
  Nuovo dispositivo = nuova coppia. Server functions: `publishPublicKey`,
  `getPublicKey`; la chiave del peer viaggia anche in `listConversations`
  (peer) e `searchUsers`, così il client non fa round-trip extra.
- **Chiave di chat**: ECDH(privata mia, pubblica peer) → HKDF-SHA256 →
  AES-256-GCM. Deterministica per coppia di identità: se il peer ruota la
  chiave, il portachiavi locale (`fc-e2ee-keyring`, max 5 chiavi per peer)
  conserva le vecchie e la decifratura le prova in ordine — i vecchi
  messaggi restano leggibili.
- **Messaggi**: AES-GCM, IV casuale 96 bit per messaggio, formato body
  `e2ee.v1.<iv-base64url>.<ct-base64url>`. Il server memorizza e inoltra
  solo cifrato (lo schema `messages.body TEXT` non cambia). Il client
  decifra dopo il fetch, prima di mappare su `Msg` — unico punto di
  passaggio `sealOutgoing` / `openIncoming` in `src/lib/chat/client.ts`
  (testi in uscita/entrata, anteprime in lista, citazioni). L'ottimistico
  mostra il testo in chiaro (è il mio messaggio); solo il body che va al
  server è cifrato. Se il peer non ha ancora una chiave pubblica l'invio
  fallisce con un avviso (`e2eePeerNoKey`): mai ripiegare in chiaro.
- **Media**: chiave casuale per file, byte cifrati AES-GCM, upload del
  cifrato su Blob (riusa `uploadImage`: il Blob contiene byte cifrati, non
  un JPEG — l'etichetta `image/jpeg` è solo il vettore di trasporto).
  Chiave+IV viaggiano dentro il corpo cifrato JSON
  (`{mediaUrl, mediaKey, mediaIv}`); il client scarica e decifra in locale.
- **Meccanismo locale `sealText`/`openText`** (chiave dispositivo
  `fc-secret`): resta com'è, cifra solo in locale — NON è E2EE e non viene
  presentato come tale.

### Limiti onesti (fase 1)

- **Niente forward secrecy**: ECDH statico — chiave dispositivo rubata →
  vecchi messaggi esposti. Ratchet (Double Ratchet) = fase 2.
- **Niente verifica chiavi fuori banda**: trust-on-first-use via elenco
  server — un server compromesso potrebbe fare MITM. Numeri di sicurezza
  (confronto impronte) = fase 2.
- **Chiavi legate al dispositivo, nessun backup** in fase 1: nuovo
  dispositivo = vecchi messaggi non leggibili lì. Inoltre l'elenco tiene
  una sola chiave per utente: se lo stesso account entra da due dispositivi,
  l'ultima chiave pubblicata vince e l'altro dispositivo non decifra i
  messaggi nuovi.
- **Metadati visibili al server**: chi parla con chi, quando, dimensioni
  dei messaggi (il contenuto no).
- **Gruppi non E2EE.**

### Test

`e2ee-test.mjs` (Playwright, contro il dev server 8081 con auth ON e
PGLite): due utenti si scambiano messaggi; le risposte delle server function
vengono intercettate e i `body` memorizzati risultano `e2ee.v1.…` senza mai
contenere il chiaro; un terzo utente con altre chiavi non decifra; la
manomissione di un byte fa fallire il tag AES-GCM; round-trip media a
livello crypto; i messaggi di gruppo restano in chiaro sul server.

## Cosa resta demo (onesto, non finto)

- **Wallet**: resta DEMO, etichettato DEMO. Trasferimenti Fulgor veri
  richiedono la chain vera, che non esiste ed è congelata dallo stop di
  Fabrizio del 2026-12-28.
- **Chiamate vocali/video**: UI simulata resta. WebRTC vero = fase 2 (la
  libreria P2P `src/lib/multiplayer` esiste già: segnalazione via `/api/rtc`,
  ma consegna solo se entrambi online — per le chiamate va bene, per i
  messaggi no).
- Funzioni demo-only (poll, richieste, cassa comune, regali, ecc.) restano
  locali finché non vengono portate sul server in una fase successiva.

## Accensione in produzione (passo esterno, dopo il codice)

Il codice viaggia con auth OFF finché il DB non c'è (altrimenti su Vercel
l'app userebbe PGLite in-memory e perderebbe utenti e sessioni a ogni cold
start). Ordine:

1. Creare lo store **Postgres su Vercel** (dashboard → Storage → Create →
   Postgres → collega al progetto `fulgorchat`): `DATABASE_URL` viene
   auto-collegata. Piano free Vercel Postgres (da verificare al momento:
   ~256 MB storage, ~60 h compute/mese — bastano per i primi utenti reali;
   il polling da 2,5 s con 2 utenti attivi è ampiamente dentro).
2. Impostare sul progetto Vercel (production):
   - `BETTER_AUTH_URL=https://fulgorchat.vercel.app` (obbligatorio: la
     allowlist dinamica di Better Auth non include `*.vercel.app`, senza
     questa var l'auth in produzione non funziona);
   - `BETTER_AUTH_SECRET` = 32 byte hex casuali (generare, mai committare);
   - `VITE_AUTH_ENABLED=true`.
3. Flip del flag in `.grok/app-env.json` (`"VITE_AUTH_ENABLED": "true"`) +
   push → il deploy applica le migrazioni (`db:migrate`) e l'auth si accende.
4. Verificare: iscrizione di due utenti reali, messaggio A→B, ricevuta di
   lettura.

Se la creazione via dashboard non fosse possibile, fallback = account Neon
diretto (nuovo account a nome di Fabrizio → serve la sua approvazione e la
verifica email) oppure Supabase (stesso discorso). Non creare account a suo
nome in silenzio.

## Test

- `real-chat-test.mjs` (Playwright, contro il dev server con PGLite): due
  contesti browser = due utenti; A si iscrive, B si iscrive, A trova B per
  handle, A invia, B riceve entro l'intervallo di poll, B legge → A vede la
  spunta di lettura; gruppo + messaggio; indicatore di digitazione.
- Regressioni verdi: wallet 28/28, group A 12/12, whatsapp-p 230/230.
- Typecheck + build di produzione OK. Screenshot del flusso reale verificati
  visivamente.

## Notifiche push (fase 1b, stretch)

Web-push + chiavi VAPID (gratis, nessun servizio esterno) + estensione di
`public/sw.js` (già esiste). Sottoscrizioni in `push_subscriptions`, invio
alla creazione di un messaggio. iOS richiede la PWA installata. Da fare solo
dopo che il cuore dei messaggi è verde.

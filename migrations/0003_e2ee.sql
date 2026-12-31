-- FulgorChat — E2EE chat 1:1 (lotto 2b). Elenco chiavi pubbliche identità.
--
-- Una riga per utente: la chiave pubblica ECDH P-256 (JWK) del dispositivo
-- che l'ha pubblicata per ultimo. Nuovo dispositivo = nuova coppia (i vecchi
-- messaggi non sono leggibili sul nuovo dispositivo: niente backup chiavi in
-- fase 1). L'elenco è leggibile da ogni utente autenticato: è il
-- trust-on-first-use della fase 1 (un server compromesso potrebbe fare MITM;
-- numeri di sicurezza = fase 2). Vedi docs/real-chat-design.md, sezione E2EE.
create table if not exists public_keys (
  user_id        text primary key references "user" ("id") on delete cascade,
  public_key_jwk text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

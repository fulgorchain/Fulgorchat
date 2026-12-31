# Schede store — FulgorChat 1.0.0

Testi pronti da copiare in Google Play Console e App Store Connect.
L'app è onesta così com'è: messaggistica con contatti di esempio sul
dispositivo + portafoglio DEMO (saldi simulati, niente soldi veri).
Quando arriverà la messaggistica reale tra telefoni, le schede andranno
aggiornate (niente più "esempio", nuova privacy policy).

- Nome app: **FulgorChat**
- ID pacchetto Android / Bundle ID iOS: `com.fulgorchain.fulgorchat`
- Versione: **1.0.0** (Android versionCode 1, iOS build 1)
- Sito / supporto: https://fulgorchat.vercel.app/
- Privacy policy (obbligatoria in entrambi gli store):
  https://fulgorchat.vercel.app/privacy.html
- Prezzo: gratuita, senza pubblicità, senza acquisti in-app.

## Google Play — descrizione breve (max 80 caratteri)

IT: `Chat con portafoglio Fulgor demo: messaggi, chiamate, sticker e temi.`
EN: `Chat with a demo Fulgor wallet: messages, calls, stickers, themes.`

## Google Play — descrizione lunga

### Italiano

FulgorChat — messaggi e portafoglio Fulgor

FulgorChat è l'app di messaggistica del progetto Fulgor e Fluxus.
Scrivi, chiama, invia foto, video, vocali, documenti e sticker;
organizza gruppi, canali e liste broadcast; personalizza ogni chat con
50 temi e 20 sfondi e regola la trasparenza dei fumetti.

In più, il portafoglio Fulgor integrato: invia e ricevi Fulgor, Fluxus
e stablecoin, guarda i Fluxus maturare in tempo reale, paga di persona
con QR, dividi le spese in gruppo e crea una cassa comune.

Questa versione è una demo: le chat di esempio sono sul tuo telefono
per provare tutte le funzioni, e i saldi del portafoglio sono simulati
— non sono soldi veri e non se ne possono mettere. Le chiavi e la seed
phrase restano solo sul tuo dispositivo.

Gratuita, senza pubblicità, senza acquisti in-app.

### English

FulgorChat — messages and Fulgor wallet

FulgorChat is the messaging app of the Fulgor and Fluxus project.
Chat, call, send photos, videos, voice notes, documents and stickers;
organise groups, channels and broadcast lists; personalise every chat
with 50 themes and 20 wallpapers and tune bubble transparency.

Plus the built-in Fulgor wallet: send and receive Fulgor, Fluxus and
stablecoins, watch Fluxus accrue in real time, pay in person with QR,
split bills in groups and run a shared pot.

This version is a demo: the sample chats live on your phone so you can
try every feature, and the wallet balances are simulated — not real
money, and none can be added. Your keys and seed phrase stay only on
your device.

Free, no ads, no in-app purchases.

## App Store (Apple) — descrizione (max 4000 caratteri)

Usare gli stessi testi della descrizione lunga Google Play, nella lingua
corrispondente. Testo promozionale (max 170 caratteri, solo iOS):

IT: `Messaggi, chiamate e portafoglio Fulgor demo: 50 temi, sticker, QR e cassa comune. Saldi simulati.`
EN: `Messages, calls and a demo Fulgor wallet: 50 themes, stickers, QR and shared pot. Simulated balances.`

## Categorie

- Google Play: Comunicazione (Communication)
- App Store: Social network (Social Networking)

## Parole chiave (solo iOS, max 100 caratteri)

`fulgor,chat,messaggi,wallet,fulgorchat,sticker,temi,fluxus` (55 caratteri)

## Classificazione contenuti

- Nessun acquisto in-app, nessun gioco d'azzardo, nessun account
  richiesto in 1.0.0, nessun denaro reale mosso.
- L'app contiene chat di esempio (non utenti reali) e un portafoglio
  demo con saldi simulati: rispondere "No" a ogni domanda su acquisti
  e denaro reale nei questionari di classificazione.
- ATTENZIONE per gli aggiornamenti futuri: quando arriverà la
  messaggistica reale tra utenti, la classificazione va rifatta
  (contenuti generati dagli utenti, interazione tra utenti).

## Note per il revisore Apple

L'app non richiede account e non muove soldi veri: il portafoglio è una
demo con saldi simulati, etichettata DEMO nell'app. Le chat sono di
esempio e vivono sul dispositivo. Se viene chiesto un account di prova,
rispondere che l'app non ne ha bisogno. La privacy policy è a
https://fulgorchat.vercel.app/privacy.html.

## Grafica (in store-assets/, pronta)

- Icona Play Store 512×512: `store-assets/play-icon-512.png`
- Immagine in evidenza 1024×500: `store-assets/feature-graphic-1024x500.png`
- Screenshot: `store-assets/screenshots/` — chat, thread, wallet
  (6,9" 1290×2796, 6,5" 1242×2688, 5,5" 1242×2208 per iOS;
  1080×1920 per Google Play). Sono schermate vere dell'app.

## Stato tecnico (31 dicembre 2026)

- Progetto Capacitor 9.2.1 in questa cartella (app
  `com.fulgorchain.fulgorchat`, piattaforme Android e iOS aggiunte,
  webDir `dist-capacitor` = build statica SPA di FulgorChat).
- La build SPA (`npm run build:capacitor`) è verificata: il pacchetto
  statico si apre e mostra chat e wallet (smoke test
  `store-spa-smoke.mjs`, 4/5 — un solo errore recuperabile di
  idratazione React #418 all'avvio a freddo, l'app si riprende da sola
  e funziona; documentato, non bloccante).
- AAB Android: toolchain installata in questa macchina (JDK 17, SDK
  Android 36, Gradle 9.8.2), MA la compilazione è BLOCCATA qui: i
  processi Java non raggiungono internet in questa sandbox
  (permesso `other_tcp` = Deny; Gradle non scarica le dipendenze).
  Vedi `store-release-checklist.md`, sezione Android, "BLOCCO AAB".
  Sblocco: cambiare il permesso in Muse, oppure compilare su un
  computer con internet normale.
- App iOS: serve un Mac con Xcode (qui non si può compilare).

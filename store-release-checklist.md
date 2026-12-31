# Release checklist — FulgorChat (store)

## Versioni (dove si cambiano)

| Cosa | File | Valore attuale |
|---|---|---|
| Versione app | `package.json` → `version` | 1.0.0 |
| Android versionName / versionCode | `android/app/build.gradle` | 1.0.0 / 1 |
| iOS version / build | `ios/App/App.xcodeproj/project.pbxproj` → `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` | 1.0.0 / 1 |

Regola: ad ogni release si alza `versionName`/`MARKETING_VERSION`
(1.0.0 → 1.0.1 → 1.1.0) e SEMPRE `versionCode`/`CURRENT_PROJECT_VERSION`
(+1 ogni build, mai riutilizzato).

## Prima di ogni release

- [ ] `npm run typecheck` e `npm run build` verdi
- [ ] `node wallet-test.mjs` 28/28 e `node store-spa-smoke.mjs` verde
- [ ] `npm run build:capacitor` e `npx cap sync` rifatti dopo l'ultimo
      cambiamento del codice web
- [ ] Privacy policy online e aggiornata:
      https://fulgorchat.vercel.app/privacy.html
- [ ] Schede store aggiornate se sono cambiate funzioni
      (`store-listings.md`)
- [ ] Screenshot rifatti se è cambiata la grafica
      (`store-assets/screenshots/`)

## Android (Google Play)

1. Compilare l'AAB: dentro `android/`: `./gradlew bundleRelease`
   (serve JDK 17 + Android SDK; l'output è
   `app/build/outputs/bundle/release/app-release.aab`).
2. Firmare: la chiave di firma (keystore) la crea Fabrizio sul suo
   computer e la custodisce lui; MAI committarla nel repo e MAI
   condividerla. In Play Console si usa Play App Signing con la chiave
   di upload di Fabrizio.
3. Caricare l'AAB in Play Console → nuova release → compilare la scheda
   (titolo, descrizioni, grafica da `store-assets/`) → questionario
   contenuti → inviare in revisione.

## iOS (App Store)

Serve un Mac con Xcode (su Linux non si può compilare).

1. Aprire `ios/App/App.xcworkspace` in Xcode.
2. In "Signing & Capabilities" impostare il team Apple Developer di
   Fabrizio e verificare che il Bundle ID sia
   `com.fulgorchain.fulgorchat`.
3. Product → Archive → Distribute App → App Store Connect → Upload.
4. In App Store Connect compilare la scheda (descrizioni, screenshot,
   parole chiave), il questionario contenuti e inviare in revisione.

## Account sviluppatore (li crea Fabrizio, non l'assistente)

- **Google Play Console** — 25 $ una tantum.
  play.google.com/console → crea account sviluppatore con l'account
  Google fulgorchain@gmail.com → paga 25 $ → verifica identità
  (documento). Senza questo account non si può pubblicare su Android.
- **Apple Developer Program** — 99 $/anno.
  developer.apple.com/programs/enroll → iscrizione come persona fisica
  con l'ID Apple di Fabrizio → paga 99 $/anno → verifica identità.
  Senza questo account non si può pubblicare su iOS. Serve anche per
  firmare l'app in Xcode (passo 2 sopra).

## PWA intanto (già pronta, senza store)

L'app si installa già dal sito https://fulgorchat.vercel.app/
(Android: "Installa app" / "Aggiungi a schermata Home"; iPhone:
Condividi → "Aggiungi a Home") senza passare dagli store.

## Note note

- Errore React #418 all'avvio a freddo del pacchetto statico SPA:
  l'app si riprende da sola e funziona; è un artefatto noto della
  modalità SPA di TanStack Start (shell vuota + idratazione), invisibile
  agli utenti. Non bloccante per gli store.
- La privacy policy va riaggiornata PRIMA di qualsiasi release che
  introduce account o messaggi su server (messaggistica reale).
- Le schede store vanno riaggiornate alla stessa occasione
  (niente più "chat di esempio", nuova classificazione contenuti per
  l'interazione tra utenti reali).

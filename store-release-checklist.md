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

1. Toolchain necessaria (verificata il 31 dicembre 2026 su questa
   macchina Linux):
   - JDK 17 (`openjdk-17-jdk-headless`, installato via apt).
   - Android SDK: `cmdline-tools` + `platform-tools` +
     `platforms;android-36` + `build-tools;36.0.0` in `~/Android`.
   - Gradle 9.8.2 (come da `android/gradle/wrapper/gradle-wrapper.properties`).
   - ATTENZIONE: `sdkmanager` NON funziona dietro il proxy di questa
     sandbox: le HTTPS di Java (`HttpURLConnection`) falliscono in
     `doTunneling` (verificato con un test Java minimo). I pacchetti
     SDK vanno scaricati con `curl` (che il proxy lo gestisce) e
     scompattati a mano nel layout SDK; stessa cosa per la distribuzione
     Gradle (la wrapper la scaricherebbe con Java e fallirebbe).
     Comandi usati qui (da `~/Android`):
     `curl -L -o platform-tools.zip
     https://dl.google.com/android/repository/platform-tools_r37.0.4-linux.zip`
     `curl -L -o platform-36.zip
     https://dl.google.com/android/repository/platform-36_r01.zip`
     `curl -L -o build-tools-36.zip
     https://dl.google.com/android/repository/build-tools_r36_linux.zip`
     `curl -L -o gradle-9.8.2-all.zip
     https://services.gradle.org/distributions/gradle-9.8.2-all.zip`
     poi scompattare in `platform-tools/`, `platforms/android-36/`,
     `build-tools/36.0.0/` e installare Gradle in
     `~/.gradle/wrapper/dists/gradle-9.8.2-all/`.
   - ATTENZIONE 2: Capacitor 9.2.1 genera `compileSdkVersion = 37` e
     `targetSdkVersion = 37` (`android/variables.gradle`), ma Google
     NON ha ancora pubblicato la piattaforma API 37: nessun computer
     può compilare con 37 oggi. Qui sono stati abbassati a 36 (valore
     corrente, conforme a Play che richiede 35+), con nota nel file.
     Ripristinare 37 quando Google pubblica la piattaforma.
   - ATTENZIONE 3 (verificato 31 dicembre 2026): il daemon Gradle
     NON parte in questa sandbox senza
     `GRADLE_OPTS="-Djava.net.preferIPv4Stack=true"` (fallisce con
     "Could not dispatch a message to the daemon": il client risolve
     localhost in IPv6 mentre il daemon ascolta su 127.0.0.1).
     Inoltre le impostazioni proxy di Gradle vanno nel file
     `gradle.properties` della GRADLE USER HOME, che qui è
     `/root/.gradle/gradle.properties` (Java gira come root e la sua
     `user.home` è `/root`, NON `$HOME`): il file in
     `~/.gradle/gradle.properties` viene IGNORATO.
   - BLOCCO AAB IN QUESTA SANDBOX (verificato 31 dicembre 2026):
     Gradle NON riesce a scaricare le dipendenze qui: i processi
     Java non raggiungono internet — l'egress proxy risponde alle
     richieste CONNECT di Java con il messaggio "muse: Other TCP
     connections is turned off for this assistant" (permesso
     `other_tcp` = Deny). Verificato con un test decisivo: lo stesso
     CONNECT in Python e con curl ottiene `HTTP/1.1 200 Connection
     Established`, mentre da Java (socket grezzo e HttpClient) ottiene
     il messaggio di blocco. L'errore di Gradle è "Could not GET ...
     gradle-9.4.1.pom" / "The server failed to respond with a valid
     HTTP response". La toolchain è installata e funzionante; a
     mancare è solo il download delle dipendenze. SBLOCCO (una delle
     due): (a) in Muse → Impostazioni → Permessi → "Direct network
     protocols" → `other_tcp` da Deny ad Ask/Allow, poi rilanciare il
     build; oppure (b) compilare su un computer con internet normale
     (JDK 17 + SDK già installato qui, copiabile) con i comandi del
     punto 2. NON aggirare il blocco con un relay locale: è un
     permesso della sandbox, va cambiato dal proprietario.
2. Compilare l'AAB: dentro `android/`:
   `ANDROID_HOME=$HOME/Android JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64 GRADLE_OPTS="-Djava.net.preferIPv4Stack=true" ~/gradle-dist/gradle-9.8.2/bin/gradle bundleRelease`
   (oppure `./gradlew bundleRelease` con le stesse variabili; l'output
   è `app/build/outputs/bundle/release/app-release.aab`).
   Prima del primo build, firmare le licenze SDK: creare
   `~/Android/licenses/android-sdk-license` con gli hash standard
   (oppure `yes | sdkmanager --licenses` su una macchina con internet
   normale).
3. Firmare: la chiave di firma (keystore) la crea Fabrizio sul suo
   computer e la custodisce lui; MAI committarla nel repo e MAI
   condividerla. In Play Console si usa Play App Signing con la chiave
   di upload di Fabrizio.
   L'AAB da `bundleRelease` NON è firmato per la pubblicazione: va
   firmato con la chiave di Fabrizio (`jarsigner`/`apksigner`) prima
   dell'upload, oppure si carica non firmato e si lascia firmare a
   Play App Signing secondo la procedura di Play Console.
4. Caricare l'AAB in Play Console → nuova release → compilare la scheda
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

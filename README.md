# ⚡ PikaLa — Collezioni & Scambi Pokémon TCG

**PikaLa** è un'app **local-first e offline-first** (Web PWA + app nativa Android con Capacitor) progettata per gestire collezioni di carte Pokémon TCG, verificare l'equità degli scambi e confrontare le collezioni tra fratelli/amici — senza account, senza cloud obbligatorio e con i dati salvati al 100% sul dispositivo.

---

## ✨ Funzionalità Principali

- **📊 Dashboard Statistiche** *(schermata iniziale)*:
  - Valore totale della collezione sia a **Prezzo Medio (Cardmarket / stima rarità)** sia a **Stima Vendita Negozio / eBay** (con fascia min–max).
  - KPI rapidi: percentuale completamento set, doppie scambiabili, wishlist (con budget stimato) e carta più preziosa.
  - **Top 10 Carte Più Preziose** e **Completamento Espansioni (%)** con scroll verticale interno e apertura rapida del raccoglitore.
  - Distribuzione delle carte per rarità.
- **📖 Raccoglitore 3×3 & Ricerca Ibrida Offline-First**:
  - Griglia 3×3 fedele alle pagine fisiche del raccoglitore, vista unificata **Tutte le mie Carte** e filtri rapidi (*Tutte*, *Possedute*, *Mancanti*, *Doppie*, *Wishlist*).
  - Motore di ricerca **Stale-While-Revalidate** (debounce 400 ms): `IndexedDB` locale (`pikala_catalog_db`, 0 ms) → **TCGdex (`IT`/`EN`)** → fallback **Pokémon TCG API**, con salvataggio automatico in cache offline.
  - Ricerca avanzata per **nome**, **codice `xxx/yyy`** (es. `025/165`, `112/195`), **codice espansione + numero** (es. `SSP 057/191`), **Gallery** (`TG05/TG30`) e **Promo** (`SWSH100`).
  - Scheda dettaglio carta con doppio prezzo (**Prezzo Medio** + **Negozio / eBay**) e link diretto agli oggetti **venduti reali su eBay.it**.
- **📷 Scanner Fotocamera Live (`63:88`)**:
  - Mirino verticale con proporzione esatta delle carte Pokémon (`63 × 88 mm`) e **scatto diretto a 1 tocco** dall'anteprima live.
  - **Carta Singola (Offline)** e **Pagina Raccoglitore 3×3 (Offline)**: riconoscimento automatico dell'espansione, auto-crop dei bordi pagina, pre-processing adattivo + 2° passaggio OCR invertito per carte scure/holo e pre-fetch una tantum dell'espansione.
  - **Scatto Libero Multi-Carta (BYOK AI)**: riconoscimento multi-carta opzionale tramite propria Gemini API Key.
- **🤝 Salva-Scambi & Anti-Fake**:
  - Simulatore scambi con semaforo di equità (Verde / Giallo / Rosso) e guida illustrata **Check Carta Vera**.
- **👥 Fratelli Dex**:
  - Esportazione e condivisione sicura della collezione (senza chiavi API personali) in formato `.json`.
  - **Matchmaker automatico** (doppie tue ↔ mancanti del fratello e viceversa) e statistiche combinate **Team Vault**.
- **📥 Import Automatico da JSON Condiviso**:
  - Su Android, condividendo un file `.json` (o un messaggio di testo con blocco JSON) tramite **«Condividi con PikaLa»** o **«Apri con PikaLa»**:
    - Se contiene una lista con tag `nome` e `numero`, PikaLa avvia automaticamente la ricerca e **importa le sole nuove carte** nel raccoglitore.
    - Se riconosce lo **snapshot di un fratello (Fratelli Dex)**, lo importa automaticamente nella sezione **Fratelli**.
- **🌙 Tema Scuro & Impostazioni Riorganizzate**:
  - Accesso rapido dal pulsante **ingranaggio** nell'header con selettore tema **Sistema / Chiaro / Scuro** sincronizzato con le barre di sistema Android.
  - Impostazioni divise in 3 schede (*Espansioni* con ricerca e scroll verticale, *Import & Dati*, *Scanner & AI*).

---

## 🛠️ Stack Tecnologico

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons
- **Storage & Offline**: `localStorage`, IndexedDB (`idb`), PWA Service Worker (`vite-plugin-pwa`)
- **OCR & Vision**: `tesseract.js` (locale offline), Gemini Vision API (opzionale BYOK)
- **API Carte**: TCGdex (`IT`/`EN`, primaria) + Pokémon TCG API (fallback)
- **Mobile Native**: Capacitor 7 (`@capacitor/android`, `@capacitor/camera`, `@capacitor/filesystem`, `@capacitor/share`)
- **Test**: Vitest, Testing Library, `fake-indexeddb`, `jsdom`

---

## 💻 Sviluppo Locale & Test (Web / PWA)

### Prerequisiti
- **Node.js** `>= 20` (testato con Node 22) e **npm**

### Comandi principali

```bash
# 1. Installa le dipendenze
npm install

# 2. Avvia il server di sviluppo locale (http://localhost:5173)
npm run dev

# 3. Controllo tipi TypeScript
npm run typecheck

# 4. Esegui la suite completa di test unitari e di integrazione
npm test

# 5. Build di produzione (genera dist/ + Service Worker PWA)
npm run build

# 6. Anteprima locale della build di produzione
npm run preview
```

---

## 📱 Compilazione e Installazione su Dispositivo Android (Test via USB)

### Prerequisiti Android
- **Android Studio** installato (include **JDK 21 JBR** e **Android SDK** con `adb`)
- Smartphone Android collegato via USB con **Opzioni Sviluppatore → Debug USB** attivo
- Su macOS, i percorsi tipici sono:
  - `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`
  - `ADB="$HOME/Library/Android/sdk/platform-tools/adb"`

> **Nota**: la cartella `android/` è esclusa da Git (`.gitignore`). Se stai clonando il repository su una nuova macchina, inizializza prima la piattaforma Android con:
> ```bash
> npm run build
> npx cap add android
> ```

### Procedura passo-passo

```bash
# 1. Compila la web app e sincronizza gli asset/plugin in android/
npm run build && npx cap sync android

# 2. Compila l'APK di debug Android
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" \
  ./android/gradlew -p android assembleDebug

# 3. Verifica che il dispositivo Android sia rilevato da ADB
~/Library/Android/sdk/platform-tools/adb devices -l

# 4. Installa l'APK sul telefono preservando dati e collezione (-r)
~/Library/Android/sdk/platform-tools/adb install -r \
  android/app/build/outputs/apk/debug/app-debug.apk

# 5. (Opzionale) Riavvia subito PikaLa sullo smartphone
~/Library/Android/sdk/platform-tools/adb shell am force-stop app.pikala.tcg && \
~/Library/Android/sdk/platform-tools/adb shell am start -n app.pikala.tcg/.MainActivity
```

Se hai più dispositivi o emulatori collegati, passa il seriale con `-s <DEVICE_ID>` (es. `adb -s ZY22L6MKQ8 install -r ...`).

### Comando rapido unico (build + sync + APK + install + riavvio)

```bash
npm run build && \
npx cap sync android && \
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./android/gradlew -p android assembleDebug && \
~/Library/Android/sdk/platform-tools/adb install -r android/app/build/outputs/apk/debug/app-debug.apk && \
~/Library/Android/sdk/platform-tools/adb shell am force-stop app.pikala.tcg && \
~/Library/Android/sdk/platform-tools/adb shell am start -n app.pikala.tcg/.MainActivity
```

---

## 📄 Formato JSON per Importazione Carte

Puoi importare una lista di carte da **Profilo → Import & Dati → Importa File JSON** oppure condividendo il file/testo direttamente con PikaLa:

```json
[
  { "nome": "Pikachu", "numero": "025/165", "qty": 1 },
  { "nome": "Krokorok", "numero": "112/195", "qty": 2 },
  { "nome": "Venusaur V", "numero": "SWSH100" },
  { "nome": "Pikachu ex", "numero": "057/191", "set": "SSP" }
]
```

- Sono accettate sia chiavi italiane (`nome`, `numero`, `qty`, `set`) sia inglesi (`name`, `number`, `count`, `setId`).
- Se condividi invece un file esportato da **Fratelli Dex** (`pikala_<nome>_<data>.json`), PikaLa lo riconosce automaticamente e aggiorna la collezione del fratello senza modificare la tua.

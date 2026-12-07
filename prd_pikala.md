# PRD — PikaLa (Gestione Collezioni & Scambi Pokémon TCG)

## 1. Visione e Obiettivi
**PikaLa** è un'applicazione web/mobile *local-first* e *offline-first* progettata per giovani collezionisti di carte Pokémon TCG (e loro genitori). Permette di catalogare il proprio raccoglitore, gestire le carte doppie, valutare l'equità degli scambi con gli amici e confrontare/unire le collezioni tra fratelli senza bisogno di account, server esterni o abbonamenti.

### Obiettivi Principali
1. **Zero attriti & Privacy totale:** Nessun login, salvataggio 100% locale (`localStorage` + cache immagini/dati), costi di infrastruttura pari a zero.
2. **Prevenzione scambi sbilanciati ("Salva-Scambi"):** Aiutare i ragazzi a valutare rapidamente se uno scambio è equo (semaforo Verde/Giallo/Rosso) e a riconoscere eventuali carte contraffatte.
3. **Sinergia tra fratelli ("Fratelli Dex"):** Permettere a due fratelli di esportare la propria collezione in un file `.json` e importarla in sola lettura sul dispositivo dell'altro per individuare scambi reciproci perfetti e visualizzare la collezione unita di famiglia.
4. **Acquisizione Rapida Multi-Modalità:** Supportare la scansione sia della singola carta, sia di un'intera pagina del raccoglitore (3x3) offline, sia di più carte sparse sul tavolo tramite visione AI opzionale.

---

## 2. Stack Tecnologico & Architettura
* **Frontend:** React + TypeScript + Vite + Tailwind CSS.
* **Mobile Wrapper:** Capacitor (per pacchettizzazione Android/iOS).
* **Persistenza:** `localStorage` (chiave principale `pikala_vault_v1` in `storage.ts`) + `IndexedDB` opzionale per il caching offline dei metadati dei set scaricati.
* **Dati Carte & Prezzi:** Integrazione client-side con **Pokémon TCG API** (`https://api.pokemontcg.io/v2`) con caching locale per utilizzo offline.
* **OCR / Scan:** Tesseract.js o ML Kit Text Recognition nativo via plugin Capacitor per OCR locale; supporto BYOK (Bring Your Own Key) per Gemini Vision / Gemini Nano on-device per scatti multipli liberi.

---

## 3. Requisiti Funzionali (Formato EARS)

### Modulo 1: Gestione Profili e Raccoglitore (Inventario)
* **[REQ-01]** *Quando* l'utente apre l'applicazione per la prima volta, *il sistema deve* permettere di creare un profilo locale (Nome + Avatar Pokémon) senza richiedere email o password.
* **[REQ-02]** *Mentre* l'utente consulta un'espansione (Set), *il sistema deve* visualizzare le carte in una griglia **3x3** (stile pagine del raccoglitore fisico), mostrando a colori le carte possedute (`qty >= 1`) e in scala di grigi/opacizzate quelle mancanti (`qty == 0`).
* **[REQ-03]** *Quando* l'utente preme `+` su una carta, *il sistema deve* incrementare la quantità posseduta; *se* la quantità diventa $\ge 2$, *il sistema deve* contrassegnare automaticamente la carta con il badge **"Doppia"** e renderla disponibile nella lista scambi.
* **[REQ-04]** *Quando* l'utente seleziona l'icona "Stella/Cuore" su una carta non posseduta (`qty == 0`), *il sistema deve* aggiungerla alla **Wishlist (Desiderate)**.
* **[REQ-05]** *Il sistema deve* mostrare una barra di avanzamento percentuale per ogni set (es. `Set 151: 68/165 — 41%`).

### Modulo 2: Ricerca, Aggiunta Rapida e Scan Multiplo
* **[REQ-06] Ricerca Ibrida Offline-First:** *Quando* l'utente digita il nome di un Pokémon o il numero di carta (es. `045/165`), *il sistema deve* filtrare prima nella cache locale (`cachedSets`) e, *se* online e non presente in cache, interrogare `pokemontcg.io` salvando il risultato localmente per uso offline futuro.
* **[REQ-07] Selettore Modalità Fotocamera:** *Quando* l'utente apre lo scanner fotocamera, *il sistema deve* offrire tre modalità selezionabili tramite tab rapida:
  1. **Carta Singola (Offline):** Mirino centrale con guida per l'angolo in basso a sinistra (`numero/totale`) e fascia titolo.
  2. **Pagina Raccoglitore 3x3 (Offline):** Maschera visiva a 9 riquadri sovrapposta all'anteprima della fotocamera per allineare un'intera pagina del raccoglitore ad anelli.
  3. **Scatto Libero Multi-Carta (Opzionale BYOK AI):** Acquisizione libera di più carte affiancate o sparse sul tavolo senza vincoli di griglia.
* **[REQ-07a] Elaborazione Pagina 3x3 Offline:** *Quando* l'utente scatta in modalità **Pagina 3x3**, *il sistema deve*:
  * Suddividere l'immagine acquisita in 9 sotto-riquadri tramite `<canvas>`.
  * Scartare automaticamente gli slot vuoti (rilevamento bassa varianza/contrasto o sfondo uniforme della tasca).
  * Estrarre per ogni slot pieno i ritagli della fascia superiore (Nome) e dell'angolo inferiore sinistro (Codice carta) ed elaborarli tramite OCR locale.
* **[REQ-07b] Elaborazione Multi-Carta AI (BYOK):** *Quando* l'utente scatta in modalità **Scatto Libero Multi-Carta** e ha configurato una chiave API Gemini nelle impostazioni (o dispone di Gemini Nano on-device), *il sistema deve* inviare l'immagine compressa richiedendo un output JSON strutturato (`[{ "name": string, "number": string, "setHint": string }]`) e abbinare ogni elemento al database locale/API.
* **[REQ-07c] Schermata di Revisione Batch (Conferma Rapida):** *Dopo* qualsiasi scansione multipla (3x3 o Scatto Libero), *il sistema deve* aprire una lista di riepilogo prima del salvataggio, mostrando per ogni carta rilevata:
  * Miniatura del ritaglio acquisito + carta abbinata dal catalogo.
  * Checkbox di selezione attiva di default (`[✓]`), pulsanti rapidi **"Correggi / Cerca"** (se l'OCR ha letto male) e **"Ignora"** (se è uno slot vuoto).
  * Un pulsante primario **"Aggiungi N carte al Raccoglitore"** che incrementa in blocco le quantità (`+1`) e aggiorna automaticamente doppie e percentuali dei set.

### Modulo 3: Modalità Scambio ("Salva-Scambi")
* **[REQ-08]** *Mentre* l'utente è nella vista Scambio rapido con gli amici, *il sistema deve* offrire due tab immediate: **"Le mie Doppie"** (`qty >= 2`) e **"Cosa Cerco"** (Wishlist).
* **[REQ-09]** *Quando* l'utente seleziona una o più carte nella colonna *"Io do"* e una o più carte nella colonna *"Io ricevo"*, *il sistema deve* calcolare il punteggio di equità confrontando rarità e valore stimato di mercato (TCGPlayer/Cardmarket trend) e mostrare un semaforo:
  * **Verde:** Differenza di valore/rarità $\le 15\%$ (Scambio equo).
  * **Giallo:** Differenza tra $16\%$ e $35\%$ (Scambio leggermente sbilanciato).
  * **Rosso:** Differenza $> 35\%$ (Attenzione: scambio molto svantaggioso).
* **[REQ-10]** *Il sistema deve* includere un pulsante **"Check Carta Vera"** che apre una checklist visiva rapida anti-contraffazione (controllo colore dorso, font HP, effetto olografico/texture, assenza simboli morra cinese).

### Modulo 4: Sync & Dashboard Fratelli ("Fratelli Dex")
* **[REQ-11]** *Quando* l'utente preme **"Esporta per Fratello / Backup"**, *il sistema deve* generare e condividere (via Web Share API / download) un file `pikala_<nome>_<data>.json` contenente profilo, inventario, doppie e wishlist.
* **[REQ-12]** *Quando* l'utente importa il file `.json` del fratello, *il sistema deve* salvarlo in uno slot separato di **sola lettura** (`brotherCollection`) senza sovrascrivere la collezione principale, mostrando la data dell'ultimo aggiornamento.
* **[REQ-13]** *Quando* è presente una `brotherCollection`, *il sistema deve* abilitare la dashboard **Fratelli Dex** con due sotto-viste:
  1. **Matchmaker Scambi:**
     * Lista *"Doppie tue che mancano a lui"* (`myQty >= 2` AND `brotherQty == 0`, evidenziando quelle nella sua Wishlist).
     * Lista *"Doppie sue che mancano a te"* (`brotherQty >= 2` AND `myQty == 0`, evidenziando quelle nella tua Wishlist).
     * Pulsante **"Simula Scambio"** che invia direttamente le carte selezionate al calcolatore di equità (REQ-09).
  2. **Collezione Unita ("Team Vault"):**
     * Calcolo virtuale `myCollection ∪ brotherCollection` che mostra la percentuale di completamento set combinata, il valore totale stimato delle carte unite, la "Top 10 Carte di Famiglia" e le **"Doppie di Famiglia"** (`myQty + brotherQty >= 3`, cioè carte scambiabili all'esterno mantenendo almeno 1 copia a testa).

---

## 4. Modello Dati (`storage.ts` / `localStorage`)

```typescript
export interface CardEntry {
  cardId: string;          // es. "sv3pt5-25" (Set ID + Number)
  setId: string;           // es. "sv3pt5"
  number: string;          // es. "025/165"
  name: string;            // es. "Pikachu"
  rarity: string;          // es. "Illustration Rare"
  imageSmall: string;      // URL immagine
  marketPriceEur?: number; // Prezzo medio stimato (Cardmarket trend)
  qty: number;             // Quantità posseduta (0 se solo in wishlist)
  isWishlist: boolean;     // True se desiderata
  updatedAt: string;       // ISO timestamp
}

export interface UserProfile {
  id: string;
  name: string;
  avatarId: string;        // es. "pikachu", "charizard", "eevee"
  lastExportedAt?: string;
}

export interface CollectionSnapshot {
  schemaVersion: 1;
  profile: UserProfile;
  cards: Record<string, CardEntry>; // Indicizzato per cardId
}

export interface ScannerSettings {
  defaultScanMode: 'single' | 'binder_3x3' | 'ai_multi';
  geminiApiKey?: string;   // Opzionale BYOK per scansione libera multi-carta
  autoSkipEmptySlots: boolean; // Default: true
}

export interface PikalaVault {
  myCollection: CollectionSnapshot;
  brotherCollection?: {
    importedAt: string;
    snapshot: CollectionSnapshot;
  };
  scannerSettings: ScannerSettings;
  cachedSets: Record<string, {
    setId: string;
    name: string;
    totalCards: number;
    fetchedAt: string;
    cards: Omit<CardEntry, 'qty' | 'isWishlist' | 'updatedAt'>[];
  }>;
}
```

---

## 5. Design & UI Guidelines
* **Palette Colori:**
  * Primario: Giallo Elettrico (`#FFCB05`) con testo scuro (`#1D2C5E`) per alta leggibilità.
  * Secondario: Blu Pokéball (`#2A75BB`).
  * Accenti Semaforo: Verde (`#10B981`), Giallo Ambra (`#F59E0B`), Rosso (`#EF4444`).
* **Ergonomia:** Pulsanti `-` e `+` grandi (minimo `44x44px`) per uso comodo su smartphone da parte di ragazzi; feedback visivo immediato quando una carta passa da `1` a `2` (badge "Doppia!").
* **Navigazione (Bottom Bar a 4 tab):**
  1. `Raccoglitore` (Set + Griglia 3x3 + Aggiungi/Scan)
  2. `Scambia` (Le mie Doppie, Wishlist, Simulatore Equità + Guida Anti-Fake)
  3. `Fratelli` (Matchmaker + Collezione Unita + Import/Export JSON)
  4. `Profilo` (Cambio nome/avatar, impostazioni scanner/BYOK, gestione cache offline, backup completo)

---

## 6. Piano di Sviluppo (Sprint)
* **Sprint 1 — Core & Raccoglitore Offline:** Setup React + Vite + Tailwind + `storage.ts`, integrazione `pokemontcg.io` con caching set, vista griglia 3x3, contatori `+`/`-`, gestione automatica Doppie e Wishlist.
* **Sprint 2 — Salva-Scambi & Anti-Fregatura:** Costruzione simulatore di equità ("Io do" vs "Io ricevo" con semaforo prezzi/rarità) e modale "Check Carta Vera".
* **Sprint 3 — Fratelli Dex (Sync JSON & Dashboard):** Funzioni di export/import `.json` con Web Share API, algoritmo di Matchmaking scambi incrociati e vista "Collezione Unita".
* **Sprint 4 — Scan Fotocamera Singolo, Pagina 3x3 & Revisione Batch:**
  * Implementazione componente `<CameraScanner/>` con switch `Singola` / `Pagina 3x3` / `Multi AI`.
  * Pipeline `<canvas>` per ritaglio 3x3 + filtro slot vuoti + OCR locale sul codice carta.
  * Connettore opzionale BYOK Gemini Vision (JSON mode) per carte sparse sul tavolo.
  * Modale `<BatchScanReview/>` per conferma/correzione rapida prima dell'inserimento in `localStorage`.
Ecco la specifica tecnica pronta per implementare il livello dati offline-first e il motore di ricerca multi-API di PikaLa, con TCGdex come provider primario (molto più veloce in Europa, senza rate-limit stringenti e con supporto nativo per i nomi delle carte in italiano) e Pokémon TCG API (pokemontcg.io) come fallback automatico per i prezzi di mercato.
Puoi salvare questo contenuto direttamente come TECH_SPEC_SEARCH_DB.md nella cartella del progetto per darlo in pasto al tuo editor.
Specifica Tecnica — Motore di Ricerca Multi-API & Storage Offline (PikaLa)
1. Obiettivo Architetturale
Eliminare i timeout, i cold start e gli errori di ricerca al primo tentativo combinando:
Cache locale istantanea (IndexedDB): Tutte le carte consultate o pre-scaricate vengono salvate in formato leggero (CachedCard) per ricerche istantanee a 0 ms e utilizzo 100% offline.
Strategia Multi-API con Fallback automatico:
Provider 1 (Primario): TCGdex API ([https://api.tcgdex.net/v2/it](https://api.tcgdex.net/v2/it) e /en) — Infrastruttura edge velocissima in Europa, zero API key richiesta, supporto nativo per nomi in italiano (es. Charizard, Set Base, 151) e risposta JSON leggera.
Provider 2 (Fallback + Prezzi): Pokémon TCG API ([https://api.pokemontcg.io/v2](https://api.pokemontcg.io/v2)) — Interrogata automaticamente se TCGdex non trova corrispondenze (es. codici promo particolari) oppure in background per arricchire il valore medio stimato (Cardmarket trend / TCGPlayer).
Separazione netta dei dati:
IndexedDB (pikala_catalog_db): Catalogo di consultazione (sola lettura/cache, ~4-5 MB per l'intero database testuale).
localStorage (pikala_vault_v1 in storage.ts): Solo le carte possedute (qty >= 1) o in Wishlist (isWishlist === true), mantenendo il file di export/scambio tra fratelli sotto i 50 KB.
2. Schema Dati (types/pokemon.ts)
TypeScript
// 1. Modello leggero salvato in IndexedDB (Catalogo di consultazione)
export interface CachedCard {
  id: string;              // ID univoco normalizzato (es. "sv03.5-025" o "sv3pt5-25")
  setId: string;           // ID espansione (es. "sv03.5")
  setName: string;         // Nome espansione (es. "151")
  number: string;          // Numero normalizzato (es. "025/165")
  rawNumber: string;       // Numero puro senza zeri iniziali per ricerca esatta (es. "25")
  name: string;            // Nome carta (IT o EN)
  rarity: string;          // Rarità (es. "Comune", "Rara Illustrazione", "Double Rare")
  imageSmall: string;      // URL miniatura
  imageLarge?: string;     // URL alta risoluzione
  marketPriceEur?: number; // Prezzo medio stimato EUR (opzionale)
  source: 'tcgdex' | 'pokemontcg' | 'local';
  cachedAt: number;        // Timestamp caching
}

// 2. Modello salvato in localStorage (Raccoglitore personale del figlio)
export interface OwnedCard {
  cardId: string;
  qty: number;             // >= 2 attiva automaticamente il flag "Doppia"
  isWishlist: boolean;
  updatedAt: string;
  // Snapshot minimo per garantire leggibilità offline durante lo scambio tra fratelli
  name: string;
  setId: string;
  setName: string;
  number: string;
  rarity: string;
  imageSmall: string;
  marketPriceEur?: number;
}
3. Livello Persistenza Catalogo (services/catalogDb.ts)
Usa la libreria idb (npm install idb) per gestire IndexedDB con indici su name, rawNumber e setId.
TypeScript
import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { CachedCard } from '../types/pokemon';

interface PikalaCatalogSchema extends DBSchema {
  cards: {
    key: string;
    value: CachedCard;
    indexes: {
      'by-set': string;
      'by-number': string;
      'by-name': string;
    };
  };
  sets: {
    key: string;
    value: {
      id: string;
      name: string;
      cardCount: number;
      syncedAt: number;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<PikalaCatalogSchema>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<PikalaCatalogSchema>('pikala_catalog_db', 1, {
      upgrade(db) {
        const cardStore = db.createObjectStore('cards', { keyPath: 'id' });
        cardStore.createIndex('by-set', 'setId');
        cardStore.createIndex('by-number', 'rawNumber');
        cardStore.createIndex('by-name', 'name');
        db.createObjectStore('sets', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}

export async function saveCardsToCatalog(cards: CachedCard[]): Promise<void> {
  if (!cards.length) return;
  const db = await getDb();
  const tx = db.transaction('cards', 'readwrite');
  for (const card of cards) {
    await tx.store.put(card);
  }
  await tx.done;
}

export async function searchCatalogOffline(query: string): Promise<CachedCard[]> {
  const clean = query.trim().toLowerCase();
  if (!clean) return [];

  const db = await getDb();
  const allCards = await db.getAll('cards');

  // Riconosce se l'utente sta cercando un numero (es. "025/165" o "25")
  const numMatch = clean.match(/^0*(\d+)(?:\/\d+)?$/);
  if (numMatch) {
    const targetNum = numMatch[1];
    return allCards.filter((c) => c.rawNumber === targetNum);
  }

  // Ricerca testuale su nome o set
  return allCards.filter(
    (c) =>
      c.name.toLowerCase().includes(clean) ||
      c.setName.toLowerCase().includes(clean)
  );
}

export async function getSetCardsOffline(setId: string): Promise<CachedCard[]> {
  const db = await getDb();
  return db.getAllFromIndex('cards', 'by-set', setId);
}
4. Motore di Ricerca Multi-API Resiliente (services/pokemonSearch.ts)
Pipeline di Ricerca
Step 1 (0 ms): Cerca in IndexedDB (searchCatalogOffline). Se trova risultati e l'utente è offline (o ha già scaricato il set), restituisce subito i dati.
Step 2 (Primario - TCGdex IT/EN): Se online, interroga api.tcgdex.net/v2/it/cards (con fallback automatico su /en/cards se la carta non è ancora tradotta in italiano).
Nota sulle immagini TCGdex: L'API restituisce un URL base (es. [https://assets.tcgdex.net/it/sv/sv03.5/025](https://assets.tcgdex.net/it/sv/sv03.5/025)); basta appendere /low.webp per la miniatura leggera (~25 KB) e /high.webp per l'alta risoluzione.
Step 3 (Fallback - Pokémon TCG API): Se TCGdex va in timeout o non restituisce nulla, esegue una chiamata con retry automatico verso api.pokemontcg.io/v2/cards.
Step 4 (Auto-Caching): Ogni risultato ottenuto dalla rete viene salvato in background in IndexedDB (saveCardsToCatalog), così la ricerca successiva sarà istantanea e offline.
TypeScript
import { CachedCard } from '../types/pokemon';
import { saveCardsToCatalog, searchCatalogOffline } from './catalogDb';

const TCGDEX_IT = 'https://api.tcgdex.net/v2/it';
const TCGDEX_EN = 'https://api.tcgdex.net/v2/en';
const POKEMON_TCG_API = 'https://api.pokemontcg.io/v2/cards';

async function fetchWithTimeout(url: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

// Normalizza input utente: "025/165" -> { type: 'number', value: '25' }
function parseSearchInput(raw: string): { type: 'number' | 'name'; value: string } {
  const trimmed = raw.trim();
  const numMatch = trimmed.match(/^0*(\d+)(?:\/\d+)?$/);
  if (numMatch) {
    return { type: 'number', value: numMatch[1] };
  }
  return { type: 'name', value: trimmed };
}

// 1. Ricerca su TCGdex (supporta IT ed EN, veloci e senza rate limit)
async function queryTcgdex(
  langBase: string,
  parsed: { type: 'number' | 'name'; value: string }
): Promise<CachedCard[]> {
  const param =
    parsed.type === 'number'
      ? `localId=${encodeURIComponent(parsed.value)}`
      : `name=${encodeURIComponent(parsed.value)}`;

  const res = await fetchWithTimeout(`${langBase}/cards?${param}`, 5000);
  if (!res.ok) return [];

  const list = await res.json();
  if (!Array.isArray(list)) return [];

  // Prende i primi 30 risultati e mappa nel formato unificato
  return list.slice(0, 30).map((item: any) => {
    const rawNum = String(item.localId || '').replace(/^0+/, '') || '0';
    return {
      id: `tcgdex-${item.id}`,
      setId: item.id?.split('-')[0] || 'unknown',
      setName: item.set?.name || item.id?.split('-')[0]?.toUpperCase() || '',
      number: item.localId || rawNum,
      rawNumber: rawNum,
      name: item.name,
      rarity: item.rarity || 'Comune',
      imageSmall: item.image ? `${item.image}/low.webp` : '',
      imageLarge: item.image ? `${item.image}/high.webp` : '',
      source: 'tcgdex',
      cachedAt: Date.now(),
    };
  });
}

// 2. Fallback su Pokémon TCG API (con retry per gestire eventuali cold start)
async function queryPokemonTcgFallback(
  parsed: { type: 'number' | 'name'; value: string },
  retries = 1
): Promise<CachedCard[]> {
  const q =
    parsed.type === 'number'
      ? `number:${parsed.value}`
      : `name:"${parsed.value.replace(/["\\]/g, '')}*"`;

  const url = `${POKEMON_TCG_API}?q=${encodeURIComponent(q)}&pageSize=30&orderBy=-set.releaseDate`;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(url, 8000);
      if (!res.ok) continue;
      const json = await res.json();
      const cards = json?.data || [];

      return cards.map((c: any) => {
        const rawNum = String(c.number || '').replace(/^0+/, '') || '0';
        const price =
          c.cardmarket?.prices?.trendPrice ||
          c.tcgplayer?.prices?.holofoil?.market ||
          c.tcgplayer?.prices?.normal?.market;

        return {
          id: `ptcg-${c.id}`,
          setId: c.set?.id || 'unknown',
          setName: c.set?.name || '',
          number: c.set?.printedTotal ? `${c.number}/${c.set.printedTotal}` : c.number,
          rawNumber: rawNum,
          name: c.name,
          rarity: c.rarity || 'Common',
          imageSmall: c.images?.small || '',
          imageLarge: c.images?.large || '',
          marketPriceEur: typeof price === 'number' ? price : undefined,
          source: 'pokemontcg',
          cachedAt: Date.now(),
        };
      });
    } catch {
      if (attempt === retries) return [];
    }
  }
  return [];
}

// Funzione principale esposta alla UI (da chiamare con debounce di 400ms)
export async function searchPokemonCardsHybrid(rawInput: string): Promise<CachedCard[]> {
  if (!rawInput.trim()) return [];

  // A. Controllo immediato offline in IndexedDB
  const offlineResults = await searchCatalogOffline(rawInput);
  if (!navigator.onLine) {
    return offlineResults;
  }

  const parsed = parseSearchInput(rawInput);

  // B. Interroga TCGdex Italiano
  let onlineResults = await queryTcgdex(TCGDEX_IT, parsed).catch(() => []);

  // C. Se vuoto, prova TCGdex Inglese (utile per nomi inglesi come "Roaring Moon" o "Iron Valiant")
  if (onlineResults.length === 0 && parsed.type === 'name') {
    onlineResults = await queryTcgdex(TCGDEX_EN, parsed).catch(() => []);
  }

  // D. Se ancora vuoto, attiva fallback Pokémon TCG API (include anche prezzi Cardmarket)
  if (onlineResults.length === 0) {
    onlineResults = await queryPokemonTcgFallback(parsed);
  }

  // E. Salva in IndexedDB per rendere la prossima ricerca istantanea e offline
  if (onlineResults.length > 0) {
    await saveCardsToCatalog(onlineResults);
    return onlineResults;
  }

  return offlineResults;
}
5. Scaricamento Intero Set ("Modalità Offline Set")
Per eliminare del tutto i tempi di attesa quando i ragazzi aprono il raccoglitore di un'espansione specifica (es. 151, Scintille Folgoranti, Evoluzioni Prismatiche):
Endpoint TCGdex Set Completo: GET [https://api.tcgdex.net/v2/it/sets/](https://api.tcgdex.net/v2/it/sets/){setId}
Con una singola chiamata HTTP da ~40 KB scarica l'elenco completo di tutte le 160–250 carte di quell'espansione.
Salvando l'array in saveCardsToCatalog(), la griglia 3x3 del raccoglitore si popola istantaneamente e il ragazzo può scorrere tutte le pagine anche senza connessione internet.
6. Checklist di Integrazione UI
[ ] Applicare un debounce di 400 ms sull'input della barra di ricerca prima di invocare searchPokemonCardsHybrid().
[ ] Mostrare subito eventuali offlineResults mentre la chiamata di rete aggiorna i risultati in background (pattern Stale-While-Revalidate).
[ ] Aggiungere nelle Impostazioni / Profilo un pulsante "Scarica Espansione per uso Offline" che chiama GET /v2/it/sets per mostrare la lista dei set recenti e scaricarli con un tap.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CachedCard } from '../types/pokemon';
import { parseSearchQuery } from './tcgdexApi';

export interface CatalogSetMeta {
  id: string;
  name: string;
  cardCount: number;
  syncedAt: number;
}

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
    value: CatalogSetMeta;
  };
}

let dbPromise: Promise<IDBPDatabase<PikalaCatalogSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<PikalaCatalogSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<PikalaCatalogSchema>('pikala_catalog_db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('cards')) {
          const cardStore = db.createObjectStore('cards', { keyPath: 'id' });
          cardStore.createIndex('by-set', 'setId');
          cardStore.createIndex('by-number', 'rawNumber');
          cardStore.createIndex('by-name', 'name');
        }
        if (!db.objectStoreNames.contains('sets')) {
          db.createObjectStore('sets', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveCardsToCatalog(cards: CachedCard[]): Promise<void> {
  if (!cards.length) return;
  try {
    const db = await getDb();
    const tx = db.transaction('cards', 'readwrite');
    for (const card of cards) {
      await tx.store.put(card);
    }
    await tx.done;
  } catch {
    // Fallback silenzioso in ambienti senza IndexedDB
  }
}

export async function saveSetMetadataToCatalog(meta: CatalogSetMeta): Promise<void> {
  try {
    const db = await getDb();
    await db.put('sets', meta);
  } catch {
    // Ignora errori IndexedDB
  }
}

export async function getSavedSetsMetadata(): Promise<CatalogSetMeta[]> {
  try {
    const db = await getDb();
    return await db.getAll('sets');
  } catch {
    return [];
  }
}

export async function searchCatalogOffline(query: string): Promise<CachedCard[]> {
  const clean = query.trim().toLowerCase();
  if (!clean) return [];

  try {
    const db = await getDb();
    const parsed = parseSearchQuery(query);

    // Ricerca rapida tramite indice se l'utente digita un numero puro, xxx/yyy o codice set + numero
    if (!parsed.name && parsed.number) {
      const targetNum = /^\d+$/.test(parsed.number)
        ? parsed.number.replace(/^0+/, '') || '0'
        : parsed.number.toUpperCase();
      let byIndex = await db.getAllFromIndex('cards', 'by-number', targetNum);
      if (parsed.setId) {
        const bySet = byIndex.filter((c) => c.setId.toLowerCase() === parsed.setId?.toLowerCase());
        if (bySet.length > 0) return bySet;
        return [];
      }
      if (parsed.total) {
        const paddedTotal = String(parsed.total).padStart(3, '0');
        const exactTotal = byIndex.filter(
          (c) => c.number.endsWith(`/${paddedTotal}`) || c.number.endsWith(`/${parsed.total}`)
        );
        return exactTotal;
      }
      if (byIndex.length > 0) return byIndex;
    }

    const allCards = await db.getAll('cards');

    if (parsed.name && parsed.number) {
      const targetName = parsed.name.toLowerCase();
      const targetNum = /^\d+$/.test(parsed.number)
        ? parsed.number.replace(/^0+/, '') || '0'
        : parsed.number.toUpperCase();
      return allCards.filter((c) => {
        const nameOk = c.name.toLowerCase().includes(targetName);
        const numOk =
          c.rawNumber.toUpperCase() === targetNum || c.number.toUpperCase().includes(targetNum);
        const totalOk =
          !parsed.total ||
          c.number.endsWith(`/${String(parsed.total).padStart(3, '0')}`) ||
          c.number.endsWith(`/${parsed.total}`);
        return nameOk && numOk && totalOk;
      });
    }

    if (parsed.number) {
      const targetNum = /^\d+$/.test(parsed.number)
        ? parsed.number.replace(/^0+/, '') || '0'
        : parsed.number.toUpperCase();
      return allCards.filter((c) => {
        const numOk =
          c.rawNumber.toUpperCase() === targetNum || c.number.toUpperCase().includes(targetNum);
        const setOk = !parsed.setId || c.setId.toLowerCase() === parsed.setId.toLowerCase();
        const totalOk =
          !parsed.total ||
          c.number.endsWith(`/${String(parsed.total).padStart(3, '0')}`) ||
          c.number.endsWith(`/${parsed.total}`);
        return numOk && setOk && totalOk;
      });
    }

    // Ricerca testuale su nome carta, nome set o codice set
    return allCards.filter(
      (c) =>
        c.name.toLowerCase().includes(clean) ||
        c.setName.toLowerCase().includes(clean) ||
        c.setId.toLowerCase() === clean
    );
  } catch {
    return [];
  }
}

export async function getSetCardsOffline(setId: string): Promise<CachedCard[]> {
  try {
    const db = await getDb();
    return await db.getAllFromIndex('cards', 'by-set', setId);
  } catch {
    return [];
  }
}

export async function clearCatalogDb(): Promise<void> {
  try {
    const db = await getDb();
    await db.clear('cards');
    await db.clear('sets');
  } catch {
    // Ignora errori IndexedDB
  }
}

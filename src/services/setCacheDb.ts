import type { CachedSetData } from '../types/vault';

const DB_NAME = 'pikala_sets_idb_v1';
const DB_VERSION = 1;
const STORE_NAME = 'sets';

function openSetsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponibile'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'setId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Errore apertura IndexedDB'));
  });
}

export async function getAllCachedSetsFromIdb(): Promise<Record<string, CachedSetData>> {
  try {
    const db = await openSetsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const result: Record<string, CachedSetData> = {};
        const items = (req.result as CachedSetData[]) ?? [];
        for (const item of items) {
          if (item && item.setId) {
            result[item.setId] = item;
          }
        }
        resolve(result);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return {};
  }
}

export async function saveCachedSetToIdb(setData: CachedSetData): Promise<void> {
  try {
    const db = await openSetsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(setData);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Fallback silenzioso se IndexedDB non è disponibile
  }
}

export async function removeCachedSetFromIdb(setId: string): Promise<void> {
  try {
    const db = await openSetsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(setId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignora errori in ambienti senza IndexedDB
  }
}

export async function clearAllCachedSetsFromIdb(): Promise<void> {
  try {
    const db = await openSetsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignora errori in ambienti senza IndexedDB
  }
}

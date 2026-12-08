import { resolveExpansionBySetId } from '../data/expansionCatalog';
import { STARTER_SETS_SEED } from '../data/starterSetsSeed';
import type {
  CachedSetData,
  CardEntry,
  CatalogCard,
  CollectionSnapshot,
  PikalaVault,
  ScannerSettings,
  TradeSlotItem,
} from '../types/vault';
import {
  clearAllCachedSetsFromIdb,
  getAllCachedSetsFromIdb,
  removeCachedSetFromIdb,
  saveCachedSetToIdb,
} from './setCacheDb';

export const VAULT_STORAGE_KEY = 'pikala_vault_v1';

export const DEFAULT_SCANNER_SETTINGS: ScannerSettings = {
  defaultScanMode: 'single',
  autoSkipEmptySlots: true,
};

interface PersistedSetSummary {
  setId: string;
  name: string;
  totalCards: number;
  fetchedAt: string;
  isSeedSubset?: boolean;
}

interface PersistedVaultPayload {
  myCollection: CollectionSnapshot;
  brotherCollection?: PikalaVault['brotherCollection'];
  scannerSettings: ScannerSettings;
  cachedSetIndex?: Record<string, PersistedSetSummary>;
  cachedSets?: Record<string, CachedSetData>;
}

function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pikala-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function compareCollectorNumbers(a: string, b: string): number {
  const numA = parseInt(a.split('/')[0]?.replace(/\D+/g, '') || '9999', 10);
  const numB = parseInt(b.split('/')[0]?.replace(/\D+/g, '') || '9999', 10);
  if (numA !== numB) return numA - numB;
  return a.localeCompare(b);
}

export function createSeedSetsMap(): Record<string, CachedSetData> {
  const clone: Record<string, CachedSetData> = {};
  for (const [setId, setObj] of Object.entries(STARTER_SETS_SEED)) {
    clone[setId] = {
      ...setObj,
      cards: setObj.cards.map((card) => ({ ...card })),
    };
  }
  return clone;
}

export function createProfileVault(name: string, avatarId: string): PikalaVault {
  const trimmedName = name.trim() || 'Allenatore';
  return {
    myCollection: {
      schemaVersion: 1,
      profile: {
        id: generateLocalId(),
        name: trimmedName,
        avatarId: avatarId || 'pikachu',
      },
      cards: {},
    },
    scannerSettings: { ...DEFAULT_SCANNER_SETTINGS },
    cachedSets: createSeedSetsMap(),
  };
}

/**
 * Inserisce in modo sincrono eventuali carte mancanti dentro cachedSets[setId],
 * creando il raccoglitore dell'espansione se nuovo e ordinando per numero carta.
 */
export function ensureCardsInCachedSetsSync(
  vault: PikalaVault,
  cards: CatalogCard[],
  setNames?: Record<string, { name: string; totalCards: number }>
): { nextVault: PikalaVault; touchedSets: CachedSetData[] } {
  if (cards.length === 0) {
    return { nextVault: vault, touchedSets: [] };
  }

  const updatedSets: Record<string, CachedSetData> = { ...vault.cachedSets };
  const touchedSetIds = new Set<string>();

  for (const card of cards) {
    const existingSet = updatedSets[card.setId];
    if (!existingSet) {
      const catalogMeta = resolveExpansionBySetId(card.setId);
      const apiMeta = setNames?.[card.setId];
      updatedSets[card.setId] = {
        setId: card.setId,
        name: catalogMeta?.name ?? apiMeta?.name ?? card.setId.toUpperCase(),
        totalCards: catalogMeta?.printedTotal ?? apiMeta?.totalCards ?? 150,
        fetchedAt: new Date().toISOString(),
        isSeedSubset: true,
        cards: [card],
      };
      touchedSetIds.add(card.setId);
      continue;
    }

    const idx = existingSet.cards.findIndex((c) => c.cardId === card.cardId);
    if (idx === -1) {
      const mergedCards = [...existingSet.cards, card].sort((a, b) =>
        compareCollectorNumbers(a.number, b.number)
      );
      updatedSets[card.setId] = {
        ...existingSet,
        fetchedAt: new Date().toISOString(),
        cards: mergedCards,
      };
      touchedSetIds.add(card.setId);
    } else if (card.marketPriceEur && !existingSet.cards[idx].marketPriceEur) {
      const copy = [...existingSet.cards];
      copy[idx] = { ...copy[idx], marketPriceEur: card.marketPriceEur };
      updatedSets[card.setId] = { ...existingSet, cards: copy };
      touchedSetIds.add(card.setId);
    }
  }

  if (touchedSetIds.size === 0) {
    return { nextVault: vault, touchedSets: [] };
  }

  const touchedSets = Array.from(touchedSetIds).map((id) => updatedSets[id]);
  const nextVault: PikalaVault = { ...vault, cachedSets: updatedSets };
  return { nextVault, touchedSets };
}

function ownedEntriesAsCatalogCards(cardsMap: Record<string, CardEntry>): CatalogCard[] {
  return Object.values(cardsMap).map((entry) => ({
    cardId: entry.cardId,
    setId: entry.setId,
    number: entry.number,
    name: entry.name,
    rarity: entry.rarity,
    imageSmall: entry.imageSmall,
    marketPriceEur: entry.marketPriceEur,
  }));
}

export function loadVaultFromStorage(): PikalaVault | null {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as PersistedVaultPayload;
    if (!parsed?.myCollection?.profile?.name) {
      return null;
    }

    const baseSets = createSeedSetsMap();
    if (parsed.cachedSets) {
      for (const [setId, setData] of Object.entries(parsed.cachedSets)) {
        if (setData && Array.isArray(setData.cards) && setData.cards.length > 0) {
          baseSets[setId] = setData;
        }
      }
    }

    const initialVault: PikalaVault = {
      myCollection: {
        schemaVersion: 1,
        profile: parsed.myCollection.profile,
        cards: parsed.myCollection.cards ?? {},
      },
      brotherCollection: parsed.brotherCollection,
      scannerSettings: {
        ...DEFAULT_SCANNER_SETTINGS,
        ...(parsed.scannerSettings ?? {}),
      },
      cachedSets: baseSets,
    };

    // Assicura subito al boot che tutte le carte possedute/wishlist compaiano nei rispettivi raccoglitori
    const { nextVault } = ensureCardsInCachedSetsSync(
      initialVault,
      ownedEntriesAsCatalogCards(initialVault.myCollection.cards)
    );
    return nextVault;
  } catch {
    return null;
  }
}

export function saveVaultToStorage(vault: PikalaVault): void {
  const cachedSetIndex: Record<string, PersistedSetSummary> = {};
  for (const [setId, setData] of Object.entries(vault.cachedSets)) {
    cachedSetIndex[setId] = {
      setId: setData.setId,
      name: setData.name,
      totalCards: setData.totalCards,
      fetchedAt: setData.fetchedAt,
      isSeedSubset: setData.isSeedSubset,
    };
  }

  const payload: PersistedVaultPayload = {
    myCollection: vault.myCollection,
    brotherCollection: vault.brotherCollection,
    scannerSettings: vault.scannerSettings,
    cachedSetIndex,
  };

  try {
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('Impossibile salvare pikala_vault_v1 in localStorage:', err);
  }
}

/**
 * Unisce i set scaricati da IndexedDB SOLO dentro cachedSets dello stato più recente,
 * senza mai toccare myCollection.cards.
 */
export function mergeIdbSetsIntoCurrentVault(
  currentVault: PikalaVault,
  idbSets: Record<string, CachedSetData>
): PikalaVault {
  if (Object.keys(idbSets).length === 0) {
    return currentVault;
  }

  const mergedSets: Record<string, CachedSetData> = { ...currentVault.cachedSets };
  let changed = false;

  for (const [setId, idbSet] of Object.entries(idbSets)) {
    const existing = mergedSets[setId];
    if (!existing) {
      mergedSets[setId] = idbSet;
      changed = true;
      continue;
    }

    if (existing.isSeedSubset && !idbSet.isSeedSubset) {
      mergedSets[setId] = idbSet;
      changed = true;
    } else if (idbSet.cards.length > existing.cards.length) {
      // Unisce eventuali carte aggiunte localmente nel frattempo con quelle presenti in IDB
      const byId = new Map<string, CatalogCard>();
      for (const c of idbSet.cards) byId.set(c.cardId, c);
      for (const c of existing.cards) byId.set(c.cardId, c);
      mergedSets[setId] = {
        ...idbSet,
        cards: Array.from(byId.values()).sort((a, b) =>
          compareCollectorNumbers(a.number, b.number)
        ),
      };
      changed = true;
    }
  }

  if (!changed) {
    return currentVault;
  }

  const withIdb: PikalaVault = { ...currentVault, cachedSets: mergedSets };
  const { nextVault } = ensureCardsInCachedSetsSync(
    withIdb,
    ownedEntriesAsCatalogCards(currentVault.myCollection.cards)
  );
  return nextVault;
}

export async function hydrateCachedSetsFromIdb(vault: PikalaVault): Promise<PikalaVault> {
  const idbSets = await getAllCachedSetsFromIdb();
  return mergeIdbSetsIntoCurrentVault(vault, idbSets);
}

export async function cacheSetInVault(
  vault: PikalaVault,
  newSet: CachedSetData
): Promise<PikalaVault> {
  await saveCachedSetToIdb(newSet);
  const nextVault: PikalaVault = {
    ...vault,
    cachedSets: {
      ...vault.cachedSets,
      [newSet.setId]: newSet,
    },
  };
  saveVaultToStorage(nextVault);
  return nextVault;
}

export async function mergeDiscoveredCardsIntoCache(
  vault: PikalaVault,
  cards: CatalogCard[],
  setNames?: Record<string, { name: string; totalCards: number }>
): Promise<PikalaVault> {
  const { nextVault, touchedSets } = ensureCardsInCachedSetsSync(vault, cards, setNames);
  if (touchedSets.length > 0) {
    await Promise.all(touchedSets.map((s) => saveCachedSetToIdb(s)));
    saveVaultToStorage(nextVault);
  }
  return nextVault;
}

export async function removeSetFromCache(vault: PikalaVault, setId: string): Promise<PikalaVault> {
  await removeCachedSetFromIdb(setId);
  const nextSets = { ...vault.cachedSets };
  if (STARTER_SETS_SEED[setId]) {
    nextSets[setId] = {
      ...STARTER_SETS_SEED[setId],
      cards: STARTER_SETS_SEED[setId].cards.map((c) => ({ ...c })),
    };
  } else {
    delete nextSets[setId];
  }
  const nextVault: PikalaVault = { ...vault, cachedSets: nextSets };
  saveVaultToStorage(nextVault);
  return nextVault;
}

export async function clearNonSeedSetsFromCache(vault: PikalaVault): Promise<PikalaVault> {
  await clearAllCachedSetsFromIdb();
  const nextVault: PikalaVault = {
    ...vault,
    cachedSets: createSeedSetsMap(),
  };
  saveVaultToStorage(nextVault);
  return nextVault;
}

export function updateProfile(
  vault: PikalaVault,
  name: string,
  avatarId: string
): PikalaVault {
  const nextVault: PikalaVault = {
    ...vault,
    myCollection: {
      ...vault.myCollection,
      profile: {
        ...vault.myCollection.profile,
        name: name.trim() || vault.myCollection.profile.name,
        avatarId: avatarId || vault.myCollection.profile.avatarId,
      },
    },
  };
  saveVaultToStorage(nextVault);
  return nextVault;
}

export function updateScannerSettings(
  vault: PikalaVault,
  patch: Partial<ScannerSettings>
): PikalaVault {
  const nextVault: PikalaVault = {
    ...vault,
    scannerSettings: {
      ...vault.scannerSettings,
      ...patch,
    },
  };
  saveVaultToStorage(nextVault);
  return nextVault;
}

export function adjustCardQty(
  vault: PikalaVault,
  card: CatalogCard,
  delta: number
): PikalaVault {
  const existing = vault.myCollection.cards[card.cardId];
  const currentQty = existing?.qty ?? 0;
  const nextQty = Math.max(0, currentQty + delta);
  const nextCards = { ...vault.myCollection.cards };

  if (nextQty === 0 && !(existing?.isWishlist ?? false)) {
    delete nextCards[card.cardId];
  } else {
    nextCards[card.cardId] = {
      ...card,
      marketPriceEur: card.marketPriceEur ?? existing?.marketPriceEur,
      qty: nextQty,
      isWishlist: nextQty >= 1 ? false : Boolean(existing?.isWishlist),
      updatedAt: new Date().toISOString(),
    };
  }

  let nextVault: PikalaVault = {
    ...vault,
    myCollection: {
      ...vault.myCollection,
      cards: nextCards,
    },
  };

  if (nextQty > 0) {
    const ensured = ensureCardsInCachedSetsSync(nextVault, [card]);
    nextVault = ensured.nextVault;
    if (ensured.touchedSets.length > 0) {
      void Promise.all(ensured.touchedSets.map((s) => saveCachedSetToIdb(s)));
    }
  }

  saveVaultToStorage(nextVault);
  return nextVault;
}

export function toggleWishlist(vault: PikalaVault, card: CatalogCard): PikalaVault {
  const existing = vault.myCollection.cards[card.cardId];
  const currentQty = existing?.qty ?? 0;
  if (currentQty > 0) {
    return vault;
  }

  const nextWishlist = !(existing?.isWishlist ?? false);
  const nextCards = { ...vault.myCollection.cards };

  if (!nextWishlist) {
    delete nextCards[card.cardId];
  } else {
    nextCards[card.cardId] = {
      ...card,
      marketPriceEur: card.marketPriceEur ?? existing?.marketPriceEur,
      qty: 0,
      isWishlist: true,
      updatedAt: new Date().toISOString(),
    };
  }

  let nextVault: PikalaVault = {
    ...vault,
    myCollection: {
      ...vault.myCollection,
      cards: nextCards,
    },
  };

  if (nextWishlist) {
    const ensured = ensureCardsInCachedSetsSync(nextVault, [card]);
    nextVault = ensured.nextVault;
    if (ensured.touchedSets.length > 0) {
      void Promise.all(ensured.touchedSets.map((s) => saveCachedSetToIdb(s)));
    }
  }

  saveVaultToStorage(nextVault);
  return nextVault;
}

export function batchAddScannedCards(
  vault: PikalaVault,
  cards: CatalogCard[]
): PikalaVault {
  if (cards.length === 0) return vault;

  const nextCards = { ...vault.myCollection.cards };
  const now = new Date().toISOString();

  for (const card of cards) {
    const existing = nextCards[card.cardId];
    const nextQty = (existing?.qty ?? 0) + 1;
    nextCards[card.cardId] = {
      ...card,
      marketPriceEur: card.marketPriceEur ?? existing?.marketPriceEur,
      qty: nextQty,
      isWishlist: false,
      updatedAt: now,
    };
  }

  const withCards: PikalaVault = {
    ...vault,
    myCollection: {
      ...vault.myCollection,
      cards: nextCards,
    },
  };

  const ensured = ensureCardsInCachedSetsSync(withCards, cards);
  if (ensured.touchedSets.length > 0) {
    void Promise.all(ensured.touchedSets.map((s) => saveCachedSetToIdb(s)));
  }

  saveVaultToStorage(ensured.nextVault);
  return ensured.nextVault;
}

export function applyTradeToVault(
  vault: PikalaVault,
  giveItems: TradeSlotItem[],
  receiveItems: TradeSlotItem[]
): PikalaVault {
  let nextVault = vault;
  for (const item of giveItems) {
    if (item.qty > 0) {
      nextVault = adjustCardQty(nextVault, item.card, -item.qty);
    }
  }
  for (const item of receiveItems) {
    if (item.qty > 0) {
      nextVault = adjustCardQty(nextVault, item.card, item.qty);
    }
  }
  return nextVault;
}

function slugifyName(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'allenatore'
  );
}

/**
 * [REQ-11] Costruisce il payload allowlisted da condividere con il fratello.
 * Non include MAI scannerSettings né geminiApiKey / pokemonTcgApiKey.
 */
export function buildBrotherExportPayload(vault: PikalaVault): {
  filename: string;
  json: string;
  updatedVault: PikalaVault;
} {
  const exportedAt = new Date().toISOString();
  const datePart = exportedAt.slice(0, 10);
  const slug = slugifyName(vault.myCollection.profile.name);

  const cleanSnapshot: CollectionSnapshot = {
    schemaVersion: 1,
    profile: {
      id: vault.myCollection.profile.id,
      name: vault.myCollection.profile.name,
      avatarId: vault.myCollection.profile.avatarId,
      lastExportedAt: exportedAt,
    },
    cards: Object.fromEntries(
      Object.entries(vault.myCollection.cards).map(([cardId, entry]) => [
        cardId,
        {
          cardId: entry.cardId,
          setId: entry.setId,
          number: entry.number,
          name: entry.name,
          rarity: entry.rarity,
          imageSmall: entry.imageSmall,
          marketPriceEur: entry.marketPriceEur,
          qty: entry.qty,
          isWishlist: entry.isWishlist,
          updatedAt: entry.updatedAt,
        },
      ])
    ),
  };

  const updatedVault: PikalaVault = {
    ...vault,
    myCollection: {
      ...vault.myCollection,
      profile: {
        ...vault.myCollection.profile,
        lastExportedAt: exportedAt,
      },
    },
  };
  saveVaultToStorage(updatedVault);

  return {
    filename: `pikala_${slug}_${datePart}.json`,
    json: JSON.stringify(cleanSnapshot, null, 2),
    updatedVault,
  };
}

export interface BrotherImportResult {
  vault: PikalaVault;
  warning?: string;
}

/**
 * Riconosce se un testo JSON corrisponde a uno snapshot condiviso da un fratello (Fratelli Dex, schema v1)
 * distinguendolo dalle liste semplici [{ nome, numero }] e dai backup completi del vault.
 */
export function isBrotherCollectionSnapshotJson(rawJson: string): boolean {
  const cleaned = rawJson.replace(/^\uFEFF/, '').trim();
  if (!cleaned || !cleaned.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    if (parsed.type === 'pikala_full_backup') return false;
    const profile = parsed.profile as Record<string, unknown> | undefined;
    const cards = parsed.cards;
    return (
      parsed.schemaVersion === 1 &&
      Boolean(profile && typeof profile === 'object' && typeof profile.name === 'string' && profile.name.trim()) &&
      Boolean(cards && typeof cards === 'object' && !Array.isArray(cards))
    );
  } catch {
    return false;
  }
}

/**
 * [REQ-12] Valida e salva lo snapshot del fratello in brotherCollection (sola lettura),
 * senza toccare myCollection.
 */
export function validateAndImportBrotherJson(
  vault: PikalaVault,
  jsonText: string
): BrotherImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText.replace(/^\uFEFF/, '').trim());
  } catch {
    throw new Error('Il file selezionato non è un JSON valido.');
  }

  if (!raw || typeof raw !== 'object') {
    throw new Error('Formato file non riconosciuto.');
  }

  const candidate = raw as Partial<CollectionSnapshot>;
  if (candidate.schemaVersion !== 1 || !candidate.profile?.name || !candidate.cards) {
    throw new Error('Questo file non corrisponde a una collezione PikaLa valida (schema v1).');
  }

  const sanitizedCards: Record<string, CardEntry> = {};
  for (const [key, entry] of Object.entries(candidate.cards)) {
    if (!entry || typeof entry !== 'object' || !entry.cardId || !entry.name) continue;
    sanitizedCards[key] = {
      cardId: String(entry.cardId),
      setId: String(entry.setId || 'unknown'),
      number: String(entry.number || ''),
      name: String(entry.name),
      rarity: String(entry.rarity || 'Common'),
      imageSmall: String(entry.imageSmall || ''),
      marketPriceEur:
        typeof entry.marketPriceEur === 'number' && Number.isFinite(entry.marketPriceEur)
          ? entry.marketPriceEur
          : undefined,
      qty: typeof entry.qty === 'number' && entry.qty >= 0 ? Math.floor(entry.qty) : 0,
      isWishlist: Boolean(entry.isWishlist),
      updatedAt: String(entry.updatedAt || new Date().toISOString()),
    };
  }

  const warning =
    candidate.profile.id === vault.myCollection.profile.id
      ? 'Attenzione: il file importato ha lo stesso ID del tuo profilo attuale.'
      : undefined;

  const nextVault: PikalaVault = {
    ...vault,
    brotherCollection: {
      importedAt: new Date().toISOString(),
      snapshot: {
        schemaVersion: 1,
        profile: {
          id: String(candidate.profile.id || generateLocalId()),
          name: String(candidate.profile.name),
          avatarId: String(candidate.profile.avatarId || 'pikachu'),
          lastExportedAt: candidate.profile.lastExportedAt,
        },
        cards: sanitizedCards,
      },
    },
  };

  saveVaultToStorage(nextVault);
  return { vault: nextVault, warning };
}

export function buildFullVaultBackupJson(
  vault: PikalaVault,
  includeApiKeys = false
): { filename: string; json: string } {
  const datePart = new Date().toISOString().slice(0, 10);
  const sanitizedSettings: ScannerSettings = {
    defaultScanMode: vault.scannerSettings.defaultScanMode,
    autoSkipEmptySlots: vault.scannerSettings.autoSkipEmptySlots,
    ...(includeApiKeys
      ? {
          geminiApiKey: vault.scannerSettings.geminiApiKey,
          pokemonTcgApiKey: vault.scannerSettings.pokemonTcgApiKey,
        }
      : {}),
  };

  const backup: PikalaVault = {
    ...vault,
    scannerSettings: sanitizedSettings,
  };

  return {
    filename: `pikala_backup_completo_${datePart}.json`,
    json: JSON.stringify(backup, null, 2),
  };
}

export function restoreFullVaultBackupJson(jsonText: string): PikalaVault {
  const parsed = JSON.parse(jsonText) as Partial<PikalaVault>;
  if (!parsed?.myCollection?.profile?.name || parsed.myCollection.schemaVersion !== 1) {
    throw new Error('Backup PikaLa non valido o danneggiato.');
  }

  const nextVault: PikalaVault = {
    myCollection: parsed.myCollection,
    brotherCollection: parsed.brotherCollection,
    scannerSettings: {
      ...DEFAULT_SCANNER_SETTINGS,
      ...(parsed.scannerSettings ?? {}),
    },
    cachedSets: {
      ...createSeedSetsMap(),
      ...(parsed.cachedSets ?? {}),
    },
  };
  saveVaultToStorage(nextVault);
  return nextVault;
}

export function clearBrotherCollection(vault: PikalaVault): PikalaVault {
  const nextVault: PikalaVault = {
    ...vault,
    brotherCollection: undefined,
  };
  saveVaultToStorage(nextVault);
  return nextVault;
}

export function resetEntireVault(): void {
  try {
    localStorage.removeItem(VAULT_STORAGE_KEY);
  } catch {
    // Ignora errori storage
  }
  void clearAllCachedSetsFromIdb();
}

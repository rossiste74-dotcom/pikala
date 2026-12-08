import type { CachedSetData, CatalogCard, PikalaVault } from '../types/vault';
import { searchCardsOnline } from './pokemonTcgApi';
import { parseSearchQuery } from './tcgdexApi';

export interface HybridSearchResult {
  cards: CatalogCard[];
  source: 'local_cache' | 'online_api' | 'hybrid';
  discoveredOnlineCards: CatalogCard[];
  discoveredSetNames: Record<string, { name: string; totalCards: number }>;
  errorMessage?: string;
}

function stripLeadingZeros(val: string): string {
  return val.replace(/^0+/, '') || '0';
}

export function normalizeCardNumberPart(numberStr: string): string {
  const beforeSlash = numberStr.split('/')[0]?.trim() ?? '';
  return stripLeadingZeros(beforeSlash.toLowerCase());
}

export function searchLocalCatalog(
  cachedSets: Record<string, CachedSetData>,
  ownedCards: PikalaVault['myCollection']['cards'],
  query: string,
  limit = 40
): CatalogCard[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];

  const parsed = parseSearchQuery(query);
  const queryNum = parsed.number
    ? /^\d+$/.test(parsed.number)
      ? stripLeadingZeros(parsed.number)
      : parsed.number.toLowerCase()
    : null;
  const queryTotal = parsed.total ?? null;
  const queryName = parsed.name.toLowerCase();
  const querySetId = parsed.setId?.toLowerCase() ?? null;

  const allMap = new Map<string, CatalogCard>();
  for (const setData of Object.values(cachedSets)) {
    for (const card of setData.cards) {
      allMap.set(card.cardId, card);
    }
  }
  for (const owned of Object.values(ownedCards)) {
    if (!allMap.has(owned.cardId)) {
      allMap.set(owned.cardId, {
        cardId: owned.cardId,
        setId: owned.setId,
        number: owned.number,
        name: owned.name,
        rarity: owned.rarity,
        imageSmall: owned.imageSmall,
        marketPriceEur: owned.marketPriceEur,
      });
    }
  }

  const scored: Array<{ card: CatalogCard; score: number }> = [];

  for (const card of allMap.values()) {
    const nameLower = card.name.toLowerCase();
    const cardIdLower = card.cardId.toLowerCase();
    const cardSetLower = card.setId.toLowerCase();
    const numPart = normalizeCardNumberPart(card.number);
    const totalPart = card.number.includes('/') ? Number(card.number.split('/')[1]) : null;

    let score = 0;
    if (cardIdLower === trimmed) {
      score = 100;
    } else if (queryNum) {
      const numMatches = numPart === queryNum;
      const totalMatches = !queryTotal || totalPart === queryTotal;
      const setMatches = !querySetId || cardSetLower === querySetId;
      const nameMatches = !queryName || nameLower.includes(queryName);

      if (numMatches && totalMatches && setMatches && nameMatches) {
        score = querySetId ? 99 : queryTotal ? 98 : queryName ? 95 : 90;
      } else if (numMatches && !querySetId && !queryName && !queryTotal) {
        score = 88;
      } else if (!queryTotal && !querySetId && !queryName && card.number.toLowerCase().includes(trimmed)) {
        score = 60;
      }
    } else {
      if (nameLower === trimmed) {
        score = 95;
      } else if (nameLower.startsWith(trimmed)) {
        score = 80;
      } else if (nameLower.includes(trimmed)) {
        score = 65;
      } else if (card.number.toLowerCase().includes(trimmed) || cardIdLower.includes(trimmed)) {
        score = 45;
      }
    }

    if (score > 0) {
      scored.push({ card, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name));
  return scored.slice(0, limit).map((item) => item.card);
}

/**
 * [REQ-06] Ricerca Ibrida Offline-First:
 * 1. Filtra istantaneamente nella cache locale (cachedSets + collezione utente).
 * 2. Se online e (nessun risultato locale oppure richiesta esplicita online), interroga pokemontcg.io
 *    restituendo le carte scoperte per il salvataggio automatico in cache.
 */
export async function executeHybridSearch(
  vault: PikalaVault,
  query: string,
  options: { isOnline: boolean; forceOnline?: boolean }
): Promise<HybridSearchResult> {
  const localMatches = searchLocalCatalog(vault.cachedSets, vault.myCollection.cards, query);

  if (!options.isOnline || (localMatches.length > 0 && !options.forceOnline)) {
    return {
      cards: localMatches,
      source: 'local_cache',
      discoveredOnlineCards: [],
      discoveredSetNames: {},
    };
  }

  try {
    const { cards: onlineCards, setNames } = await searchCardsOnline(
      query,
      vault.scannerSettings.pokemonTcgApiKey
    );

    const merged = new Map<string, CatalogCard>();
    for (const c of localMatches) merged.set(c.cardId, c);
    for (const c of onlineCards) {
      if (!merged.has(c.cardId)) merged.set(c.cardId, c);
    }

    return {
      cards: Array.from(merged.values()),
      source: localMatches.length > 0 ? 'hybrid' : 'online_api',
      discoveredOnlineCards: onlineCards,
      discoveredSetNames: setNames,
    };
  } catch (err) {
    return {
      cards: localMatches,
      source: 'local_cache',
      discoveredOnlineCards: [],
      discoveredSetNames: {},
      errorMessage: err instanceof Error ? err.message : 'Ricerca online non riuscita.',
    };
  }
}

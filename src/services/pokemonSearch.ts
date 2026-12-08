import { resolveExpansionBySetId } from '../data/expansionCatalog';
import {
  catalogCardToCachedCard,
  extractRawNumber,
  type CachedCard,
} from '../types/pokemon';
import type { CachedSetData } from '../types/vault';
import {
  saveCardsToCatalog,
  saveSetMetadataToCatalog,
  searchCatalogOffline,
} from './catalogDb';
import {
  buildLuceneNameQuery,
  fetchFullSetCards,
  formatCollectorNumber,
} from './pokemonTcgApi';
import { extractPriceFromApiCard, type PokemonTcgApiRawCard } from './pricingEngine';
import {
  fetchAvailableSetsTcgdex,
  fetchFullSetCardsTcgdex,
  parseSearchQuery,
  searchCardsTcgdex,
  type TcgdexSetSummary,
} from './tcgdexApi';

const POKEMON_TCG_API = 'https://api.pokemontcg.io/v2/cards';

async function fetchWithTimeout(
  url: string,
  timeoutMs = 6000,
  apiKey?: string
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey?.trim()) {
      headers['X-Api-Key'] = apiKey.trim();
    }
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fallback su Pokémon TCG API (pokemontcg.io) con retry automatico e query senza wildcard `*`
 * per evitare errori HTTP 500 sul backend Elasticsearch.
 */
async function queryPokemonTcgFallback(
  rawInput: string,
  apiKey?: string,
  retries = 1
): Promise<CachedCard[]> {
  const parsed = parseSearchQuery(rawInput);

  const buildQueryParts = (includePrintedTotal: boolean): string[] => {
    const parts: string[] = [];
    if (parsed.setId) {
      parts.push(`set.id:${parsed.setId}`);
    }
    if (parsed.name) {
      const nameQ = buildLuceneNameQuery(parsed.name);
      if (nameQ) parts.push(nameQ);
    }
    if (parsed.number) {
      parts.push(`number:${parsed.number}`);
    }
    if (includePrintedTotal && !parsed.setId && parsed.total && parsed.number) {
      parts.push(`set.printedTotal:${parsed.total}`);
    }
    return parts;
  };

  // Prima prova con set.printedTotal (evita che pageSize=30 tagli via i set meno recenti),
  // poi ripiega senza printedTotal se necessario (es. carte il cui denominatore coincide con set.total).
  const candidateQueries: string[] = [];
  const strictParts = buildQueryParts(true);
  if (strictParts.length > 0) candidateQueries.push(strictParts.join(' '));
  const relaxedParts = buildQueryParts(false);
  if (relaxedParts.length > 0 && relaxedParts.join(' ') !== strictParts.join(' ')) {
    candidateQueries.push(relaxedParts.join(' '));
  }

  for (const q of candidateQueries) {
    const url = `${POKEMON_TCG_API}?q=${encodeURIComponent(q)}&pageSize=30&orderBy=-set.releaseDate`;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetchWithTimeout(url, 8000, apiKey);
        if (!res.ok) continue;
        const json = (await res.json()) as { data?: PokemonTcgApiRawCard[] };
        const cards = json?.data ?? [];
        if (cards.length === 0) break;

        const mapped: CachedCard[] = cards.map((c) => {
          const printedTotal = c.set.printedTotal ?? c.set.total;
          const formattedNumber = formatCollectorNumber(c.number, printedTotal);
          return {
            id: c.id,
            setId: c.set?.id || 'unknown',
            setName:
              resolveExpansionBySetId(c.set?.id || '')?.name ??
              c.set?.name ??
              c.set?.id?.toUpperCase() ??
              '',
            number: formattedNumber,
            rawNumber: extractRawNumber(c.number),
            name: c.name,
            rarity: c.rarity || 'Common',
            imageSmall: c.images?.small || '',
            imageLarge: c.images?.large || '',
            marketPriceEur: extractPriceFromApiCard(c),
            source: 'pokemontcg',
            cachedAt: Date.now(),
          };
        });

        if (parsed.total) {
          const padded = String(parsed.total).padStart(3, '0');
          const filtered = mapped.filter(
            (item) => item.number.endsWith(`/${padded}`) || item.number.endsWith(`/${parsed.total}`)
          );
          if (filtered.length > 0) return filtered;
        }

        return mapped;
      } catch {
        if (attempt === retries) break;
      }
    }
  }

  return [];
}

export interface HybridSearchOptions {
  isOnline?: boolean;
  apiKey?: string;
  onOfflineResults?: (cards: CachedCard[]) => void;
}

export interface HybridSearchPipelineResult {
  cards: CachedCard[];
  source: 'offline' | 'tcgdex' | 'pokemontcg';
}

/**
 * Motore di ricerca Multi-API (TECH_SPEC_SEARCH_DB.md):
 * 1. Controllo immediato offline in IndexedDB (pikala_catalog_db) -> Stale-While-Revalidate.
 * 2. Provider primario: TCGdex IT con fallback automatico su EN.
 * 3. Provider fallback: Pokémon TCG API (con retry + prezzi mercato).
 * 4. Auto-caching dei risultati di rete in IndexedDB.
 */
export async function searchPokemonCardsHybrid(
  rawInput: string,
  options: HybridSearchOptions = {}
): Promise<HybridSearchPipelineResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { cards: [], source: 'offline' };
  }

  // A. Controllo immediato offline in IndexedDB (0 ms)
  const offlineResults = await searchCatalogOffline(trimmed);
  if (offlineResults.length > 0) {
    options.onOfflineResults?.(offlineResults);
  }

  const online =
    options.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : true);
  if (!online) {
    return { cards: offlineResults, source: 'offline' };
  }

  // B. Provider primario: TCGdex IT -> EN
  let onlineCards: CachedCard[] = [];
  let source: HybridSearchPipelineResult['source'] = 'tcgdex';

  try {
    const tcgdexRes = await searchCardsTcgdex(trimmed);
    onlineCards = tcgdexRes.cards.map((card) => {
      const setName =
        tcgdexRes.setNames[card.setId]?.name ??
        resolveExpansionBySetId(card.setId)?.name ??
        card.setId.toUpperCase();
      return {
        ...catalogCardToCachedCard(card, setName, 'tcgdex'),
        imageLarge: card.imageSmall.endsWith('/low.webp')
          ? card.imageSmall.replace(/\/low\.webp$/, '/high.webp')
          : card.imageSmall,
      };
    });
  } catch {
    onlineCards = [];
  }

  // C. Fallback automatico su Pokémon TCG API se TCGdex non trova nulla o va in timeout
  if (onlineCards.length === 0) {
    onlineCards = await queryPokemonTcgFallback(trimmed, options.apiKey, 1);
    if (onlineCards.length > 0) {
      source = 'pokemontcg';
    }
  }

  // D. Auto-caching in IndexedDB per ricerche future istantanee offline
  if (onlineCards.length > 0) {
    await saveCardsToCatalog(onlineCards);
    return { cards: onlineCards, source };
  }

  return { cards: offlineResults, source: 'offline' };
}

/**
 * Sezione 5: Lista espansioni recenti da TCGdex (/v2/it/sets) per "Modalità Offline Set".
 */
export async function fetchRecentOfflineSets(): Promise<TcgdexSetSummary[]> {
  return fetchAvailableSetsTcgdex();
}

/**
 * Sezione 5: Scarica un'intera espansione in una singola chiamata TCGdex (~40 KB),
 * salva tutte le carte in pikala_catalog_db (IndexedDB) e restituisce CachedSetData
 * pronto per la griglia 3x3 del raccoglitore.
 */
export async function downloadFullSetForOffline(
  setId: string,
  fallbackSetName?: string,
  pokemonTcgApiKey?: string
): Promise<CachedSetData> {
  let fullSet: CachedSetData;
  let source: CachedCard['source'] = 'tcgdex';

  try {
    fullSet = await fetchFullSetCardsTcgdex(setId, fallbackSetName);
  } catch {
    fullSet = await fetchFullSetCards(setId, pokemonTcgApiKey, fallbackSetName);
    source = 'pokemontcg';
  }

  const cachedCards: CachedCard[] = fullSet.cards.map((card) => ({
    ...catalogCardToCachedCard(card, fullSet.name, source),
    imageLarge: card.imageSmall.endsWith('/low.webp')
      ? card.imageSmall.replace(/\/low\.webp$/, '/high.webp')
      : card.imageSmall,
  }));

  await saveCardsToCatalog(cachedCards);
  await saveSetMetadataToCatalog({
    id: fullSet.setId,
    name: fullSet.name,
    cardCount: fullSet.totalCards,
    syncedAt: Date.now(),
  });

  return fullSet;
}

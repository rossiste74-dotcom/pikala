import type { CachedSetData, CatalogCard } from '../types/vault';
import { extractPriceFromApiCard, type PokemonTcgApiRawCard } from './pricingEngine';
import {
  fetchAvailableSetsTcgdex,
  fetchFullSetCardsTcgdex,
  parseSearchQuery,
  searchCardsTcgdex,
} from './tcgdexApi';

const API_BASE = 'https://api.pokemontcg.io/v2';
const PTCG_TIMEOUT_MS = 5500;

export interface PokemonTcgSetSummary {
  id: string;
  name: string;
  series: string;
  printedTotal: number;
  total: number;
  releaseDate: string;
  symbolUrl?: string;
}

function buildHeaders(apiKey?: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (apiKey?.trim()) {
    headers['X-Api-Key'] = apiKey.trim();
  }
  return headers;
}

async function fetchPtcgJson<T>(url: string, apiKey?: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PTCG_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: buildHeaders(apiKey),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Errore Pokémon TCG API (${res.status}).`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export function formatCollectorNumber(number: string, printedTotal?: number): string {
  const raw = number.trim();
  if (!printedTotal || raw.includes('/')) return raw;
  const numericOnly = /^\d+$/.test(raw);
  if (!numericOnly) return raw;
  const paddedNum = raw.padStart(3, '0');
  const paddedTotal = String(printedTotal).padStart(3, '0');
  return `${paddedNum}/${paddedTotal}`;
}

export function mapApiCardToCatalogCard(raw: PokemonTcgApiRawCard): CatalogCard {
  const printedTotal = raw.set.printedTotal ?? raw.set.total;
  return {
    cardId: raw.id,
    setId: raw.set.id,
    number: formatCollectorNumber(raw.number, printedTotal),
    name: raw.name,
    rarity: raw.rarity ?? 'Common',
    imageSmall: raw.images?.small ?? raw.images?.large ?? '',
    marketPriceEur: extractPriceFromApiCard(raw),
  };
}

/**
 * Costruisce una query Lucene priva di wildcard `*` (i wildcard su api.pokemontcg.io
 * causano HTTP 500 sul backend Elasticsearch).
 */
export function buildLuceneNameQuery(rawName: string): string {
  const tokens = rawName
    .replace(/["*:()[\]{}]/g, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) return '';
  if (tokens.length === 1) return `name:"${tokens[0]}"`;
  return tokens.map((token) => `name:"${token}"`).join(' ');
}

export async function fetchAvailableSets(apiKey?: string): Promise<PokemonTcgSetSummary[]> {
  try {
    const json = await fetchPtcgJson<{
      data?: Array<{
        id: string;
        name: string;
        series?: string;
        printedTotal?: number;
        total?: number;
        releaseDate?: string;
        images?: { symbol?: string };
      }>;
    }>(`${API_BASE}/sets?orderBy=-releaseDate&pageSize=60`, apiKey);

    const mapped = (json.data ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      series: item.series ?? 'Scarlet & Violet',
      printedTotal: item.printedTotal ?? item.total ?? 150,
      total: item.total ?? item.printedTotal ?? 150,
      releaseDate: item.releaseDate ?? '',
      symbolUrl: item.images?.symbol,
    }));
    if (mapped.length > 0) return mapped;
  } catch {
    // Fallback automatico su TCGdex in caso di errore/500 di pokemontcg.io
  }

  return fetchAvailableSetsTcgdex();
}

export async function fetchFullSetCards(
  setId: string,
  apiKey?: string,
  fallbackSetName?: string
): Promise<CachedSetData> {
  try {
    const allCards: CatalogCard[] = [];
    let setName = fallbackSetName ?? setId.toUpperCase();
    let totalCards = 0;
    let page = 1;
    let hasMore = true;

    while (hasMore && page <= 4) {
      const url = `${API_BASE}/cards?q=${encodeURIComponent(`set.id:${setId}`)}&orderBy=number&pageSize=250&page=${page}`;
      const json = await fetchPtcgJson<{
        data?: PokemonTcgApiRawCard[];
        totalCount?: number;
      }>(url, apiKey);

      const batch = json.data ?? [];
      if (batch.length > 0 && batch[0].set) {
        setName = batch[0].set.name || setName;
        totalCards =
          batch[0].set.printedTotal ?? batch[0].set.total ?? json.totalCount ?? batch.length;
      }

      for (const rawCard of batch) {
        allCards.push(mapApiCardToCatalogCard(rawCard));
      }

      const totalCount = json.totalCount ?? batch.length;
      if (allCards.length >= totalCount || batch.length < 250) {
        hasMore = false;
      } else {
        page += 1;
      }
    }

    if (allCards.length > 0) {
      return {
        setId,
        name: setName,
        totalCards: totalCards || allCards.length,
        fetchedAt: new Date().toISOString(),
        isSeedSubset: false,
        cards: allCards,
      };
    }
  } catch {
    // Fallback su TCGdex
  }

  return fetchFullSetCardsTcgdex(setId, fallbackSetName);
}

export async function searchCardsOnline(
  query: string,
  apiKey?: string
): Promise<{
  cards: CatalogCard[];
  setNames: Record<string, { name: string; totalCards: number }>;
}> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { cards: [], setNames: {} };
  }

  const parsed = parseSearchQuery(trimmed);
  // Richiede almeno una cifra nella seconda parte per non confondere "Ho-Oh" o "Chien-Pao" con un cardId
  const idMatch = /^([a-z]{2,8}\d*(?:pt\d)?)-([a-z]*\d+[a-z]*)$/i.exec(trimmed);

  const luceneParts: string[] = [];
  if (idMatch) {
    luceneParts.push(`id:${idMatch[1].toLowerCase()}-${idMatch[2]}`);
  } else {
    if (parsed.name) {
      const nameQuery = buildLuceneNameQuery(parsed.name);
      if (nameQuery) luceneParts.push(nameQuery);
    }
    if (parsed.number) {
      luceneParts.push(`number:${parsed.number}`);
    }
  }
  const luceneQuery = luceneParts.join(' ');

  const runPokemonTcg = async () => {
    if (!luceneQuery) return { cards: [] as CatalogCard[], setNames: {} as Record<string, { name: string; totalCards: number }> };
    const url = `${API_BASE}/cards?q=${encodeURIComponent(luceneQuery)}&orderBy=-set.releaseDate&pageSize=36`;
    const json = await fetchPtcgJson<{ data?: PokemonTcgApiRawCard[] }>(url, apiKey);
    const setNames: Record<string, { name: string; totalCards: number }> = {};
    let cards = (json.data ?? []).map((raw) => {
      if (raw.set?.id) {
        setNames[raw.set.id] = {
          name: raw.set.name,
          totalCards: raw.set.printedTotal ?? raw.set.total ?? 150,
        };
      }
      return mapApiCardToCatalogCard(raw);
    });
    if (parsed.total) {
      cards = cards.filter((c) => c.number.endsWith(`/${String(parsed.total).padStart(3, '0')}`));
    }
    return { cards, setNames };
  };

  // Interroga in parallelo Pokémon TCG API e TCGdex (IT/EN) e unisce i risultati:
  // se uno dei due dà errore 500/502 o non conosce la carta, l'altro compensa.
  const [ptcgRes, tcgdexRes] = await Promise.allSettled([
    runPokemonTcg(),
    searchCardsTcgdex(trimmed),
  ]);

  if (ptcgRes.status === 'rejected' && tcgdexRes.status === 'rejected') {
    throw new Error('Ricerca online non disponibile al momento. Riprova tra qualche istante.');
  }

  const merged = new Map<string, CatalogCard>();
  const setNames: Record<string, { name: string; totalCards: number }> = {};
  for (const res of [ptcgRes, tcgdexRes]) {
    if (res.status !== 'fulfilled') continue;
    for (const card of res.value.cards) {
      if (!merged.has(card.cardId)) merged.set(card.cardId, card);
    }
    Object.assign(setNames, { ...res.value.setNames, ...setNames });
  }

  return { cards: Array.from(merged.values()), setNames };
}

export async function searchCardsByScanHints(
  params: { setId?: string; number?: string; setTotal?: number; name?: string },
  apiKey?: string
): Promise<{
  cards: CatalogCard[];
  setNames: Record<string, { name: string; totalCards: number }>;
}> {
  const rawNum = params.number?.split('/')[0]?.trim() || '';
  const cleanNum = /^\d+$/.test(rawNum) ? rawNum.replace(/^0+/, '') || '0' : rawNum.toUpperCase();
  const cleanName = params.name?.replace(/["*:]/g, ' ').trim() || '';

  // 1. Provider primario: TCGdex (veloce, IT+EN, supporta zero-padding localId e cache set in memoria)
  try {
    const primaryQuery =
      cleanNum && params.setTotal
        ? `${cleanNum}/${params.setTotal}`
        : cleanName || cleanNum;
    const tcgdexPrimary = await searchCardsTcgdex(primaryQuery, {
      setId: params.setId,
      number: cleanNum || undefined,
      setTotal: params.setTotal,
    });
    if (tcgdexPrimary.cards.length > 0) {
      return tcgdexPrimary;
    }

    // Se la combinazione numero+totale non ha dato risultati ma abbiamo un nome OCR,
    // riprova con il nome o con la parola più lunga pulita (compensa rumore OCR es. "Pikachu @x")
    if (cleanName) {
      const nameOnly = await searchCardsTcgdex(cleanName, {
        setId: params.setId,
        setTotal: params.setTotal,
      });
      if (nameOnly.cards.length > 0) {
        return nameOnly;
      }

      const longestWord = cleanName
        .split(/\s+/)
        .map((w) => w.replace(/[^a-zA-ZÀ-ÿ'-]/g, ''))
        .filter((w) => w.length >= 4)
        .sort((a, b) => b.length - a.length)[0];

      if (longestWord && longestWord.toLowerCase() !== cleanName.toLowerCase()) {
        const wordOnly = await searchCardsTcgdex(longestWord, {
          setId: params.setId,
          setTotal: params.setTotal,
        });
        if (wordOnly.cards.length > 0) {
          return wordOnly;
        }
      }
    }
  } catch {
    // Fallback su Pokémon TCG API
  }

  // 2. Fallback: Pokémon TCG API
  const parts: string[] = [];
  if (params.setId) {
    parts.push(`set.id:${params.setId}`);
  }
  if (cleanNum) {
    parts.push(`number:${cleanNum}`);
  }
  if (!params.setId && params.setTotal && cleanNum) {
    parts.push(`set.printedTotal:${params.setTotal}`);
  }
  if ((parts.length === 0 || (!params.setId && !params.setTotal)) && cleanName) {
    const nameLucene = buildLuceneNameQuery(cleanName);
    if (nameLucene) parts.push(nameLucene);
  }

  if (parts.length > 0) {
    try {
      const luceneQuery = parts.join(' ');
      const url = `${API_BASE}/cards?q=${encodeURIComponent(luceneQuery)}&orderBy=-set.releaseDate&pageSize=24`;
      const json = await fetchPtcgJson<{ data?: PokemonTcgApiRawCard[] }>(url, apiKey);
      const batch = json.data ?? [];
      if (batch.length > 0) {
        const setNames: Record<string, { name: string; totalCards: number }> = {};
        const cards = batch.map((raw) => {
          if (raw.set?.id) {
            setNames[raw.set.id] = {
              name: raw.set.name,
              totalCards: raw.set.printedTotal ?? raw.set.total ?? 150,
            };
          }
          return mapApiCardToCatalogCard(raw);
        });
        return { cards, setNames };
      }
    } catch {
      // Nessun risultato disponibile
    }
  }

  return { cards: [], setNames: {} };
}

import type { CachedSetData, CatalogCard } from '../types/vault';
import { extractPriceFromApiCard, type PokemonTcgApiRawCard } from './pricingEngine';

const API_BASE = 'https://api.pokemontcg.io/v2';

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

export async function fetchAvailableSets(apiKey?: string): Promise<PokemonTcgSetSummary[]> {
  const res = await fetch(`${API_BASE}/sets?orderBy=-releaseDate&pageSize=60`, {
    headers: buildHeaders(apiKey),
  });
  if (!res.ok) {
    throw new Error(`Errore Pokémon TCG API (${res.status}) nel recupero espansioni.`);
  }

  const json = (await res.json()) as {
    data?: Array<{
      id: string;
      name: string;
      series?: string;
      printedTotal?: number;
      total?: number;
      releaseDate?: string;
      images?: { symbol?: string };
    }>;
  };

  return (json.data ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    series: item.series ?? 'Scarlet & Violet',
    printedTotal: item.printedTotal ?? item.total ?? 150,
    total: item.total ?? item.printedTotal ?? 150,
    releaseDate: item.releaseDate ?? '',
    symbolUrl: item.images?.symbol,
  }));
}

export async function fetchFullSetCards(
  setId: string,
  apiKey?: string,
  fallbackSetName?: string
): Promise<CachedSetData> {
  const allCards: CatalogCard[] = [];
  let setName = fallbackSetName ?? setId.toUpperCase();
  let totalCards = 0;
  let page = 1;
  let hasMore = true;

  while (hasMore && page <= 4) {
    const url = `${API_BASE}/cards?q=${encodeURIComponent(`set.id:${setId}`)}&orderBy=number&pageSize=250&page=${page}`;
    const res = await fetch(url, { headers: buildHeaders(apiKey) });
    if (!res.ok) {
      throw new Error(`Errore Pokémon TCG API (${res.status}) nel download del set ${setId}.`);
    }

    const json = (await res.json()) as {
      data?: PokemonTcgApiRawCard[];
      totalCount?: number;
      count?: number;
    };

    const batch = json.data ?? [];
    if (batch.length > 0 && batch[0].set) {
      setName = batch[0].set.name || setName;
      totalCards = batch[0].set.printedTotal ?? batch[0].set.total ?? json.totalCount ?? batch.length;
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

  return {
    setId,
    name: setName,
    totalCards: totalCards || allCards.length,
    fetchedAt: new Date().toISOString(),
    isSeedSubset: false,
    cards: allCards,
  };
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

  let luceneQuery: string;
  const slashMatch = /^0*(\d{1,3})\s*\/\s*0*(\d{1,3})$/.exec(trimmed);
  const idMatch = /^([a-z0-9]+)-([a-z0-9]+)$/i.exec(trimmed);

  if (idMatch) {
    luceneQuery = `id:${idMatch[1]}-${idMatch[2]}`;
  } else if (slashMatch) {
    const num = slashMatch[1];
    const total = slashMatch[2];
    luceneQuery = `number:${num} set.printedTotal:${total}`;
  } else if (/^\d{1,3}$/.test(trimmed)) {
    const num = String(Number(trimmed));
    luceneQuery = `number:${num}`;
  } else {
    const safeName = trimmed.replace(/["*:]/g, ' ').trim();
    luceneQuery = `name:"*${safeName}*"`;
  }

  const url = `${API_BASE}/cards?q=${encodeURIComponent(luceneQuery)}&orderBy=-set.releaseDate&pageSize=24`;
  const res = await fetch(url, { headers: buildHeaders(apiKey) });
  if (!res.ok) {
    throw new Error(`Errore ricerca online (${res.status}).`);
  }

  const json = (await res.json()) as { data?: PokemonTcgApiRawCard[] };
  const setNames: Record<string, { name: string; totalCards: number }> = {};
  const cards = (json.data ?? []).map((raw) => {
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

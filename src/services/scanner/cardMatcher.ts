import type { CachedSetData, CatalogCard } from '../../types/vault';
import { normalizeCardNumberPart } from '../catalogSearch';
import { searchCardsOnline } from '../pokemonTcgApi';

export interface ScanMatchQuery {
  name?: string;
  number?: string;
  setTotal?: number;
  setHint?: string;
}

export interface CardMatchOutcome {
  matchedCard: CatalogCard | null;
  confidence: 'high' | 'medium' | 'low';
  candidates: CatalogCard[];
}

function diceSimilarity(a: string, b: string): number {
  const s1 = a.toLowerCase().trim();
  const s2 = b.toLowerCase().trim();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.includes(s2) || s2.includes(s1)) return 0.85;
  if (s1.length < 2 || s2.length < 2) return 0;

  const bigrams = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }

  let intersection = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = bigrams.get(bg) ?? 0;
    if (count > 0) {
      bigrams.set(bg, count - 1);
      intersection += 1;
    }
  }

  return (2 * intersection) / (s1.length - 1 + (s2.length - 1));
}

function parseQueryNumber(raw?: string): { num?: string; total?: number } {
  if (!raw) return {};
  const cleaned = raw.trim();
  const slash = /^0*(\d{1,3})\s*\/\s*0*(\d{1,3})$/.exec(cleaned);
  if (slash) {
    return { num: String(Number(slash[1])), total: Number(slash[2]) };
  }
  const numOnly = /^0*(\d{1,3})$/.exec(cleaned);
  if (numOnly) {
    return { num: String(Number(numOnly[1])) };
  }
  return {};
}

export function matchCardInLocalCache(
  query: ScanMatchQuery,
  cachedSets: Record<string, CachedSetData>,
  preferredSetId?: string
): CardMatchOutcome {
  const parsedFromNum = parseQueryNumber(query.number);
  const targetNum = parsedFromNum.num;
  const targetTotal = query.setTotal ?? parsedFromNum.total;

  const allSets = Object.values(cachedSets);
  const scored: Array<{ card: CatalogCard; score: number }> = [];

  for (const setObj of allSets) {
    const setBoost = preferredSetId && setObj.setId === preferredSetId ? 25 : 0;
    const setHintBoost =
      query.setHint &&
      (setObj.name.toLowerCase().includes(query.setHint.toLowerCase()) ||
        setObj.setId.toLowerCase() === query.setHint.toLowerCase())
        ? 18
        : 0;
    const totalMatchBoost = targetTotal && setObj.totalCards === targetTotal ? 20 : 0;

    for (const card of setObj.cards) {
      let score = 0;
      const cardNum = normalizeCardNumberPart(card.number);

      if (targetNum && cardNum === targetNum) {
        score += 55 + totalMatchBoost + setBoost + setHintBoost;
      }

      if (query.name) {
        const sim = diceSimilarity(query.name, card.name);
        if (sim >= 0.45) {
          score += Math.round(sim * 45);
          if (!targetNum) {
            score += setBoost + setHintBoost;
          }
        }
      }

      if (score >= 40) {
        scored.push({ card, score });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const candidates = scored.slice(0, 5).map((s) => s.card);

  if (scored.length === 0) {
    return { matchedCard: null, confidence: 'low', candidates: [] };
  }

  const best = scored[0];
  const confidence = best.score >= 85 ? 'high' : best.score >= 60 ? 'medium' : 'low';
  return {
    matchedCard: best.card,
    confidence,
    candidates,
  };
}

export async function matchScannedCard(
  query: ScanMatchQuery,
  options: {
    cachedSets: Record<string, CachedSetData>;
    preferredSetId?: string;
    isOnline: boolean;
    pokemonTcgApiKey?: string;
  }
): Promise<CardMatchOutcome & { discoveredCards: CatalogCard[] }> {
  const localOutcome = matchCardInLocalCache(
    query,
    options.cachedSets,
    options.preferredSetId
  );

  if (localOutcome.matchedCard && localOutcome.confidence !== 'low') {
    return { ...localOutcome, discoveredCards: [] };
  }

  if (!options.isOnline) {
    return { ...localOutcome, discoveredCards: [] };
  }

  const onlineQuery =
    query.number && query.setTotal
      ? `${query.number.split('/')[0]}/${query.setTotal}`
      : query.name || query.number || '';

  if (!onlineQuery.trim()) {
    return { ...localOutcome, discoveredCards: [] };
  }

  try {
    const { cards } = await searchCardsOnline(onlineQuery, options.pokemonTcgApiKey);
    if (cards.length === 0) {
      return { ...localOutcome, discoveredCards: [] };
    }

    const tempSets: Record<string, CachedSetData> = {
      ...options.cachedSets,
      __online_temp__: {
        setId: '__online_temp__',
        name: 'Online',
        totalCards: 0,
        fetchedAt: new Date().toISOString(),
        cards,
      },
    };
    const refined = matchCardInLocalCache(query, tempSets, options.preferredSetId);
    return {
      ...refined,
      discoveredCards: cards,
    };
  } catch {
    return { ...localOutcome, discoveredCards: [] };
  }
}

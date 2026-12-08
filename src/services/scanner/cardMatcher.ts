import {
  extractExpansionCodeFromText,
  findExpansionsByPrintedTotal,
  resolveExpansionBySetId,
} from '../../data/expansionCatalog';
import { cachedCardToCatalogCard } from '../../types/pokemon';
import type { CachedSetData, CatalogCard } from '../../types/vault';
import { searchCatalogOffline } from '../catalogDb';
import { normalizeCardNumberPart } from '../catalogSearch';
import { searchCardsByScanHints } from '../pokemonTcgApi';
import type { ParsedOcrHints } from './ocrWorker';

export interface ScanMatchQuery {
  name?: string;
  number?: string;
  setTotal?: number;
  setId?: string;
  setHint?: string;
}

export interface CardMatchOutcome {
  matchedCard: CatalogCard | null;
  confidence: 'high' | 'medium' | 'low';
  candidates: CatalogCard[];
}

export interface PageExpansionConsensus {
  consensusSetId?: string;
  consensusSetTotal?: number;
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

function bestNameSimilarity(ocrName: string, cardName: string): number {
  let best = diceSimilarity(ocrName, cardName);
  const tokens = ocrName
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 4);
  if (tokens.length > 1) {
    for (const token of tokens) {
      const sim = diceSimilarity(token, cardName);
      if (sim > best) best = sim;
    }
  }
  return best;
}

function parseQueryNumber(raw?: string): { num?: string; total?: number } {
  if (!raw) return {};
  const cleaned = raw.trim();
  const tgSlash = /^((?:TG|GG|SV|RC)\d{1,2})\s*\/\s*(?:TG|GG|SV|RC)?0*(\d{1,3})$/i.exec(cleaned);
  if (tgSlash) {
    return { num: tgSlash[1].toLowerCase(), total: Number(tgSlash[2]) };
  }
  const slash = /^0*(\d{1,3})\s*\/\s*0*(\d{1,3})$/.exec(cleaned);
  if (slash) {
    return { num: String(Number(slash[1])), total: Number(slash[2]) };
  }
  const promo = /^((?:SWSH|SVP|SMP|XYP|BWP)\d{1,3})$/i.exec(cleaned);
  if (promo) {
    return { num: promo[1].toLowerCase() };
  }
  const numOnly = /^0*(\d{1,3})$/.exec(cleaned);
  if (numOnly) {
    return { num: String(Number(numOnly[1])) };
  }
  return {};
}

/**
 * In una pagina 3x3 di un raccoglitore, se almeno 2 tasche mostrano chiaramente
 * la stessa espansione (codice set o totale carte), la usa come suggerimento di fallback
 * per eventuali tasche della stessa pagina con riflessi di luce sul codice.
 * Se il totale carte identifica univocamente un'espansione nota (es. 191 -> sv8, 165 -> sv3pt5),
 * risolve automaticamente anche consensusSetId per consentire il pre-fetch del set intero.
 */
export function inferPageExpansionConsensus(
  hintsList: ParsedOcrHints[]
): PageExpansionConsensus {
  const setIdCounts = new Map<string, number>();
  const totalCounts = new Map<number, number>();

  for (const h of hintsList) {
    if (h.resolvedSetId) {
      setIdCounts.set(h.resolvedSetId, (setIdCounts.get(h.resolvedSetId) ?? 0) + 1);
    }
    if (h.parsedSetTotal) {
      totalCounts.set(h.parsedSetTotal, (totalCounts.get(h.parsedSetTotal) ?? 0) + 1);
    }
  }

  let consensusSetId: string | undefined;
  let maxSetCount = 1;
  for (const [setId, count] of setIdCounts.entries()) {
    if (count > maxSetCount) {
      maxSetCount = count;
      consensusSetId = setId;
    }
  }

  let consensusSetTotal: number | undefined;
  let maxTotalCount = 1;
  for (const [total, count] of totalCounts.entries()) {
    if (count > maxTotalCount) {
      maxTotalCount = count;
      consensusSetTotal = total;
    }
  }

  // Se 1 sola tasca ha letto il codice 3 lettere (es. SSP) ma almeno 2 tasche hanno il totale corrispondente (191),
  // promuove quel setId come consenso della pagina!
  if (!consensusSetId && consensusSetTotal) {
    for (const [setId] of setIdCounts.entries()) {
      const meta = resolveExpansionBySetId(setId);
      if (meta && meta.printedTotal === consensusSetTotal) {
        consensusSetId = setId;
        break;
      }
    }
  }

  // Se ancora manca consensusSetId ma consensusSetTotal corrisponde a 1 sola espansione nota, risolvilo
  if (!consensusSetId && consensusSetTotal) {
    const byTotal = findExpansionsByPrintedTotal(consensusSetTotal);
    if (byTotal.length === 1) {
      consensusSetId = byTotal[0].setId;
    }
  }

  if (!consensusSetTotal && consensusSetId) {
    consensusSetTotal = resolveExpansionBySetId(consensusSetId)?.printedTotal;
  }

  return { consensusSetId, consensusSetTotal };
}

export function matchCardInLocalCache(
  query: ScanMatchQuery,
  cachedSets: Record<string, CachedSetData>,
  fallbackSetId?: string
): CardMatchOutcome {
  const parsedFromNum = parseQueryNumber(query.number);
  const targetNum = parsedFromNum.num;

  const hintMeta = query.setHint ? extractExpansionCodeFromText(query.setHint) : undefined;
  const explicitSetId = query.setId ?? hintMeta?.setId;
  const targetTotal = query.setTotal ?? parsedFromNum.total ?? hintMeta?.printedTotal;

  const allSets = Object.values(cachedSets);
  const scored: Array<{ card: CatalogCard; score: number }> = [];

  for (const setObj of allSets) {
    const knownMeta = resolveExpansionBySetId(setObj.setId);
    const setTotalCards = setObj.totalCards || knownMeta?.printedTotal || 0;

    let setAlignmentScore = 0;
    if (explicitSetId) {
      setAlignmentScore += setObj.setId === explicitSetId ? 40 : -60;
    } else if (fallbackSetId && setObj.setId === fallbackSetId) {
      setAlignmentScore += 15;
    }

    if (query.setHint && !hintMeta) {
      const hintLower = query.setHint.toLowerCase();
      if (
        setObj.name.toLowerCase().includes(hintLower) ||
        setObj.setId.toLowerCase() === hintLower
      ) {
        setAlignmentScore += 25;
      }
    }

    if (targetTotal && setTotalCards > 0) {
      setAlignmentScore += setTotalCards === targetTotal ? 35 : -50;
    }

    for (const card of setObj.cards) {
      let score = 0;
      const cardNum = normalizeCardNumberPart(card.number);
      const cardSlashTotal = card.number.includes('/') ? Number(card.number.split('/')[1]) : null;

      if (targetNum && cardNum === targetNum) {
        score += 55 + setAlignmentScore;
        if (targetTotal && cardSlashTotal && cardSlashTotal !== targetTotal) {
          score -= 40;
        }
      }

      if (query.name) {
        const sim = bestNameSimilarity(query.name, card.name);
        if (sim >= 0.42) {
          score += Math.round(sim * 45);
          if (!targetNum) {
            score += setAlignmentScore;
          }
        }
      }

      if (score >= 42) {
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
    fallbackSetId?: string;
    isOnline: boolean;
    pokemonTcgApiKey?: string;
  }
): Promise<
  CardMatchOutcome & {
    discoveredCards: CatalogCard[];
    discoveredSetNames: Record<string, { name: string; totalCards: number }>;
  }
> {
  let localOutcome = matchCardInLocalCache(
    query,
    options.cachedSets,
    options.fallbackSetId
  );

  if (localOutcome.matchedCard && localOutcome.confidence === 'high') {
    return { ...localOutcome, discoveredCards: [], discoveredSetNames: {} };
  }

  // Controllo aggiuntivo in pikala_catalog_db (IndexedDB) prima della rete
  const idbSearchTerm =
    query.number && query.setTotal
      ? `${query.number}/${query.setTotal}`
      : query.name || query.number || '';
  if (idbSearchTerm) {
    const idbMatches = await searchCatalogOffline(idbSearchTerm);
    if (idbMatches.length > 0) {
      const mergedSets: Record<string, CachedSetData> = { ...options.cachedSets };
      for (const cached of idbMatches) {
        const card = cachedCardToCatalogCard(cached);
        const existing = mergedSets[card.setId];
        if (!existing) {
          mergedSets[card.setId] = {
            setId: card.setId,
            name: cached.setName || card.setId.toUpperCase(),
            totalCards:
              resolveExpansionBySetId(card.setId)?.printedTotal ??
              (card.number.includes('/') ? Number(card.number.split('/')[1]) || 0 : 0),
            fetchedAt: new Date().toISOString(),
            cards: [card],
          };
        } else if (!existing.cards.some((c) => c.cardId === card.cardId)) {
          mergedSets[card.setId] = {
            ...existing,
            cards: [...existing.cards, card],
          };
        }
      }
      localOutcome = matchCardInLocalCache(query, mergedSets, options.fallbackSetId);
      if (localOutcome.matchedCard && localOutcome.confidence === 'high') {
        return { ...localOutcome, discoveredCards: [], discoveredSetNames: {} };
      }
    }
  }

  if (!options.isOnline) {
    return { ...localOutcome, discoveredCards: [], discoveredSetNames: {} };
  }

  const parsedNum = parseQueryNumber(query.number);
  const hintMeta = query.setHint ? extractExpansionCodeFromText(query.setHint) : undefined;
  const resolvedSetId = query.setId ?? hintMeta?.setId;
  const resolvedTotal = query.setTotal ?? parsedNum.total ?? hintMeta?.printedTotal;

  if (!query.name && !parsedNum.num && !resolvedSetId) {
    return { ...localOutcome, discoveredCards: [], discoveredSetNames: {} };
  }

  try {
    const { cards, setNames } = await searchCardsByScanHints(
      {
        setId: resolvedSetId,
        number: parsedNum.num,
        setTotal: resolvedTotal,
        name: query.name,
      },
      options.pokemonTcgApiKey
    );

    if (cards.length === 0) {
      return { ...localOutcome, discoveredCards: [], discoveredSetNames: {} };
    }

    // Costruisce una vista temporanea raggruppata per setId reale così da applicare i pesi di setId/totalCards
    const tempSets: Record<string, CachedSetData> = { ...options.cachedSets };
    for (const card of cards) {
      const existing = tempSets[card.setId];
      const apiMeta = setNames[card.setId];
      const catalogMeta = resolveExpansionBySetId(card.setId);
      if (!existing) {
        tempSets[card.setId] = {
          setId: card.setId,
          name: catalogMeta?.name ?? apiMeta?.name ?? card.setId.toUpperCase(),
          totalCards: catalogMeta?.printedTotal ?? apiMeta?.totalCards ?? 0,
          fetchedAt: new Date().toISOString(),
          cards: [card],
        };
      } else if (!existing.cards.some((c) => c.cardId === card.cardId)) {
        tempSets[card.setId] = {
          ...existing,
          cards: [...existing.cards, card],
        };
      }
    }

    const refined = matchCardInLocalCache(query, tempSets, options.fallbackSetId);
    return {
      ...refined,
      discoveredCards: cards,
      discoveredSetNames: setNames,
    };
  } catch {
    return { ...localOutcome, discoveredCards: [], discoveredSetNames: {} };
  }
}

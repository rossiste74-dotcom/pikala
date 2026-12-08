import type { ScannedReviewItem } from '../components/scanner/BatchScanReview';
import { resolveExpansionByCode } from '../data/expansionCatalog';
import type { CachedSetData, CardEntry, CatalogCard } from '../types/vault';
import { matchScannedCard } from './scanner/cardMatcher';
import { parseSearchQuery } from './tcgdexApi';

export interface JsonImportRow {
  nome: string;
  numero: string;
  qty: number;
  setHint?: string;
}

export const SAMPLE_IMPORT_JSON = JSON.stringify(
  [
    { nome: 'Pikachu', numero: '025/165', qty: 1 },
    { nome: 'Krokorok', numero: '112/195', qty: 1 },
    { nome: 'Venusaur V', numero: 'SWSH100', qty: 1 },
    { nome: 'Pikachu ex', numero: '057/191', qty: 2 },
  ],
  null,
  2
);

function pickFirstString(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return '';
}

function pickQty(obj: Record<string, unknown>): number {
  const keys = ['qty', 'quantita', 'quantità', 'count', 'copie', 'quantity'];
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Math.max(1, Math.min(99, Math.round(val)));
    }
    if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
      return Math.max(1, Math.min(99, Number(val.trim())));
    }
  }
  return 1;
}

function extractJsonPayloadFromText(rawInput: string): unknown {
  const cleaned = rawInput.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new Error('Il file o testo JSON condiviso è vuoto.');
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    // 1. Prova a estrarre un blocco markdown ```json ... ``` (es. condiviso da Gemini/ChatGPT)
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {
        // Continua con ricerca parentesi
      }
    }

    // 2. Prova a estrarre il primo array [...] o oggetto {...} immerso nel testo condiviso
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        return JSON.parse(cleaned.slice(firstBracket, lastBracket + 1));
      } catch {
        // Continua
      }
    }

    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        // Fallimento definitivo
      }
    }

    throw new Error('File JSON non valido: controlla la sintassi (virgole, parentesi e virgolette).');
  }
}

const NAME_KEYS = ['nome', 'name', 'pokemon', 'carta', 'card', 'titolo', 'title'];
const NUMBER_KEYS = [
  'numero',
  'number',
  'codice',
  'code',
  'num',
  'cardNumber',
  'collectorNumber',
];
const SET_KEYS = ['set', 'espansione', 'setId', 'setCode', 'collezione'];

/**
 * Estrae una lista di carte (nome, numero, qty opzionale, set opzionale) da un file o testo JSON.
 * Supporta:
 * - array diretto `[{ "nome": "...", "numero": "..." }]`
 * - oggetto singolo `{ "nome": "...", "numero": "..." }`
 * - oggetti wrapper `{ "cards": [...] }` / `{ "carte": [...] }` / `{ "items": [...] }`
 * - testo condiviso con blocco ```json ... ```
 */
export function parseJsonCardList(rawJson: string): JsonImportRow[] {
  const parsed = extractJsonPayloadFromText(rawJson);

  let list: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    const candidate = record.cards ?? record.carte ?? record.items ?? record.lista ?? record.data;
    if (Array.isArray(candidate)) {
      list = candidate;
    } else if (
      pickFirstString(record, NAME_KEYS) ||
      pickFirstString(record, NUMBER_KEYS)
    ) {
      list = [record];
    }
  }

  if (!list) {
    throw new Error(
      'Formato JSON non riconosciuto. Usa un array di oggetti es. [{"nome": "Pikachu", "numero": "025/165"}].'
    );
  }

  const rows: JsonImportRow[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;

    const nome = pickFirstString(rec, NAME_KEYS);
    const numero = pickFirstString(rec, NUMBER_KEYS);
    const setHint = pickFirstString(rec, SET_KEYS) || undefined;

    if (!nome && !numero) continue;

    rows.push({
      nome,
      numero,
      qty: pickQty(rec),
      setHint,
    });
  }

  if (rows.length === 0) {
    throw new Error(
      'Nessuna carta valida trovata nel file JSON. Ogni riga deve avere almeno "nome" o "numero".'
    );
  }

  return rows;
}

export function parseSharedJsonPayloads(payloads: string[]): JsonImportRow[] {
  const combined: JsonImportRow[] = [];
  let lastError: Error | null = null;

  for (const payload of payloads) {
    if (!payload || !payload.trim()) continue;
    try {
      combined.push(...parseJsonCardList(payload));
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('File JSON condiviso non valido.');
    }
  }

  if (combined.length === 0) {
    throw lastError ?? new Error('Nessuna carta valida con tag nome/numero trovata nel file condiviso.');
  }

  return combined;
}

export interface SharedImportPartition {
  newCardsToAutoAdd: CatalogCard[];
  newUniqueCount: number;
  alreadyOwnedItems: ScannedReviewItem[];
  unmatchedItems: ScannedReviewItem[];
}

/**
 * Separa i risultati di un file JSON condiviso in:
 * - carte NUOVE (non ancora possedute nel raccoglitore) pronte per l'aggiunta automatica
 * - carte già presenti nel raccoglitore (evitando duplicati involontari)
 * - eventuali righe non abbinate da sottoporre a revisione manuale
 */
export function partitionSharedImportResults(
  reviewItems: ScannedReviewItem[],
  ownedCards: Record<string, CardEntry>
): SharedImportPartition {
  const newCardsToAutoAdd: CatalogCard[] = [];
  const seenNewIds = new Set<string>();
  const alreadyOwnedItems: ScannedReviewItem[] = [];
  const unmatchedItems: ScannedReviewItem[] = [];

  for (const item of reviewItems) {
    if (!item.matchedCard) {
      unmatchedItems.push(item);
      continue;
    }

    const existingQty = ownedCards[item.matchedCard.cardId]?.qty ?? 0;
    if (existingQty >= 1) {
      alreadyOwnedItems.push(item);
      continue;
    }

    seenNewIds.add(item.matchedCard.cardId);
    const copies = Math.max(1, item.quantity ?? 1);
    for (let i = 0; i < copies; i++) {
      newCardsToAutoAdd.push(item.matchedCard);
    }
  }

  return {
    newCardsToAutoAdd,
    newUniqueCount: seenNewIds.size,
    alreadyOwnedItems,
    unmatchedItems,
  };
}

export interface ResolveJsonImportOptions {
  cachedSets: Record<string, CachedSetData>;
  isOnline: boolean;
  pokemonTcgApiKey?: string;
  onProgress?: (completed: number, total: number) => void;
}

export async function resolveImportedJsonCards(
  rows: JsonImportRow[],
  options: ResolveJsonImportOptions
): Promise<{
  reviewItems: ScannedReviewItem[];
  discoveredCards: CatalogCard[];
  discoveredSetNames: Record<string, { name: string; totalCards: number }>;
}> {
  const reviewItems: ScannedReviewItem[] = new Array(rows.length);
  const discoveredCards: CatalogCard[] = [];
  const discoveredSetNames: Record<string, { name: string; totalCards: number }> = {};

  const batchSize = 3;
  let completed = 0;

  for (let start = 0; start < rows.length; start += batchSize) {
    const end = Math.min(start + batchSize, rows.length);
    await Promise.all(
      rows.slice(start, end).map(async (row, offset) => {
        const idx = start + offset;
        const combined = [row.setHint, row.nome, row.numero].filter(Boolean).join(' ');
        const parsedNumQuery = parseSearchQuery(row.numero || combined);
        const setFromHint = row.setHint ? resolveExpansionByCode(row.setHint)?.setId : undefined;

        const match = await matchScannedCard(
          {
            name: row.nome || parsedNumQuery.name || undefined,
            number: parsedNumQuery.number ?? (row.numero || undefined),
            setTotal: parsedNumQuery.total,
            setId: setFromHint ?? parsedNumQuery.setId,
            setHint: row.setHint,
          },
          {
            cachedSets: options.cachedSets,
            isOnline: options.isOnline,
            pokemonTcgApiKey: options.pokemonTcgApiKey,
          }
        );

        discoveredCards.push(...match.discoveredCards);
        Object.assign(discoveredSetNames, match.discoveredSetNames);

        reviewItems[idx] = {
          id: `json-${idx}-${Date.now()}`,
          slotLabel: `Riga #${idx + 1}`,
          thumbnailDataUrl: '',
          detectedTextHint: [row.nome, row.numero, row.setHint].filter(Boolean).join(' · '),
          matchedCard: match.matchedCard,
          confidence: match.confidence,
          selected: match.matchedCard !== null,
          quantity: row.qty,
        };

        completed += 1;
        options.onProgress?.(completed, rows.length);
      })
    );
  }

  return { reviewItems, discoveredCards, discoveredSetNames };
}

import { resolveExpansionByCode } from '../data/expansionCatalog';
import type { CachedSetData, CatalogCard } from '../types/vault';

const TCGDEX_BASE = 'https://api.tcgdex.net/v2';

interface TcgdexCardBrief {
  id: string;
  localId: string;
  name: string;
  image?: string;
}

interface TcgdexPricing {
  cardmarket?: {
    trend?: number;
    avg?: number;
    avg7?: number;
    avg30?: number;
    low?: number;
  };
}

interface TcgdexCardDetail extends TcgdexCardBrief {
  rarity?: string;
  set?: {
    id: string;
    name: string;
    cardCount?: {
      official?: number;
      total?: number;
    };
  };
  pricing?: TcgdexPricing;
  variants_detailed?: Array<{
    pricing?: TcgdexPricing;
  }>;
}

interface TcgdexSetBrief {
  id: string;
  name: string;
  symbol?: string;
  cardCount?: {
    official?: number;
    total?: number;
  };
}

interface TcgdexSetDetail extends TcgdexSetBrief {
  cards?: TcgdexCardBrief[];
}

export interface TcgdexSetSummary {
  id: string;
  name: string;
  series: string;
  printedTotal: number;
  total: number;
  releaseDate: string;
  symbolUrl?: string;
}

/**
 * Converte gli ID set di TCGdex (es. "sv03.5", "sv08", "swsh12.5")
 * negli ID canonici usati da pokemontcg.io e PikaLa ("sv3pt5", "sv8", "swsh12pt5").
 */
export function toCanonicalSetId(rawSetId: string): string {
  const lower = rawSetId.trim().toLowerCase();
  const svMatch = /^sv0?(\d+)(?:\.(\d+))?$/.exec(lower);
  if (svMatch) {
    return `sv${Number(svMatch[1])}${svMatch[2] ? `pt${svMatch[2]}` : ''}`;
  }
  const swshMatch = /^swsh0?(\d+)(?:\.(\d+))?$/.exec(lower);
  if (swshMatch) {
    return `swsh${Number(swshMatch[1])}${swshMatch[2] ? `pt${swshMatch[2]}` : ''}`;
  }
  return lower;
}

/**
 * Converte gli ID canonici PikaLa/pokemontcg.io ("sv3pt5", "sv8", "swsh12pt5")
 * nei corrispondenti ID usati da TCGdex ("sv03.5", "sv08", "swsh12.5").
 */
export function toTcgdexSetId(canonicalSetId: string): string {
  const lower = canonicalSetId.trim().toLowerCase();
  const svMatch = /^sv(\d+)(?:pt(\d+))?$/.exec(lower);
  if (svMatch) {
    const num = svMatch[1].padStart(2, '0');
    return `sv${num}${svMatch[2] ? `.${svMatch[2]}` : ''}`;
  }
  const swshMatch = /^swsh(\d+)(?:pt(\d+))?$/.exec(lower);
  if (swshMatch) {
    const num = swshMatch[1].padStart(2, '0');
    return `swsh${num}${swshMatch[2] ? `.${swshMatch[2]}` : ''}`;
  }
  return lower;
}

export function toCanonicalCardId(canonicalSetId: string, localId: string): string {
  const cleanLocal = localId.trim();
  const normalizedNum = /^\d+$/.test(cleanLocal) ? String(Number(cleanLocal)) : cleanLocal;
  return `${canonicalSetId}-${normalizedNum}`;
}

function formatNumberWithTotal(localId: string, total?: number): string {
  const raw = localId.trim();
  if (!total || raw.includes('/')) return raw;
  if (!/^\d+$/.test(raw)) return raw;
  return `${raw.padStart(3, '0')}/${String(total).padStart(3, '0')}`;
}

function buildTcgdexImageUrl(baseImage?: string): string {
  if (!baseImage) return '';
  if (/\.(png|jpg|jpeg|webp)$/i.test(baseImage)) return baseImage;
  return `${baseImage}/low.webp`;
}

export function extractTcgdexPriceEur(detail: TcgdexCardDetail): number | undefined {
  const sources: Array<TcgdexPricing | undefined> = [
    detail.pricing,
    ...(detail.variants_detailed?.map((v) => v.pricing) ?? []),
  ];

  for (const src of sources) {
    const cm = src?.cardmarket;
    if (!cm) continue;
    const candidate = cm.trend ?? cm.avg ?? cm.avg7 ?? cm.avg30 ?? cm.low;
    if (typeof candidate === 'number' && candidate > 0) {
      return Number(candidate.toFixed(2));
    }
  }
  return undefined;
}

function mapTcgdexDetailToCatalogCard(detail: TcgdexCardDetail): CatalogCard {
  const rawSetId = detail.set?.id ?? 'unknown';
  const canonicalSetId = toCanonicalSetId(rawSetId);
  const officialTotal = detail.set?.cardCount?.official ?? detail.set?.cardCount?.total;

  return {
    cardId: toCanonicalCardId(canonicalSetId, detail.localId),
    setId: canonicalSetId,
    number: formatNumberWithTotal(detail.localId, officialTotal),
    name: detail.name,
    rarity: detail.rarity ?? 'Common',
    imageSmall: buildTcgdexImageUrl(detail.image),
    marketPriceEur: extractTcgdexPriceEur(detail),
  };
}

async function fetchTcgdexJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`TCGdex HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function isPhysicalCardBrief(item: TcgdexCardBrief): boolean {
  if (!item.image) return false;
  // Esclude carte digitali di Pokémon TCG Pocket (/tcgp/)
  return !item.image.includes('/tcgp/');
}

export interface ParsedSearchQuery {
  name: string;
  number?: string; // numero stampato (es. "112", "TG05") oppure codice promo (es. "SWSH100")
  total?: number; // totale carte del set (es. 195)
  setId?: string; // es. "sv8" da "SSP 057/191"
  isPromoCode: boolean;
}

const PROMO_CODE_RE = /(?:^|\s)((?:swsh|svp|sv|smp|sm|xyp|xy|bwp|bw|hgss|dpp|dp|np)\s?-?\d{1,3})\s*$/i;
const GALLERY_SLASH_RE =
  /^(.*?)\s*\b((?:TG|GG|SV|RC|SH)\s*0*\d{1,3})\s*\/\s*(?:TG|GG|SV|RC|SH)?\s*0*(\d{1,3})\b\s*$/i;
const STANDARD_SLASH_RE = /^(.*?)\s*0*(\d{1,3}[a-z]?)\s*\/\s*0*(\d{1,3})\s*$/i;
const SET_CODE_NUMBER_RE = /^([A-Za-z]{2,4})\s+0*(\d{1,3})$/;

/**
 * Scompone una ricerca libera in nome + numero/totale/codice set/codice promo.
 * Esempi: "Krokorok 112/195", "025/165", "SSP 057/191", "TG05/TG30", "Venusaur V SWSH100", "Pikachu".
 */
export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const trimmed = raw.trim().replace(/\s+/g, ' ');

  const gallery = GALLERY_SLASH_RE.exec(trimmed);
  if (gallery) {
    const rawPrefix = gallery[1].trim();
    const setMeta = rawPrefix ? resolveExpansionByCode(rawPrefix) : undefined;
    const rawCode = gallery[2].replace(/\s+/g, '').toUpperCase();
    return {
      name: setMeta ? '' : rawPrefix,
      setId: setMeta?.setId,
      number: rawCode,
      total: Number(gallery[3]),
      isPromoCode: false,
    };
  }

  const slash = STANDARD_SLASH_RE.exec(trimmed);
  if (slash) {
    const rawPrefix = slash[1].trim();
    const setMeta = rawPrefix ? resolveExpansionByCode(rawPrefix) : undefined;
    const rawNum = slash[2];
    const normalizedNum = /^\d+$/.test(rawNum) ? String(Number(rawNum)) : rawNum.toUpperCase();
    return {
      name: setMeta ? '' : rawPrefix,
      setId: setMeta?.setId,
      number: normalizedNum,
      total: Number(slash[3]),
      isPromoCode: false,
    };
  }

  const setCodeNum = SET_CODE_NUMBER_RE.exec(trimmed);
  if (setCodeNum) {
    const setMeta = resolveExpansionByCode(setCodeNum[1]);
    if (setMeta) {
      return {
        name: '',
        setId: setMeta.setId,
        number: String(Number(setCodeNum[2])),
        total: setMeta.printedTotal,
        isPromoCode: false,
      };
    }
  }

  const promo = PROMO_CODE_RE.exec(trimmed);
  if (promo) {
    const code = promo[1].replace(/[\s-]/g, '').toUpperCase();
    return {
      name: trimmed.slice(0, promo.index).trim(),
      number: code,
      isPromoCode: true,
    };
  }

  if (/^\d{1,3}$/.test(trimmed)) {
    return { name: '', number: String(Number(trimmed)), isPromoCode: false };
  }

  return { name: trimmed, isPromoCode: false };
}

interface SetCountInfo {
  official: number;
  total: number;
  isTcgp: boolean;
}

let setTotalsCache: Map<string, SetCountInfo> | null = null;
const fullSetMemoryCache = new Map<string, CachedSetData>();

export function clearTcgdexRuntimeCaches(): void {
  setTotalsCache = null;
  fullSetMemoryCache.clear();
}

async function getSetTotalsMap(): Promise<Map<string, SetCountInfo>> {
  if (setTotalsCache) return setTotalsCache;
  const map = new Map<string, SetCountInfo>();
  const [itRes, enRes] = await Promise.allSettled([
    fetchTcgdexJson<TcgdexSetBrief[]>(`${TCGDEX_BASE}/it/sets`),
    fetchTcgdexJson<TcgdexSetBrief[]>(`${TCGDEX_BASE}/en/sets`),
  ]);

  for (const res of [enRes, itRes]) {
    if (res.status !== 'fulfilled' || !Array.isArray(res.value)) continue;
    for (const s of res.value) {
      map.set(s.id, {
        official: s.cardCount?.official ?? s.cardCount?.total ?? 0,
        total: s.cardCount?.total ?? s.cardCount?.official ?? 0,
        isTcgp: Boolean(s.symbol?.includes('/tcgp/')),
      });
    }
  }

  if (map.size > 0) {
    setTotalsCache = map;
  }
  return map;
}

function buildLocalIdVariants(rawNumber: string): string[] {
  const clean = rawNumber.trim();
  if (!clean) return [];
  if (/^\d+$/.test(clean)) {
    const unpadded = String(Number(clean));
    const variants = new Set<string>([unpadded]);
    if (unpadded.length < 3) {
      variants.add(unpadded.padStart(3, '0'));
    }
    if (unpadded.length === 1) {
      variants.add(unpadded.padStart(2, '0'));
    }
    return Array.from(variants);
  }

  const galleryMatch = /^([A-Z]{2})0*(\d{1,3})$/i.exec(clean);
  if (galleryMatch) {
    const prefix = galleryMatch[1].toUpperCase();
    const num = String(Number(galleryMatch[2]));
    return Array.from(new Set([`${prefix}${num.padStart(2, '0')}`, `${prefix}${num}`, clean.toUpperCase()]));
  }

  return [clean];
}

function setIdFromCardId(cardId: string, localId: string): string {
  return cardId.endsWith(`-${localId}`) ? cardId.slice(0, cardId.length - localId.length - 1) : cardId;
}

function matchesSetTotal(info: SetCountInfo | undefined, targetTotal: number): boolean {
  if (!info) return false;
  return info.official === targetTotal || info.total === targetTotal;
}

async function fetchDirectCardBySetAndNumber(
  tcgdexSetId: string,
  numberVariants: string[]
): Promise<TcgdexCardDetail | null> {
  for (const lang of ['it', 'en'] as const) {
    const attempts = await Promise.allSettled(
      numberVariants.map((variant) =>
        fetchTcgdexJson<TcgdexCardDetail>(
          `${TCGDEX_BASE}/${lang}/cards/${encodeURIComponent(`${tcgdexSetId}-${variant}`)}`,
          5000
        )
      )
    );
    for (const res of attempts) {
      if (res.status === 'fulfilled' && res.value && res.value.image && !res.value.image.includes('/tcgp/')) {
        return res.value;
      }
    }
  }
  return null;
}

export async function searchCardsTcgdex(
  query: string,
  hints?: { setId?: string; number?: string; setTotal?: number }
): Promise<{
  cards: CatalogCard[];
  setNames: Record<string, { name: string; totalCards: number }>;
}> {
  const parsed = parseSearchQuery(query);
  const number = hints?.number ?? parsed.number;
  const total = hints?.setTotal ?? parsed.total;
  const resolvedSetId = hints?.setId ?? parsed.setId;
  const name = parsed.name;

  if (!name && !number && !resolvedSetId) {
    return { cards: [], setNames: {} };
  }

  const numberVariants = number ? buildLocalIdVariants(number) : [];

  // Fast-path 1: Set + numero noti (es. "SSP 057/191" oppure da scanner)
  if (resolvedSetId && number && !parsed.isPromoCode) {
    try {
      const setData = await fetchFullSetCardsTcgdex(resolvedSetId);
      const cleanTarget = /^\d+$/.test(number) ? String(Number(number)) : number.toUpperCase();
      const matching = setData.cards.filter((c) => {
        const cardNumRaw = c.number.split('/')[0]?.trim() ?? '';
        const cardNumNorm = /^\d+$/.test(cardNumRaw) ? String(Number(cardNumRaw)) : cardNumRaw.toUpperCase();
        return cardNumNorm === cleanTarget;
      });
      if (matching.length > 0) {
        return {
          cards: matching,
          setNames: {
            [setData.setId]: { name: setData.name, totalCards: setData.totalCards },
          },
        };
      }
    } catch {
      // Continua con ricerca diretta / globale
    }
  }

  // Fast-path 2: Ricerca per codice xxx/yyy (numero + totale set noti):
  // individua i pochi set con quel cardCount e interroga direttamente {setId}-{variant}
  // gestendo sia localId con zero-padding (SV: "025") sia senza (SWSH/Base: "25").
  if (number && total && !parsed.isPromoCode && numberVariants.length > 0) {
    try {
      const totalsMap = await getSetTotalsMap();
      const candidateSetIds: string[] = [];
      for (const [tcgdexSetId, info] of totalsMap.entries()) {
        if (!info.isTcgp && matchesSetTotal(info, total)) {
          candidateSetIds.push(tcgdexSetId);
        }
      }

      if (candidateSetIds.length > 0 && candidateSetIds.length <= 8) {
        const directDetails = await Promise.all(
          candidateSetIds.map((sid) => fetchDirectCardBySetAndNumber(sid, numberVariants))
        );
        const setNames: Record<string, { name: string; totalCards: number }> = {};
        let cards: CatalogCard[] = [];

        for (const detail of directDetails) {
          if (!detail) continue;
          const mapped = mapTcgdexDetailToCatalogCard(detail);
          if (!mapped.imageSmall) continue;
          cards.push(mapped);
          if (detail.set?.name) {
            setNames[mapped.setId] = {
              name: detail.set.name,
              totalCards: detail.set.cardCount?.official ?? detail.set.cardCount?.total ?? total,
            };
          }
        }

        if (name && cards.length > 1) {
          const nameLower = name.toLowerCase();
          const byName = cards.filter((c) => c.name.toLowerCase().includes(nameLower));
          if (byName.length > 0) cards = byName;
        }

        if (cards.length > 0) {
          return { cards: cards.reverse(), setNames };
        }
      }
    } catch {
      // Prosegue con ricerca globale
    }
  }

  // Ricerca globale: interroga TUTTE le varianti di localId in parallelo (es. "25" e "025")
  // e unisce i risultati prima di filtrare per totale del set.
  const queryVariants: Array<string | undefined> =
    numberVariants.length > 0 ? numberVariants : [undefined];

  let activeLang: 'it' | 'en' = 'it';
  let summaries: TcgdexCardBrief[] = [];

  for (const lang of ['it', 'en'] as const) {
    const responses = await Promise.allSettled(
      queryVariants.map((variant) => {
        const params: string[] = [];
        if (name) params.push(`name=${encodeURIComponent(name)}`);
        if (variant) params.push(`localId=${encodeURIComponent(variant)}`);
        return fetchTcgdexJson<TcgdexCardBrief[]>(
          `${TCGDEX_BASE}/${lang}/cards?${params.join('&')}`
        );
      })
    );

    const mergedMap = new Map<string, TcgdexCardBrief>();
    for (const res of responses) {
      if (res.status !== 'fulfilled' || !Array.isArray(res.value)) continue;
      for (const item of res.value) {
        if (isPhysicalCardBrief(item) && !mergedMap.has(item.id)) {
          mergedMap.set(item.id, item);
        }
      }
    }

    let mergedList = Array.from(mergedMap.values());
    if (mergedList.length > 0 && total) {
      try {
        const totalsMap = await getSetTotalsMap();
        const byTotal = mergedList.filter((item) =>
          matchesSetTotal(totalsMap.get(setIdFromCardId(item.id, item.localId)), total)
        );
        if (byTotal.length > 0) {
          mergedList = byTotal;
        } else if (lang === 'it') {
          // Non ci sono carte in IT con questo totale: prova anche EN prima di arrendersi
          continue;
        }
      } catch {
        // Nessun filtro per totale disponibile
      }
    }

    if (mergedList.length > 0) {
      summaries = mergedList;
      activeLang = lang;
      break;
    }
  }

  if (summaries.length === 0) {
    return { cards: [], setNames: {} };
  }

  // Preferisce le espansioni più recenti (ordine cronologico in coda)
  const selectedSummaries = summaries.slice(-14).reverse();

  const detailResults = await Promise.allSettled(
    selectedSummaries.map((item) =>
      fetchTcgdexJson<TcgdexCardDetail>(
        `${TCGDEX_BASE}/${activeLang}/cards/${encodeURIComponent(item.id)}`
      )
    )
  );

  const setNames: Record<string, { name: string; totalCards: number }> = {};
  const cards: CatalogCard[] = [];

  for (const res of detailResults) {
    if (res.status !== 'fulfilled' || !res.value) continue;
    const detail = res.value;
    const officialTotal = detail.set?.cardCount?.official ?? detail.set?.cardCount?.total ?? 150;
    const fullTotal = detail.set?.cardCount?.total ?? officialTotal;
    if (total && officialTotal !== total && fullTotal !== total) continue;

    const mapped = mapTcgdexDetailToCatalogCard(detail);
    if (!mapped.imageSmall) continue;
    cards.push(mapped);
    if (detail.set?.name) {
      setNames[mapped.setId] = {
        name: detail.set.name,
        totalCards: officialTotal,
      };
    }
  }

  return { cards, setNames };
}

export async function fetchAvailableSetsTcgdex(): Promise<TcgdexSetSummary[]> {
  const sets = await fetchTcgdexJson<TcgdexSetBrief[]>(`${TCGDEX_BASE}/it/sets`);
  return (Array.isArray(sets) ? sets : [])
    .filter((s) => !s.symbol?.includes('/tcgp/') && (s.cardCount?.official ?? 0) > 0)
    .reverse()
    .slice(0, 60)
    .map((s) => {
      const canonicalId = toCanonicalSetId(s.id);
      return {
        id: canonicalId,
        name: s.name,
        series: 'Pokémon TCG',
        printedTotal: s.cardCount?.official ?? s.cardCount?.total ?? 150,
        total: s.cardCount?.total ?? s.cardCount?.official ?? 150,
        releaseDate: '',
        symbolUrl: s.symbol ? `${s.symbol}.png` : undefined,
      };
    });
}

export async function fetchFullSetCardsTcgdex(
  canonicalSetId: string,
  fallbackSetName?: string
): Promise<CachedSetData> {
  const normalizedKey = toCanonicalSetId(canonicalSetId);
  const cached = fullSetMemoryCache.get(normalizedKey);
  if (cached) return cached;

  const tcgdexId = toTcgdexSetId(canonicalSetId);
  const candidates = Array.from(new Set([tcgdexId, canonicalSetId]));

  let detail: TcgdexSetDetail | null = null;
  for (const lang of ['it', 'en'] as const) {
    for (const idCandidate of candidates) {
      try {
        const res = await fetchTcgdexJson<TcgdexSetDetail>(
          `${TCGDEX_BASE}/${lang}/sets/${encodeURIComponent(idCandidate)}`
        );
        if (res && Array.isArray(res.cards) && res.cards.length > 0) {
          detail = res;
          break;
        }
      } catch {
        // Prova candidato successivo
      }
    }
    if (detail) break;
  }

  if (!detail || !detail.cards) {
    throw new Error(`Espansione ${canonicalSetId} non trovata su TCGdex.`);
  }

  const officialTotal =
    detail.cardCount?.official ?? detail.cardCount?.total ?? detail.cards.length;
  const normalizedSetId = toCanonicalSetId(detail.id || canonicalSetId);

  const cards: CatalogCard[] = detail.cards.map((c) => ({
    cardId: toCanonicalCardId(normalizedSetId, c.localId),
    setId: normalizedSetId,
    number: formatNumberWithTotal(c.localId, officialTotal),
    name: c.name,
    rarity: 'Standard',
    imageSmall: buildTcgdexImageUrl(c.image),
  }));

  const result: CachedSetData = {
    setId: normalizedSetId,
    name: detail.name || fallbackSetName || normalizedSetId.toUpperCase(),
    totalCards: officialTotal,
    fetchedAt: new Date().toISOString(),
    isSeedSubset: false,
    cards,
  };
  fullSetMemoryCache.set(normalizedSetId, result);
  return result;
}

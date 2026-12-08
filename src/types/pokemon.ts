import type { CatalogCard } from './vault';

// 1. Modello leggero salvato in IndexedDB (Catalogo di consultazione)
export interface CachedCard {
  id: string; // ID univoco normalizzato (es. "sv3pt5-25")
  setId: string; // ID espansione normalizzato (es. "sv3pt5")
  setName: string; // Nome espansione (es. "151")
  number: string; // Numero normalizzato (es. "025/165")
  rawNumber: string; // Numero puro senza zeri iniziali per ricerca esatta (es. "25" o "SWSH100")
  name: string; // Nome carta (IT o EN)
  rarity: string; // Rarità (es. "Comune", "Rara Illustrazione", "Double Rare")
  imageSmall: string; // URL miniatura (/low.webp o images.small)
  imageLarge?: string; // URL alta risoluzione (/high.webp o images.large)
  marketPriceEur?: number; // Prezzo medio stimato EUR (opzionale)
  source: 'tcgdex' | 'pokemontcg' | 'local';
  cachedAt: number; // Timestamp caching
}

// 2. Modello salvato in localStorage (Raccoglitore personale)
export interface OwnedCard {
  cardId: string;
  qty: number; // >= 2 attiva automaticamente il flag "Doppia"
  isWishlist: boolean;
  updatedAt: string;
  // Snapshot minimo per garantire leggibilità offline durante lo scambio tra fratelli
  name: string;
  setId: string;
  setName: string;
  number: string;
  rarity: string;
  imageSmall: string;
  marketPriceEur?: number;
}

export function extractRawNumber(numberStr: string): string {
  const beforeSlash = numberStr.split('/')[0]?.trim() ?? '';
  if (/^\d+$/.test(beforeSlash)) {
    return beforeSlash.replace(/^0+/, '') || '0';
  }
  return beforeSlash.toUpperCase();
}

export function cachedCardToCatalogCard(card: CachedCard): CatalogCard {
  return {
    cardId: card.id,
    setId: card.setId,
    number: card.number,
    name: card.name,
    rarity: card.rarity,
    imageSmall: card.imageSmall,
    marketPriceEur: card.marketPriceEur,
  };
}

export function catalogCardToCachedCard(
  card: CatalogCard,
  setName: string,
  source: CachedCard['source'] = 'local'
): CachedCard {
  return {
    id: card.cardId,
    setId: card.setId,
    setName: setName || card.setId.toUpperCase(),
    number: card.number,
    rawNumber: extractRawNumber(card.number),
    name: card.name,
    rarity: card.rarity,
    imageSmall: card.imageSmall,
    marketPriceEur: card.marketPriceEur,
    source,
    cachedAt: Date.now(),
  };
}

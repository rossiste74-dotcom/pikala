import { getRarityMetadata } from '../data/rarityFallbackPrices';
import type { CatalogCard } from '../types/vault';

export interface PokemonTcgApiRawCard {
  id: string;
  name: string;
  number: string;
  rarity?: string;
  set: {
    id: string;
    name: string;
    printedTotal?: number;
    total?: number;
  };
  images?: {
    small?: string;
    large?: string;
  };
  cardmarket?: {
    prices?: {
      trendPrice?: number;
      avg7?: number;
      avg30?: number;
      lowPrice?: number;
    };
  };
  tcgplayer?: {
    prices?: Record<string, { market?: number; mid?: number }>;
  };
}

const USD_TO_EUR_FACTOR = 0.92;

export function extractPriceFromApiCard(apiCard: PokemonTcgApiRawCard): number | undefined {
  const cm = apiCard.cardmarket?.prices;
  if (cm) {
    const cmCandidate = cm.trendPrice ?? cm.avg7 ?? cm.avg30 ?? cm.lowPrice;
    if (typeof cmCandidate === 'number' && cmCandidate > 0) {
      return Number(cmCandidate.toFixed(2));
    }
  }

  const tcgPrices = apiCard.tcgplayer?.prices;
  if (tcgPrices) {
    const priorityKeys = ['holofoil', 'reverseHolofoil', 'normal', '1stEditionHolofoil'];
    for (const key of priorityKeys) {
      const entry = tcgPrices[key];
      const usd = entry?.market ?? entry?.mid;
      if (typeof usd === 'number' && usd > 0) {
        return Number((usd * USD_TO_EUR_FACTOR).toFixed(2));
      }
    }
    for (const entry of Object.values(tcgPrices)) {
      const usd = entry?.market ?? entry?.mid;
      if (typeof usd === 'number' && usd > 0) {
        return Number((usd * USD_TO_EUR_FACTOR).toFixed(2));
      }
    }
  }

  return undefined;
}

export function getEffectiveCardPriceEur(card: Pick<CatalogCard, 'marketPriceEur' | 'rarity'>): {
  priceEur: number;
  isEstimate: boolean;
} {
  if (typeof card.marketPriceEur === 'number' && card.marketPriceEur > 0) {
    return {
      priceEur: Number(card.marketPriceEur.toFixed(2)),
      isEstimate: false,
    };
  }
  const meta = getRarityMetadata(card.rarity);
  return {
    priceEur: meta.fallbackEur,
    isEstimate: true,
  };
}

export function formatEur(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')} €`;
}

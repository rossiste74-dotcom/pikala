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

export interface CardPriceBreakdown {
  marketEur: number;
  retailEbayEur: number;
  retailMinEur: number;
  retailMaxEur: number;
  isEstimate: boolean;
}

function roundEur(value: number): number {
  return Number(value.toFixed(2));
}

/**
 * Calcola il prezzo medio di mercato (Cardmarket/rarità) e la stima del prezzo di vendita
 * in negozio fisico / eBay (che include commissioni marketplace ~13% e ricarico retail).
 */
export function getCardPriceBreakdown(
  card: Pick<CatalogCard, 'marketPriceEur' | 'rarity'>
): CardPriceBreakdown {
  const { priceEur: marketEur, isEstimate } = getEffectiveCardPriceEur(card);

  let retailMinEur: number;
  let retailMaxEur: number;

  if (marketEur < 1) {
    retailMinEur = roundEur(Math.max(0.5, marketEur * 1.35));
    retailMaxEur = roundEur(Math.max(1.0, marketEur * 1.75));
  } else if (marketEur <= 15) {
    retailMinEur = roundEur(marketEur * 1.22);
    retailMaxEur = roundEur(marketEur * 1.38);
  } else {
    retailMinEur = roundEur(marketEur * 1.15);
    retailMaxEur = roundEur(marketEur * 1.28);
  }

  const retailEbayEur = roundEur((retailMinEur + retailMaxEur) / 2);

  return {
    marketEur,
    retailEbayEur,
    retailMinEur,
    retailMaxEur,
    isEstimate,
  };
}

export function buildEbaySoldSearchUrl(card: Pick<CatalogCard, 'name' | 'number'>): string {
  const query = `Pokemon ${card.name} ${card.number}`.trim();
  return `https://www.ebay.it/sch/i.html?_nkw=${encodeURIComponent(query)}&LH_Sold=1&LH_Complete=1`;
}

export function formatEur(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')} €`;
}

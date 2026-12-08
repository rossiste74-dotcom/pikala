import { describe, expect, it } from 'vitest';
import { buildEbaySoldSearchUrl, getCardPriceBreakdown } from '../services/pricingEngine';
import { calculateTradeFairness } from '../services/tradeFairness';
import type { CatalogCard } from '../types/vault';

function makeCard(id: string, price?: number, rarity = 'Rare'): CatalogCard {
  return {
    cardId: id,
    setId: 'sv3pt5',
    number: '001/165',
    name: `Card ${id}`,
    rarity,
    imageSmall: 'https://images.pokemontcg.io/sv3pt5/1.png',
    marketPriceEur: price,
  };
}

describe('tradeFairness.ts — Semaforo Salva-Scambi [REQ-09]', () => {
  it('mostra Verde quando lo scarto è <= 15%', () => {
    const res = calculateTradeFairness(
      [{ card: makeCard('a', 10), qty: 1 }],
      [{ card: makeCard('b', 8.5), qty: 1 }]
    );
    expect(res.diffPercent).toBe(15);
    expect(res.light).toBe('green');
  });

  it('mostra Giallo quando lo scarto è tra 16% e 35%', () => {
    const res = calculateTradeFairness(
      [{ card: makeCard('a', 10), qty: 1 }],
      [{ card: makeCard('b', 7.5), qty: 1 }]
    );
    expect(res.diffPercent).toBe(25);
    expect(res.light).toBe('yellow');
  });

  it('mostra Rosso quando lo scarto supera il 35%', () => {
    const res = calculateTradeFairness(
      [{ card: makeCard('a', 20), qty: 1 }],
      [{ card: makeCard('b', 5), qty: 1 }]
    );
    expect(res.diffPercent).toBe(75);
    expect(res.light).toBe('red');
    expect(res.advice).toContain('Stai dando carte');
  });

  it('usa la tabella fallback per rarità se manca il prezzo di mercato', () => {
    const res = calculateTradeFairness(
      [{ card: makeCard('sir', undefined, 'Special Illustration Rare'), qty: 1 }],
      [{ card: makeCard('common', undefined, 'Common'), qty: 1 }]
    );
    expect(res.hasEstimatedPrices).toBe(true);
    expect(res.giveTotalEur).toBeGreaterThan(res.receiveTotalEur);
    expect(res.light).toBe('red');
  });

  it('calcola sia il prezzo medio sia la fascia vendita Negozio/eBay e il link eBay venduti', () => {
    const mid = getCardPriceBreakdown({ marketPriceEur: 10, rarity: 'Double Rare' });
    expect(mid.marketEur).toBe(10);
    expect(mid.retailMinEur).toBe(12.2);
    expect(mid.retailMaxEur).toBe(13.8);
    expect(mid.retailEbayEur).toBe(13);

    const low = getCardPriceBreakdown({ marketPriceEur: 0.2, rarity: 'Common' });
    expect(low.retailMinEur).toBeGreaterThanOrEqual(0.5);
    expect(low.retailMaxEur).toBeGreaterThanOrEqual(1);

    const ebayUrl = buildEbaySoldSearchUrl({ name: 'Pikachu ex', number: '057/191' });
    expect(ebayUrl).toContain('ebay.it/sch/i.html');
    expect(ebayUrl).toContain('LH_Sold=1');
    expect(ebayUrl).toContain('Pikachu');
  });
});

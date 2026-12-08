import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearCatalogDb,
  getSetCardsOffline,
  saveCardsToCatalog,
  searchCatalogOffline,
} from '../services/catalogDb';
import { searchPokemonCardsHybrid } from '../services/pokemonSearch';
import type { CachedCard } from '../types/pokemon';

const SAMPLE_CARDS: CachedCard[] = [
  {
    id: 'sv3pt5-25',
    setId: 'sv3pt5',
    setName: '151',
    number: '025/165',
    rawNumber: '25',
    name: 'Pikachu',
    rarity: 'Comune',
    imageSmall: 'https://assets.tcgdex.net/it/sv/sv03.5/025/low.webp',
    imageLarge: 'https://assets.tcgdex.net/it/sv/sv03.5/025/high.webp',
    marketPriceEur: 0.25,
    source: 'tcgdex',
    cachedAt: 1700000000000,
  },
  {
    id: 'swshp-SWSH100',
    setId: 'swshp',
    setName: 'SPSC Promo',
    number: 'SWSH100',
    rawNumber: 'SWSH100',
    name: 'Venusaur V',
    rarity: 'Promo',
    imageSmall: 'https://assets.tcgdex.net/it/swsh/swshp/SWSH100/low.webp',
    marketPriceEur: 2.5,
    source: 'tcgdex',
    cachedAt: 1700000000000,
  },
];

describe('catalogDb & pokemonSearch — IndexedDB (idb) + Multi-API SWR', () => {
  beforeEach(async () => {
    await clearCatalogDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('salva e ricerca carte offline per numero (025/165), promo (SWSH100), nome e set', async () => {
    await saveCardsToCatalog(SAMPLE_CARDS);

    const byNum = await searchCatalogOffline('025/165');
    expect(byNum).toHaveLength(1);
    expect(byNum[0].id).toBe('sv3pt5-25');

    const byPromo = await searchCatalogOffline('SWSH100');
    expect(byPromo).toHaveLength(1);
    expect(byPromo[0].name).toBe('Venusaur V');

    const bySet = await getSetCardsOffline('sv3pt5');
    expect(bySet).toHaveLength(1);
    expect(bySet[0].name).toBe('Pikachu');
  });

  it('esegue Stale-While-Revalidate (offline subito) e usa TCGdex come primario con auto-caching', async () => {
    await saveCardsToCatalog([SAMPLE_CARDS[0]]);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.tcgdex.net/v2/it/cards?name=Pikachu')) {
        return new Response(
          JSON.stringify([
            {
              id: 'sv03.5-025',
              localId: '025',
              name: 'Pikachu',
              image: 'https://assets.tcgdex.net/it/sv/sv03.5/025',
            },
          ]),
          { status: 200 }
        );
      }
      if (url.includes('api.tcgdex.net/v2/it/cards/sv03.5-025')) {
        return new Response(
          JSON.stringify({
            id: 'sv03.5-025',
            localId: '025',
            name: 'Pikachu',
            rarity: 'Comune',
            image: 'https://assets.tcgdex.net/it/sv/sv03.5/025',
            set: { id: 'sv03.5', name: '151', cardCount: { official: 165, total: 207 } },
            pricing: { cardmarket: { trend: 0.3 } },
          }),
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const onOfflineResults = vi.fn();
    const res = await searchPokemonCardsHybrid('Pikachu', {
      isOnline: true,
      onOfflineResults,
    });

    // Callback SWR invocata immediatamente con il dato IndexedDB
    expect(onOfflineResults).toHaveBeenCalledTimes(1);
    expect(res.source).toBe('tcgdex');
    expect(res.cards).toHaveLength(1);
    expect(res.cards[0].imageLarge).toBe('https://assets.tcgdex.net/it/sv/sv03.5/025/high.webp');
    expect(res.cards[0].marketPriceEur).toBe(0.3);
  });

  it('attiva il fallback su Pokémon TCG API quando TCGdex non restituisce risultati', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.tcgdex.net')) {
        return new Response('[]', { status: 200 });
      }
      if (url.includes('api.pokemontcg.io')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'swsh12-112',
                name: 'Krokorok',
                number: '112',
                rarity: 'Uncommon',
                set: { id: 'swsh12', name: 'Silver Tempest', printedTotal: 195 },
                images: { small: 'https://images.pokemontcg.io/swsh12/112.png' },
                cardmarket: { prices: { trendPrice: 0.08 } },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const res = await searchPokemonCardsHybrid('Krokorok', { isOnline: true });
    expect(res.source).toBe('pokemontcg');
    expect(res.cards).toHaveLength(1);
    expect(res.cards[0].id).toBe('swsh12-112');

    // Auto-caching verificato offline
    const cachedAfter = await searchCatalogOffline('Krokorok');
    expect(cachedAfter).toHaveLength(1);
    expect(cachedAfter[0].id).toBe('swsh12-112');
  });
});

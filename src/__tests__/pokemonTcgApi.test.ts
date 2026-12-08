import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildLuceneNameQuery, searchCardsOnline } from '../services/pokemonTcgApi';
import {
  clearTcgdexRuntimeCaches,
  parseSearchQuery,
  searchCardsTcgdex,
  toCanonicalCardId,
  toCanonicalSetId,
  toTcgdexSetId,
} from '../services/tcgdexApi';

describe('pokemonTcgApi & tcgdexApi — Query senza wildcard e fallback HTTP 500', () => {
  afterEach(() => {
    clearTcgdexRuntimeCaches();
    vi.restoreAllMocks();
  });

  it('non emette mai wildcard * nelle query Lucene per nome', () => {
    const q1 = buildLuceneNameQuery('Pikachu');
    const q2 = buildLuceneNameQuery('Pikachu ex');
    const q3 = buildLuceneNameQuery('Ho-Oh*:"test"');

    expect(q1).toBe('name:"Pikachu"');
    expect(q2).toBe('name:"Pikachu" name:"ex"');
    expect(q3).toBe('name:"Ho" name:"Oh" name:"test"');
    expect(q1 + q2 + q3).not.toContain('*');
  });

  it('normalizza gli ID tra TCGdex e pokemontcg.io in entrambe le direzioni', () => {
    expect(toCanonicalSetId('sv03.5')).toBe('sv3pt5');
    expect(toCanonicalSetId('sv08')).toBe('sv8');
    expect(toCanonicalSetId('swsh12.5')).toBe('swsh12pt5');

    expect(toTcgdexSetId('sv3pt5')).toBe('sv03.5');
    expect(toTcgdexSetId('sv8')).toBe('sv08');
    expect(toTcgdexSetId('swsh12pt5')).toBe('swsh12.5');

    expect(toCanonicalCardId('sv3pt5', '025')).toBe('sv3pt5-25');
  });

  it('scompone ricerche con nome, numero/totale e codici promo', () => {
    expect(parseSearchQuery('Krokorok 112/195')).toMatchObject({
      name: 'Krokorok',
      number: '112',
      total: 195,
    });
    expect(parseSearchQuery('112/195')).toMatchObject({ name: '', number: '112', total: 195 });
    expect(parseSearchQuery('SWSH100')).toMatchObject({
      name: '',
      number: 'SWSH100',
      isPromoCode: true,
    });
    expect(parseSearchQuery('Venusaur V swsh 100')).toMatchObject({
      name: 'Venusaur V',
      number: 'SWSH100',
    });
    const hoOh = parseSearchQuery('Ho-Oh');
    expect(hoOh.name).toBe('Ho-Oh');
    expect(hoOh.number).toBeUndefined();

    expect(parseSearchQuery('SSP 057/191')).toMatchObject({
      name: '',
      setId: 'sv8',
      number: '57',
      total: 191,
    });
    expect(parseSearchQuery('TG05/TG30')).toMatchObject({
      name: '',
      number: 'TG05',
      total: 30,
    });
    expect(parseSearchQuery('MEW 25')).toMatchObject({
      name: '',
      setId: 'sv3pt5',
      number: '25',
      total: 165,
    });
  });

  it('trova carte Scarlatto e Violetto con codice xxx/yyy anche se localId su TCGdex ha zero-padding (025/165)', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v2/it/sets') || url.endsWith('/v2/en/sets')) {
        return new Response(
          JSON.stringify([
            { id: 'base1', name: 'Set Base', cardCount: { official: 102, total: 102 } },
            { id: 'sv03.5', name: '151', cardCount: { official: 165, total: 207 } },
          ]),
          { status: 200 }
        );
      }
      if (url.endsWith('/v2/it/cards/sv03.5-025')) {
        return new Response(
          JSON.stringify({
            id: 'sv03.5-025',
            localId: '025',
            name: 'Pikachu',
            rarity: 'Comune',
            image: 'https://assets.tcgdex.net/it/sv/sv03.5/025',
            set: { id: 'sv03.5', name: '151', cardCount: { official: 165, total: 207 } },
          }),
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const res = await searchCardsTcgdex('025/165');
    expect(res.cards).toHaveLength(1);
    expect(res.cards[0]).toMatchObject({
      cardId: 'sv3pt5-25',
      setId: 'sv3pt5',
      number: '025/165',
      name: 'Pikachu',
    });
  });

  it('non tratta nomi con trattino (Ho-Oh) come id: e fa fallback su TCGdex se pokemontcg.io risponde 500', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.pokemontcg.io')) {
        // Verifica che "Ho-Oh" non venga inviato come id:Ho-Oh
        expect(url).not.toContain('id%3AHo-Oh');
        return new Response('Internal Server Error', { status: 500 });
      }
      if (url.includes('api.tcgdex.net/v2/it/cards?name=')) {
        return new Response(
          JSON.stringify([
            {
              id: 'sv03.5-025',
              localId: '025',
              name: 'Ho-Oh',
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
            name: 'Ho-Oh',
            rarity: 'Rara',
            image: 'https://assets.tcgdex.net/it/sv/sv03.5/025',
            set: {
              id: 'sv03.5',
              name: '151',
              cardCount: { official: 165, total: 207 },
            },
            pricing: {
              cardmarket: { trend: 1.45, unit: 'EUR' },
            },
          }),
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const result = await searchCardsOnline('Ho-Oh');
    expect(result.cards).toHaveLength(1);
    expect(result.cards[0]).toMatchObject({
      cardId: 'sv3pt5-25',
      setId: 'sv3pt5',
      number: '025/165',
      name: 'Ho-Oh',
      imageSmall: 'https://assets.tcgdex.net/it/sv/sv03.5/025/low.webp',
      marketPriceEur: 1.45,
    });
    expect(result.setNames['sv3pt5']?.name).toBe('151');
  });
});

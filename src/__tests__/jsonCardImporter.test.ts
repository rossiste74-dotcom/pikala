import { describe, expect, it } from 'vitest';
import { STARTER_SETS_SEED } from '../data/starterSetsSeed';
import {
  parseJsonCardList,
  partitionSharedImportResults,
  resolveImportedJsonCards,
  SAMPLE_IMPORT_JSON,
} from '../services/jsonCardImporter';

describe('jsonCardImporter — Import lista carte da JSON (nome, numero)', () => {
  it('accetta array diretto con chiavi italiane/inglesi e wrapper { cards: [...] }', () => {
    const direct = parseJsonCardList(
      JSON.stringify([
        { nome: 'Pikachu', numero: '025/165', qty: 2 },
        { name: 'Krokorok', number: '112/195', count: '3', set: 'SIT' },
      ])
    );
    expect(direct).toEqual([
      { nome: 'Pikachu', numero: '025/165', qty: 2, setHint: undefined },
      { nome: 'Krokorok', numero: '112/195', qty: 3, setHint: 'SIT' },
    ]);

    const wrapped = parseJsonCardList(
      JSON.stringify({ carte: [{ carta: 'Bulbasaur', codice: '001/165' }] })
    );
    expect(wrapped).toEqual([{ nome: 'Bulbasaur', numero: '001/165', qty: 1, setHint: undefined }]);

    expect(parseJsonCardList(SAMPLE_IMPORT_JSON).length).toBeGreaterThanOrEqual(4);
  });

  it('segnala errore chiaro su JSON non valido o lista vuota', () => {
    expect(() => parseJsonCardList('{ non valido')).toThrow(/JSON non valido/i);
    expect(() => parseJsonCardList('[]')).toThrow(/Nessuna carta valida/i);
  });

  it('abbina automaticamente le carte dal JSON usando cache locale e conserva la quantità', async () => {
    const rows = parseJsonCardList(
      JSON.stringify([
        { nome: 'Pikachu', numero: '025/165', qty: 2 },
        { nome: 'Pikachu ex', numero: '057/191' },
      ])
    );

    const { reviewItems } = await resolveImportedJsonCards(rows, {
      cachedSets: STARTER_SETS_SEED,
      isOnline: false,
    });

    expect(reviewItems).toHaveLength(2);
    expect(reviewItems[0].matchedCard?.cardId).toBe('sv3pt5-25');
    expect(reviewItems[0].quantity).toBe(2);
    expect(reviewItems[0].selected).toBe(true);

    expect(reviewItems[1].matchedCard?.cardId).toBe('sv8-57');
    expect(reviewItems[1].quantity).toBe(1);
    expect(reviewItems[1].selected).toBe(true);
  });

  it('estrae JSON anche da testo condiviso con blocchi markdown e separa le sole carte nuove', async () => {
    const sharedText = `Ecco la lista generata:
\`\`\`json
[
  { "nome": "Pikachu", "numero": "025/165" },
  { "nome": "Bulbasaur", "numero": "001/165", "qty": 2 }
]
\`\`\``;

    const rows = parseJsonCardList(sharedText);
    expect(rows).toHaveLength(2);

    const { reviewItems } = await resolveImportedJsonCards(rows, {
      cachedSets: STARTER_SETS_SEED,
      isOnline: false,
    });

    // Simuliamo che Pikachu sia già posseduta mentre Bulbasaur è nuova
    const partition = partitionSharedImportResults(reviewItems, {
      'sv3pt5-25': {
        cardId: 'sv3pt5-25',
        setId: 'sv3pt5',
        number: '025/165',
        name: 'Pikachu',
        rarity: 'Common',
        imageSmall: '',
        qty: 1,
        isWishlist: false,
        updatedAt: new Date().toISOString(),
      },
    });

    expect(partition.newUniqueCount).toBe(1);
    expect(partition.newCardsToAutoAdd).toHaveLength(2);
    expect(partition.newCardsToAutoAdd[0].cardId).toBe('sv3pt5-1');
    expect(partition.alreadyOwnedItems).toHaveLength(1);
    expect(partition.alreadyOwnedItems[0].matchedCard?.cardId).toBe('sv3pt5-25');
    expect(partition.unmatchedItems).toHaveLength(0);
  });
});

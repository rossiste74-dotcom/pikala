import { describe, expect, it } from 'vitest';
import { STARTER_SETS_SEED } from '../data/starterSetsSeed';
import { computeMatchmaker, computeTeamVaultStats } from '../services/siblingSync';
import type { CardEntry, CollectionSnapshot } from '../types/vault';

function makeEntry(
  cardId: string,
  name: string,
  qty: number,
  price: number,
  isWishlist = false
): CardEntry {
  return {
    cardId,
    setId: 'sv3pt5',
    number: '025/165',
    name,
    rarity: 'Rare',
    imageSmall: 'https://images.pokemontcg.io/sv3pt5/25.png',
    marketPriceEur: price,
    qty,
    isWishlist,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('siblingSync.ts — Matchmaker & Team Vault [REQ-13]', () => {
  const myCol: CollectionSnapshot = {
    schemaVersion: 1,
    profile: { id: 'p1', name: 'Leo', avatarId: 'pikachu' },
    cards: {
      'sv3pt5-25': makeEntry('sv3pt5-25', 'Pikachu', 3, 1.5), // Doppia mia che manca a Marco
      'sv3pt5-199': makeEntry('sv3pt5-199', 'Charizard SIR', 2, 145), // 2 mie + 1 sua = 3 -> doppia famiglia
      'sv3pt5-151': makeEntry('sv3pt5-151', 'Mew ex', 0, 5, true), // In mia wishlist!
    },
  };

  const broCol: CollectionSnapshot = {
    schemaVersion: 1,
    profile: { id: 'p2', name: 'Marco', avatarId: 'charizard' },
    cards: {
      'sv3pt5-151': makeEntry('sv3pt5-151', 'Mew ex', 2, 5), // Doppia di Marco nella mia wishlist!
      'sv3pt5-199': makeEntry('sv3pt5-199', 'Charizard SIR', 1, 145),
      'sv3pt5-25': makeEntry('sv3pt5-25', 'Pikachu', 0, 1.5, true), // In wishlist di Marco!
    },
  };

  it('individua scambi incrociati e dà priorità alla wishlist', () => {
    const mm = computeMatchmaker(myCol, broCol);
    expect(mm.myDupesForBrother).toHaveLength(1);
    expect(mm.myDupesForBrother[0].card.cardId).toBe('sv3pt5-25');
    expect(mm.myDupesForBrother[0].inReceiverWishlist).toBe(true);

    expect(mm.brotherDupesForMe).toHaveLength(1);
    expect(mm.brotherDupesForMe[0].card.cardId).toBe('sv3pt5-151');
    expect(mm.brotherDupesForMe[0].inReceiverWishlist).toBe(true);
  });

  it('calcola Team Vault combinato, Top 10 e Doppie di Famiglia (>= 3)', () => {
    const stats = computeTeamVaultStats(myCol, broCol, STARTER_SETS_SEED);
    expect(stats.uniqueCombinedCardsCount).toBe(3);
    expect(stats.totalPhysicalCopiesCount).toBe(8);
    expect(stats.top10FamilyCards[0].card.cardId).toBe('sv3pt5-199');
    expect(stats.familyDuplicates).toHaveLength(2); // Charizard (3) e Pikachu (3)
    const charizardDup = stats.familyDuplicates.find((d) => d.card.cardId === 'sv3pt5-199');
    expect(charizardDup?.externalTradableQty).toBe(1);
  });
});

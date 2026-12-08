import { describe, expect, it } from 'vitest';
import { computeCollectionStats } from '../services/collectionStats';
import { createProfileVault } from '../services/storage';

describe('collectionStats — Dashboard valori, completamento % e rarità', () => {
  it('calcola correttamente valori totali, doppie, wishlist, completamento % e top carte', () => {
    const vault = createProfileVault('Luca', 'pikachu');
    const now = new Date().toISOString();

    vault.myCollection.cards['sv3pt5-25'] = {
      cardId: 'sv3pt5-25',
      setId: 'sv3pt5',
      number: '025/165',
      name: 'Pikachu',
      rarity: 'Common',
      imageSmall: 'https://example.com/pikachu.png',
      marketPriceEur: 2,
      qty: 3, // 1 collezione + 2 doppie
      isWishlist: false,
      updatedAt: now,
    };

    vault.myCollection.cards['sv8-57'] = {
      cardId: 'sv8-57',
      setId: 'sv8',
      number: '057/191',
      name: 'Pikachu ex',
      rarity: 'Double Rare',
      imageSmall: 'https://example.com/pikachu-ex.png',
      marketPriceEur: 20,
      qty: 1,
      isWishlist: false,
      updatedAt: now,
    };

    vault.myCollection.cards['sv3pt5-199'] = {
      cardId: 'sv3pt5-199',
      setId: 'sv3pt5',
      number: '199/165',
      name: 'Charizard ex',
      rarity: 'Special Illustration Rare',
      imageSmall: 'https://example.com/charizard.png',
      marketPriceEur: 120,
      qty: 0,
      isWishlist: true,
      updatedAt: now,
    };

    const stats = computeCollectionStats(vault);

    expect(stats.uniqueOwnedCount).toBe(2);
    expect(stats.totalCopiesCount).toBe(4);
    expect(stats.dupesCopiesCount).toBe(2);
    expect(stats.wishlistCount).toBe(1);

    // 2 * 3 + 20 * 1 = 26 EUR totale, 22 EUR uniche
    expect(stats.totalMarketValueEur).toBe(26);
    expect(stats.uniqueMarketValueEur).toBe(22);
    expect(stats.totalRetailEbayEur).toBeGreaterThan(stats.totalMarketValueEur);
    expect(stats.dupesMarketValueEur).toBe(4);
    expect(stats.wishlistMarketCostEur).toBe(120);
    expect(stats.avgCardMarketEur).toBe(6.5);

    expect(stats.activeSetsCount).toBe(2);
    expect(stats.topCards[0].entry.cardId).toBe('sv8-57');
    expect(stats.rarityStats).toHaveLength(2);
  });
});

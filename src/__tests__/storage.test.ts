import { beforeEach, describe, expect, it } from 'vitest';
import {
  adjustCardQty,
  batchAddScannedCards,
  buildBrotherExportPayload,
  createProfileVault,
  loadVaultFromStorage,
  saveVaultToStorage,
  toggleWishlist,
  updateScannerSettings,
  validateAndImportBrotherJson,
} from '../services/storage';
import type { CatalogCard } from '../types/vault';

const SAMPLE_PIKACHU: CatalogCard = {
  cardId: 'sv3pt5-25',
  setId: 'sv3pt5',
  number: '025/165',
  name: 'Pikachu',
  rarity: 'Common',
  imageSmall: 'https://images.pokemontcg.io/sv3pt5/25.png',
  marketPriceEur: 0.35,
};

const SAMPLE_MEW: CatalogCard = {
  cardId: 'sv3pt5-151',
  setId: 'sv3pt5',
  number: '151/165',
  name: 'Mew ex',
  rarity: 'Double Rare',
  imageSmall: 'https://images.pokemontcg.io/sv3pt5/151.png',
  marketPriceEur: 4.5,
};

describe('storage.ts — Vault, Doppie, Wishlist & Privacy Fratelli', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('[REQ-01] crea e persiste un profilo locale senza email né password', () => {
    const vault = createProfileVault('Leo', 'pikachu');
    saveVaultToStorage(vault);

    const loaded = loadVaultFromStorage();
    expect(loaded).not.toBeNull();
    expect(loaded?.myCollection.profile.name).toBe('Leo');
    expect(loaded?.myCollection.profile.avatarId).toBe('pikachu');
    expect(loaded?.myCollection.schemaVersion).toBe(1);
  });

  it('[REQ-03 & REQ-04] gestisce qty, Doppia (>=2) e Wishlist (qty == 0)', () => {
    let vault = createProfileVault('Sofia', 'eevee');

    // Wishlist su carta mancante
    vault = toggleWishlist(vault, SAMPLE_MEW);
    expect(vault.myCollection.cards[SAMPLE_MEW.cardId]?.isWishlist).toBe(true);
    expect(vault.myCollection.cards[SAMPLE_MEW.cardId]?.qty).toBe(0);

    // Aggiungendola alla collezione esce dalla wishlist
    vault = adjustCardQty(vault, SAMPLE_MEW, 1);
    expect(vault.myCollection.cards[SAMPLE_MEW.cardId]?.qty).toBe(1);
    expect(vault.myCollection.cards[SAMPLE_MEW.cardId]?.isWishlist).toBe(false);

    // Seconda copia -> disponibile tra le doppie
    vault = adjustCardQty(vault, SAMPLE_MEW, 1);
    expect(vault.myCollection.cards[SAMPLE_MEW.cardId]?.qty).toBe(2);

    // Scendendo a 0 viene rimossa
    vault = adjustCardQty(vault, SAMPLE_MEW, -2);
    expect(vault.myCollection.cards[SAMPLE_MEW.cardId]).toBeUndefined();
  });

  it('[REQ-07c] batchAddScannedCards incrementa in blocco le quantità', () => {
    let vault = createProfileVault('Marco', 'charizard');
    vault = batchAddScannedCards(vault, [SAMPLE_PIKACHU, SAMPLE_PIKACHU, SAMPLE_MEW]);
    expect(vault.myCollection.cards[SAMPLE_PIKACHU.cardId]?.qty).toBe(2);
    expect(vault.myCollection.cards[SAMPLE_MEW.cardId]?.qty).toBe(1);
  });

  it('[REQ-11 & REQ-12] export allowlist non include mai geminiApiKey e importa in sola lettura', () => {
    let myVault = createProfileVault('Leo', 'pikachu');
    myVault = updateScannerSettings(myVault, { geminiApiKey: 'SUPER-SECRET-BYOK-KEY' });
    myVault = adjustCardQty(myVault, SAMPLE_PIKACHU, 2);

    const { filename, json } = buildBrotherExportPayload(myVault);
    expect(filename).toMatch(/^pikala_leo_\d{4}-\d{2}-\d{2}\.json$/);
    expect(json).not.toContain('SUPER-SECRET-BYOK-KEY');
    expect(json).not.toContain('scannerSettings');

    let broVault = createProfileVault('Giulio', 'squirtle');
    broVault = adjustCardQty(broVault, SAMPLE_MEW, 1);

    const imported = validateAndImportBrotherJson(broVault, json);
    expect(imported.warning).toBeUndefined();
    expect(imported.vault.brotherCollection?.snapshot.profile.name).toBe('Leo');
    expect(imported.vault.brotherCollection?.snapshot.cards[SAMPLE_PIKACHU.cardId]?.qty).toBe(2);
    // La collezione principale del ricevente resta intatta
    expect(imported.vault.myCollection.cards[SAMPLE_MEW.cardId]?.qty).toBe(1);
    expect(imported.vault.myCollection.cards[SAMPLE_PIKACHU.cardId]).toBeUndefined();
  });

  it('[REQ-12] rifiuta JSON corrotti o di schema errato', () => {
    const vault = createProfileVault('Giulio', 'squirtle');
    expect(() => validateAndImportBrotherJson(vault, '{bad json')).toThrow();
    expect(() =>
      validateAndImportBrotherJson(vault, JSON.stringify({ schemaVersion: 99 }))
    ).toThrow();
  });

  it('inserisce automaticamente in cachedSets una carta aggiunta da un set nuovo', () => {
    let vault = createProfileVault('Leo', 'pikachu');
    const newSetCard: CatalogCard = {
      cardId: 'sv6-100',
      setId: 'sv6',
      number: '100/167',
      name: 'Teal Mask Ogerpon ex',
      rarity: 'Double Rare',
      imageSmall: 'https://images.pokemontcg.io/sv6/100.png',
      marketPriceEur: 4.0,
    };

    vault = adjustCardQty(vault, newSetCard, 1);
    expect(vault.myCollection.cards['sv6-100']?.qty).toBe(1);
    expect(vault.cachedSets['sv6']).toBeDefined();
    expect(vault.cachedSets['sv6'].name).toContain('Crepuscolo Mascherato');
    expect(vault.cachedSets['sv6'].cards.some((c) => c.cardId === 'sv6-100')).toBe(true);
  });
});

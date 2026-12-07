import { useCallback, useEffect, useState } from 'react';
import {
  adjustCardQty,
  applyTradeToVault,
  batchAddScannedCards,
  cacheSetInVault,
  clearBrotherCollection,
  clearNonSeedSetsFromCache,
  createProfileVault,
  hydrateCachedSetsFromIdb,
  loadVaultFromStorage,
  mergeDiscoveredCardsIntoCache,
  removeSetFromCache,
  resetEntireVault,
  restoreFullVaultBackupJson,
  toggleWishlist,
  updateProfile,
  updateScannerSettings,
  validateAndImportBrotherJson,
} from '../services/storage';
import type {
  CachedSetData,
  CatalogCard,
  PikalaVault,
  ScannerSettings,
  TradeSlotItem,
} from '../types/vault';

export function useVault() {
  const [vault, setVault] = useState<PikalaVault | null>(() => loadVaultFromStorage());

  useEffect(() => {
    if (!vault) return;
    let active = true;
    void hydrateCachedSetsFromIdb(vault).then((hydrated) => {
      if (active && hydrated !== vault) {
        setVault(hydrated);
      }
    });
    return () => {
      active = false;
    };
    // Idratiamo una volta quando esiste un vault attivo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(vault)]);

  const initProfile = useCallback((name: string, avatarId: string) => {
    const created = createProfileVault(name, avatarId);
    setVault(created);
    return created;
  }, []);

  const editProfile = useCallback((name: string, avatarId: string) => {
    setVault((prev) => (prev ? updateProfile(prev, name, avatarId) : prev));
  }, []);

  const editScannerSettings = useCallback((patch: Partial<ScannerSettings>) => {
    setVault((prev) => (prev ? updateScannerSettings(prev, patch) : prev));
  }, []);

  const changeCardQty = useCallback((card: CatalogCard, delta: number) => {
    setVault((prev) => (prev ? adjustCardQty(prev, card, delta) : prev));
  }, []);

  const switchWishlist = useCallback((card: CatalogCard) => {
    setVault((prev) => (prev ? toggleWishlist(prev, card) : prev));
  }, []);

  const addBatchCards = useCallback((cards: CatalogCard[]) => {
    setVault((prev) => (prev ? batchAddScannedCards(prev, cards) : prev));
  }, []);

  const commitTrade = useCallback(
    (giveItems: TradeSlotItem[], receiveItems: TradeSlotItem[]) => {
      setVault((prev) => (prev ? applyTradeToVault(prev, giveItems, receiveItems) : prev));
    },
    []
  );

  const saveFullSetCache = useCallback(async (newSet: CachedSetData) => {
    setVault((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        cachedSets: {
          ...prev.cachedSets,
          [newSet.setId]: newSet,
        },
      };
    });
    setVault((current) => {
      if (current) {
        void cacheSetInVault(current, newSet);
      }
      return current;
    });
  }, []);

  const mergeDiscoveredCards = useCallback(
    async (
      cards: CatalogCard[],
      setNames?: Record<string, { name: string; totalCards: number }>
    ) => {
      if (cards.length === 0) return;
      setVault((prev) => {
        if (!prev) return prev;
        void mergeDiscoveredCardsIntoCache(prev, cards, setNames).then((updated) => {
          setVault(updated);
        });
        return prev;
      });
    },
    []
  );

  const deleteCachedSet = useCallback(async (setId: string) => {
    setVault((prev) => {
      if (!prev) return prev;
      void removeSetFromCache(prev, setId).then((updated) => setVault(updated));
      return prev;
    });
  }, []);

  const clearExtraSetsCache = useCallback(async () => {
    setVault((prev) => {
      if (!prev) return prev;
      void clearNonSeedSetsFromCache(prev).then((updated) => setVault(updated));
      return prev;
    });
  }, []);

  const importBrotherJson = useCallback((jsonText: string): string | undefined => {
    let warning: string | undefined;
    setVault((prev) => {
      if (!prev) return prev;
      const result = validateAndImportBrotherJson(prev, jsonText);
      warning = result.warning;
      return result.vault;
    });
    return warning;
  }, []);

  const removeBrotherSlot = useCallback(() => {
    setVault((prev) => (prev ? clearBrotherCollection(prev) : prev));
  }, []);

  const restoreBackup = useCallback((jsonText: string) => {
    const restored = restoreFullVaultBackupJson(jsonText);
    setVault(restored);
  }, []);

  const wipeVault = useCallback(() => {
    resetEntireVault();
    setVault(null);
  }, []);

  return {
    vault,
    setVault,
    initProfile,
    editProfile,
    editScannerSettings,
    changeCardQty,
    switchWishlist,
    addBatchCards,
    commitTrade,
    saveFullSetCache,
    mergeDiscoveredCards,
    deleteCachedSet,
    clearExtraSetsCache,
    importBrotherJson,
    removeBrotherSlot,
    restoreBackup,
    wipeVault,
  };
}

import { useCallback, useEffect, useState } from 'react';
import { STARTER_SETS_SEED } from '../data/starterSetsSeed';
import {
  clearAllCachedSetsFromIdb,
  getAllCachedSetsFromIdb,
  removeCachedSetFromIdb,
  saveCachedSetToIdb,
} from '../services/setCacheDb';
import {
  adjustCardQty,
  applyTradeToVault,
  batchAddScannedCards,
  clearBrotherCollection,
  createProfileVault,
  createSeedSetsMap,
  ensureCardsInCachedSetsSync,
  loadVaultFromStorage,
  mergeIdbSetsIntoCurrentVault,
  resetEntireVault,
  restoreFullVaultBackupJson,
  saveVaultToStorage,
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

  const hasVault = Boolean(vault);
  useEffect(() => {
    if (!hasVault) return;
    let active = true;
    void getAllCachedSetsFromIdb().then((idbSets) => {
      if (!active || Object.keys(idbSets).length === 0) return;
      setVault((current) => {
        if (!current) return current;
        return mergeIdbSetsIntoCurrentVault(current, idbSets);
      });
    });
    return () => {
      active = false;
    };
  }, [hasVault]);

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
      const next: PikalaVault = {
        ...prev,
        cachedSets: {
          ...prev.cachedSets,
          [newSet.setId]: newSet,
        },
      };
      saveVaultToStorage(next);
      return next;
    });
    await saveCachedSetToIdb(newSet);
  }, []);

  const mergeDiscoveredCards = useCallback(
    async (
      cards: CatalogCard[],
      setNames?: Record<string, { name: string; totalCards: number }>
    ) => {
      if (cards.length === 0) return;
      let setsToPersist: CachedSetData[] = [];
      setVault((prev) => {
        if (!prev) return prev;
        const { nextVault, touchedSets } = ensureCardsInCachedSetsSync(prev, cards, setNames);
        setsToPersist = touchedSets;
        if (touchedSets.length > 0) {
          saveVaultToStorage(nextVault);
        }
        return nextVault;
      });
      if (setsToPersist.length > 0) {
        await Promise.all(setsToPersist.map((s) => saveCachedSetToIdb(s)));
      }
    },
    []
  );

  const deleteCachedSet = useCallback(async (setId: string) => {
    await removeCachedSetFromIdb(setId);
    setVault((prev) => {
      if (!prev) return prev;
      const nextSets = { ...prev.cachedSets };
      if (STARTER_SETS_SEED[setId]) {
        nextSets[setId] = {
          ...STARTER_SETS_SEED[setId],
          cards: STARTER_SETS_SEED[setId].cards.map((c) => ({ ...c })),
        };
      } else {
        delete nextSets[setId];
      }
      const nextVault: PikalaVault = { ...prev, cachedSets: nextSets };
      saveVaultToStorage(nextVault);
      return nextVault;
    });
  }, []);

  const clearExtraSetsCache = useCallback(async () => {
    await clearAllCachedSetsFromIdb();
    setVault((prev) => {
      if (!prev) return prev;
      const nextVault: PikalaVault = {
        ...prev,
        cachedSets: createSeedSetsMap(),
      };
      saveVaultToStorage(nextVault);
      return nextVault;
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

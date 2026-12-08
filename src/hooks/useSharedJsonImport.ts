import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScannedReviewItem } from '../components/scanner/BatchScanReview';
import {
  parseSharedJsonPayloads,
  partitionSharedImportResults,
  resolveImportedJsonCards,
} from '../services/jsonCardImporter';
import { isBrotherCollectionSnapshotJson } from '../services/storage';
import type { CatalogCard, PikalaVault } from '../types/vault';

declare global {
  interface Window {
    PikalaShareBridge?: {
      consumeSharedJsonPayloads?: () => string;
    };
  }
}

export interface SharedImportBannerState {
  kind: 'running' | 'success' | 'error';
  message: string;
  skippedOwnedItems?: ScannedReviewItem[];
}

interface UseSharedJsonImportParams {
  vault: PikalaVault | null;
  isOnline: boolean;
  onCacheDiscoveredCards: (
    cards: CatalogCard[],
    setNames: Record<string, { name: string; totalCards: number }>
  ) => Promise<void>;
  onAutoAddNewCards: (cards: CatalogCard[]) => void;
  onOpenReviewItems: (items: ScannedReviewItem[]) => void;
  onImportBrotherJson: (jsonText: string) => { brotherName?: string; warning?: string };
}

export function useSharedJsonImport({
  vault,
  isOnline,
  onCacheDiscoveredCards,
  onAutoAddNewCards,
  onOpenReviewItems,
  onImportBrotherJson,
}: UseSharedJsonImportParams) {
  const [banner, setBanner] = useState<SharedImportBannerState | null>(null);
  const busyRef = useRef(false);
  const vaultRef = useRef(vault);
  vaultRef.current = vault;
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  const processPayloads = useCallback(
    async (payloads: string[]) => {
      const activeVault = vaultRef.current;
      if (!activeVault || payloads.length === 0 || busyRef.current) return;

      busyRef.current = true;
      setBanner({
        kind: 'running',
        message: 'Lettura file JSON condiviso in corso...',
      });

      try {
        // 1. Riconoscimento automatico JSON condiviso da un fratello (Fratelli Dex, schema v1)
        const brotherPayload = payloads.find((p) => isBrotherCollectionSnapshotJson(p));
        if (brotherPayload) {
          const { brotherName, warning } = onImportBrotherJson(brotherPayload);
          const label = brotherName ? `di ${brotherName}` : 'del fratello';
          setBanner({
            kind: 'success',
            message: warning
              ? `Collezione ${label} importata in Fratelli Dex! (${warning})`
              : `Collezione ${label} riconosciuta e importata automaticamente in Fratelli Dex!`,
          });
          return;
        }

        const rows = parseSharedJsonPayloads(payloads);
        setBanner({
          kind: 'running',
          message: `Import automatico avviato: ricerca di ${rows.length} ${
            rows.length === 1 ? 'carta' : 'carte'
          }...`,
        });

        const { reviewItems, discoveredCards, discoveredSetNames } =
          await resolveImportedJsonCards(rows, {
            cachedSets: activeVault.cachedSets,
            isOnline: isOnlineRef.current,
            pokemonTcgApiKey: activeVault.scannerSettings.pokemonTcgApiKey,
            onProgress: (done, total) => {
              setBanner({
                kind: 'running',
                message: `Import automatico carte condivise: ${done} di ${total}...`,
              });
            },
          });

        if (discoveredCards.length > 0) {
          await onCacheDiscoveredCards(discoveredCards, discoveredSetNames);
        }

        const latestOwned = vaultRef.current?.myCollection.cards ?? activeVault.myCollection.cards;
        const { newCardsToAutoAdd, newUniqueCount, alreadyOwnedItems, unmatchedItems } =
          partitionSharedImportResults(reviewItems, latestOwned);

        if (newCardsToAutoAdd.length > 0) {
          onAutoAddNewCards(newCardsToAutoAdd);

          const skippedNote =
            alreadyOwnedItems.length > 0
              ? ` (${alreadyOwnedItems.length} già ${
                  alreadyOwnedItems.length === 1 ? 'presente ignorata' : 'presenti ignorate'
                })`
              : '';
          const unmatchedNote =
            unmatchedItems.length > 0
              ? ` · ${unmatchedItems.length} da verificare`
              : '';

          setBanner({
            kind: 'success',
            message: `Importate automaticamente ${newCardsToAutoAdd.length} ${
              newCardsToAutoAdd.length === 1 ? 'nuova carta' : 'nuove carte'
            } (${newUniqueCount} ${newUniqueCount === 1 ? 'unica' : 'uniche'})${skippedNote}${unmatchedNote}!`,
            skippedOwnedItems: alreadyOwnedItems.length > 0 ? alreadyOwnedItems : undefined,
          });

          if (unmatchedItems.length > 0) {
            onOpenReviewItems(unmatchedItems);
          }
        } else if (alreadyOwnedItems.length > 0) {
          setBanner({
            kind: 'success',
            message: `Nessuna carta nuova da aggiungere: ${alreadyOwnedItems.length} ${
              alreadyOwnedItems.length === 1
                ? 'carta del JSON è già nel raccoglitore'
                : 'carte del JSON sono già nel raccoglitore'
            }.`,
            skippedOwnedItems: alreadyOwnedItems,
          });

          if (unmatchedItems.length > 0) {
            onOpenReviewItems(unmatchedItems);
          }
        } else if (unmatchedItems.length > 0) {
          setBanner({
            kind: 'error',
            message: `Trovate ${unmatchedItems.length} righe nel JSON ma servono conferme manuali.`,
          });
          onOpenReviewItems(unmatchedItems);
        }
      } catch (err) {
        setBanner({
          kind: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Impossibile importare il file JSON condiviso.',
        });
      } finally {
        busyRef.current = false;
      }
    },
    [onAutoAddNewCards, onCacheDiscoveredCards, onImportBrotherJson, onOpenReviewItems]
  );

  const checkNativeSharedQueue = useCallback(() => {
    if (!vaultRef.current || busyRef.current) return;
    try {
      const rawArrayJson = window.PikalaShareBridge?.consumeSharedJsonPayloads?.();
      if (!rawArrayJson) return;
      const parsed = JSON.parse(rawArrayJson) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        const strings = parsed.filter((item): item is string => typeof item === 'string');
        if (strings.length > 0) {
          void processPayloads(strings);
        }
      }
    } catch {
      // Ignora se bridge non presente
    }
  }, [processPayloads]);

  // Controlla all'avvio (appena il profilo/vault è pronto) + su eventi nativi Android e drag&drop web
  useEffect(() => {
    if (!vault) return;
    checkNativeSharedQueue();

    const handleNativeShareEvent = () => checkNativeSharedQueue();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkNativeSharedQueue();
      }
    };

    const handleDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
      }
    };

    const handleDrop = async (e: DragEvent) => {
      const files = Array.from(e.dataTransfer?.files ?? []).filter(
        (f) => f.name.toLowerCase().endsWith('.json') || f.type.includes('json')
      );
      if (files.length === 0) return;
      e.preventDefault();
      const texts = await Promise.all(files.map((f) => f.text()));
      void processPayloads(texts);
    };

    window.addEventListener('pikala-shared-json', handleNativeShareEvent);
    window.addEventListener('focus', handleNativeShareEvent);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('pikala-shared-json', handleNativeShareEvent);
      window.removeEventListener('focus', handleNativeShareEvent);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('drop', handleDrop);
    };
  }, [vault, checkNativeSharedQueue, processPayloads]);

  return {
    sharedImportBanner: banner,
    dismissSharedImportBanner: () => setBanner(null),
    triggerSharedPayloadsImport: processPayloads,
  };
}

import { useMemo, useState } from 'react';
import { Camera, CloudDownload, Layers } from 'lucide-react';
import { resolveExpansionBySetId } from '../../data/expansionCatalog';
import {
  fetchAvailableSets,
  type PokemonTcgSetSummary,
} from '../../services/pokemonTcgApi';
import { downloadFullSetForOffline } from '../../services/pokemonSearch';
import { compareCollectorNumbers } from '../../services/storage';
import type { CachedSetData, CatalogCard, PikalaVault } from '../../types/vault';
import { ProgressBar } from '../ui/ProgressBar';
import { BinderGrid3x3 } from './BinderGrid3x3';
import { CardDetailModal } from './CardDetailModal';
import { HybridSearchBar } from './HybridSearchBar';

export const ALL_OWNED_SET_ID = '__all_owned__';

type BinderFilter = 'all' | 'owned' | 'missing' | 'dupes' | 'wishlist';

interface BinderViewProps {
  vault: PikalaVault;
  isOnline: boolean;
  selectedSetId: string;
  onSelectSetId: (setId: string) => void;
  onAdjustQty: (card: CatalogCard, delta: number) => void;
  onToggleWishlist: (card: CatalogCard) => void;
  onSaveFullSet: (setData: CachedSetData) => Promise<void>;
  onCacheDiscoveredCards: (
    cards: CatalogCard[],
    setNames: Record<string, { name: string; totalCards: number }>
  ) => Promise<void>;
  onOpenScanner: () => void;
}

export function BinderView({
  vault,
  isOnline,
  selectedSetId,
  onSelectSetId,
  onAdjustQty,
  onToggleWishlist,
  onSaveFullSet,
  onCacheDiscoveredCards,
  onOpenScanner,
}: BinderViewProps) {
  const [filter, setFilter] = useState<BinderFilter>('all');
  const [page, setPage] = useState(1);
  const [inspectedCard, setInspectedCard] = useState<CatalogCard | null>(null);
  const [downloadingSet, setDownloadingSet] = useState(false);
  const [remoteSets, setRemoteSets] = useState<PokemonTcgSetSummary[]>([]);
  const [loadingRemoteList, setLoadingRemoteList] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const isAllOwnedMode = selectedSetId === ALL_OWNED_SET_ID;

  const formatSetCode = (setId: string): string => {
    const meta = resolveExpansionBySetId(setId);
    if (meta && meta.code.toLowerCase() !== setId.toLowerCase()) {
      return `${meta.code} · ${setId.toUpperCase()}`;
    }
    return setId.toUpperCase();
  };

  const cachedSetsList = useMemo(
    () => Object.values(vault.cachedSets).sort((a, b) => a.name.localeCompare(b.name)),
    [vault.cachedSets]
  );

  const remoteOnlySets = useMemo(
    () => remoteSets.filter((rs) => !vault.cachedSets[rs.id]),
    [remoteSets, vault.cachedSets]
  );

  const ownedCountBySet = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const card of Object.values(vault.myCollection.cards)) {
      if (card.qty >= 1) {
        counts[card.setId] = (counts[card.setId] ?? 0) + 1;
      }
    }
    return counts;
  }, [vault.myCollection.cards]);

  const totalOwnedUniqueCount = useMemo(
    () => Object.values(vault.myCollection.cards).filter((c) => c.qty >= 1).length,
    [vault.myCollection.cards]
  );

  const activeSet = useMemo(() => {
    if (isAllOwnedMode) return null;
    return vault.cachedSets[selectedSetId] ?? cachedSetsList[0] ?? Object.values(vault.cachedSets)[0];
  }, [cachedSetsList, isAllOwnedMode, selectedSetId, vault.cachedSets]);

  // Carte del raccoglitore corrente: unisce sempre eventuali carte possedute/wishlist in myCollection
  const mergedActiveCards = useMemo(() => {
    if (isAllOwnedMode) {
      return Object.values(vault.myCollection.cards).sort(
        (a, b) => a.setId.localeCompare(b.setId) || compareCollectorNumbers(a.number, b.number)
      );
    }
    if (!activeSet) return [];

    const byId = new Map<string, CatalogCard>();
    for (const c of activeSet.cards) {
      byId.set(c.cardId, c);
    }
    for (const owned of Object.values(vault.myCollection.cards)) {
      if (owned.setId === activeSet.setId && !byId.has(owned.cardId)) {
        byId.set(owned.cardId, {
          cardId: owned.cardId,
          setId: owned.setId,
          number: owned.number,
          name: owned.name,
          rarity: owned.rarity,
          imageSmall: owned.imageSmall,
          marketPriceEur: owned.marketPriceEur,
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => compareCollectorNumbers(a.number, b.number));
  }, [activeSet, isAllOwnedMode, vault.myCollection.cards]);

  const ownedUniqueInSet = useMemo(() => {
    if (isAllOwnedMode) return totalOwnedUniqueCount;
    if (!activeSet) return 0;
    return mergedActiveCards.filter((c) => (vault.myCollection.cards[c.cardId]?.qty ?? 0) >= 1)
      .length;
  }, [activeSet, isAllOwnedMode, mergedActiveCards, totalOwnedUniqueCount, vault.myCollection.cards]);

  const filteredCards = useMemo(() => {
    return mergedActiveCards.filter((card) => {
      const entry = vault.myCollection.cards[card.cardId];
      const qty = entry?.qty ?? 0;
      if (isAllOwnedMode && filter === 'all') return qty >= 1;
      if (filter === 'owned') return qty >= 1;
      if (filter === 'missing') return qty === 0;
      if (filter === 'dupes') return qty >= 2;
      if (filter === 'wishlist') return qty === 0 && Boolean(entry?.isWishlist);
      return true;
    });
  }, [filter, isAllOwnedMode, mergedActiveCards, vault.myCollection.cards]);

  const handleSetChange = (newSetId: string) => {
    if (newSetId === ALL_OWNED_SET_ID || vault.cachedSets[newSetId]) {
      onSelectSetId(newSetId);
      setPage(1);
      setStatusMessage(null);
      return;
    }

    const remoteChosen = remoteOnlySets.find((rs) => rs.id === newSetId);
    if (remoteChosen) {
      void handleDownloadFullSet(remoteChosen.id, remoteChosen.name);
    }
  };

  /**
   * Quando l'utente aggiunge manualmente una carta dalla ricerca, apre subito
   * il raccoglitore e il foglio 3x3 esatto in cui si trova la carta appena aggiunta.
   */
  const handleManualCardAddedFromSearch = (card: CatalogCard) => {
    const nextFilter: BinderFilter =
      filter === 'missing' || filter === 'wishlist' ? 'all' : filter;
    if (nextFilter !== filter) {
      setFilter(nextFilter);
    }

    const setName =
      vault.cachedSets[card.setId]?.name ??
      resolveExpansionBySetId(card.setId)?.name ??
      card.setId.toUpperCase();

    if (!isAllOwnedMode) {
      onSelectSetId(card.setId);
    }

    // Calcola su quale pagina 3x3 cade la carta nella vista di destinazione
    let targetList: CatalogCard[];
    if (isAllOwnedMode) {
      const byId = new Map<string, CatalogCard>();
      for (const entry of Object.values(vault.myCollection.cards)) {
        if (entry.qty >= 1) byId.set(entry.cardId, entry);
      }
      byId.set(card.cardId, card);
      targetList = Array.from(byId.values()).sort(
        (a, b) => a.setId.localeCompare(b.setId) || compareCollectorNumbers(a.number, b.number)
      );
    } else {
      const existingSetCards = vault.cachedSets[card.setId]?.cards ?? [];
      const byId = new Map<string, CatalogCard>();
      for (const c of existingSetCards) byId.set(c.cardId, c);
      for (const owned of Object.values(vault.myCollection.cards)) {
        if (owned.setId === card.setId) byId.set(owned.cardId, owned);
      }
      byId.set(card.cardId, card);
      targetList = Array.from(byId.values()).sort((a, b) =>
        compareCollectorNumbers(a.number, b.number)
      );

      if (nextFilter === 'owned') {
        targetList = targetList.filter(
          (c) => c.cardId === card.cardId || (vault.myCollection.cards[c.cardId]?.qty ?? 0) >= 1
        );
      } else if (nextFilter === 'dupes') {
        targetList = targetList.filter(
          (c) =>
            (c.cardId === card.cardId
              ? (vault.myCollection.cards[c.cardId]?.qty ?? 0) + 1
              : vault.myCollection.cards[c.cardId]?.qty ?? 0) >= 2
        );
      }
    }

    const cardIdx = targetList.findIndex((c) => c.cardId === card.cardId);
    const targetPage = cardIdx >= 0 ? Math.floor(cardIdx / 9) + 1 : 1;
    setPage(targetPage);
    setStatusMessage(
      `Carta "${card.name}" (${card.number}) aggiunta a "${setName}" — Foglio Pagina ${targetPage}.`
    );
  };

  const handleDownloadFullSet = async (targetSetId: string, fallbackName?: string) => {
    setDownloadingSet(true);
    setStatusMessage(null);
    try {
      const fullSet = await downloadFullSetForOffline(
        targetSetId,
        fallbackName,
        vault.scannerSettings.pokemonTcgApiKey
      );
      await onSaveFullSet(fullSet);
      onSelectSetId(fullSet.setId);
      setPage(1);
      setStatusMessage(
        `Espansione "${fullSet.name}" salvata offline (${fullSet.cards.length} carte).`
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Errore nel download espansione.'
      );
    } finally {
      setDownloadingSet(false);
    }
  };

  const handleLoadMoreSets = async () => {
    setLoadingRemoteList(true);
    setStatusMessage(null);
    try {
      const sets = await fetchAvailableSets(vault.scannerSettings.pokemonTcgApiKey);
      setRemoteSets(sets);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Impossibile caricare la lista set online.'
      );
    } finally {
      setLoadingRemoteList(false);
    }
  };

  const FILTER_PILLS: Array<{ id: BinderFilter; label: string }> = [
    { id: 'all', label: isAllOwnedMode ? 'Possedute' : 'Tutte' },
    ...(!isAllOwnedMode ? [{ id: 'owned' as const, label: 'Possedute' }] : []),
    ...(!isAllOwnedMode ? [{ id: 'missing' as const, label: 'Mancanti' }] : []),
    { id: 'dupes', label: 'Doppie' },
    { id: 'wishlist', label: 'Wishlist' },
  ];

  return (
    <section className="space-y-4">
      {/* Ricerca Ibrida Offline-First [REQ-06] */}
      <HybridSearchBar
        vault={vault}
        isOnline={isOnline}
        onAdjustQty={onAdjustQty}
        onToggleWishlist={onToggleWishlist}
        onCacheDiscoveredCards={onCacheDiscoveredCards}
        onCardAddedFeedback={handleManualCardAddedFromSearch}
      />

      {/* Selettore Espansione + Avanzamento Set [REQ-05] */}
      {(activeSet || isAllOwnedMode) && (
        <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="set-select"
                className="text-xs font-extrabold uppercase tracking-wide text-slate-500 flex items-center gap-1.5 mb-1"
              >
                <Layers className="w-3.5 h-3.5 text-pikala-blue" />
                Espansione Raccoglitore
              </label>
              <select
                id="set-select"
                value={isAllOwnedMode ? ALL_OWNED_SET_ID : activeSet!.setId}
                onChange={(e) => handleSetChange(e.target.value)}
                disabled={downloadingSet}
                className="w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-extrabold text-pikala-navy focus:border-pikala-blue focus:outline-none disabled:opacity-60"
              >
                <option value={ALL_OWNED_SET_ID}>
                  ⭐ Tutte le mie Carte ({totalOwnedUniqueCount} possedute)
                </option>
                <optgroup label="Nel mio Raccoglitore (Offline)">
                  {cachedSetsList.map((s) => (
                    <option key={s.setId} value={s.setId}>
                      [{formatSetCode(s.setId)}] {s.name} ({ownedCountBySet[s.setId] ?? 0}/
                      {s.totalCards})
                    </option>
                  ))}
                </optgroup>
                {remoteOnlySets.length > 0 && (
                  <optgroup label="Altre Espansioni Online (seleziona per scaricare)">
                    {remoteOnlySets.map((rs) => (
                      <option key={rs.id} value={rs.id}>
                        [{formatSetCode(rs.id)}] {rs.name} ({rs.printedTotal} carte) ☁
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="flex gap-2 shrink-0 sm:self-end">
              {isOnline && activeSet?.isSeedSubset && (
                <button
                  type="button"
                  onClick={() => void handleDownloadFullSet(activeSet.setId, activeSet.name)}
                  disabled={downloadingSet}
                  className="min-h-11 px-3.5 rounded-xl bg-pikala-blue text-white text-xs font-extrabold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-50"
                >
                  <CloudDownload className="w-4 h-4" />
                  {downloadingSet ? 'Scarico...' : 'Scarica Set Completo'}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenScanner}
                className="min-h-11 px-3.5 rounded-xl bg-pikala-yellow text-pikala-navy text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs"
              >
                <Camera className="w-4 h-4" />
                Scan Pagina
              </button>
            </div>
          </div>

          {!isAllOwnedMode && activeSet ? (
            <ProgressBar
              label={`[${formatSetCode(activeSet.setId)}] ${activeSet.name}`}
              owned={ownedUniqueInSet}
              total={activeSet.totalCards}
            />
          ) : (
            <p className="text-xs font-bold text-pikala-blue">
              Visualizzazione unificata: {totalOwnedUniqueCount} carte uniche in tutte le espansioni.
            </p>
          )}

          {/* Carica ulteriori espansioni online direttamente nella stessa combo */}
          {isOnline && (
            <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-2">
              {remoteSets.length === 0 ? (
                <button
                  type="button"
                  onClick={() => void handleLoadMoreSets()}
                  disabled={loadingRemoteList}
                  className="text-xs font-bold text-pikala-blue hover:underline py-1"
                >
                  {loadingRemoteList
                    ? 'Caricamento espansioni online nella lista...'
                    : '+ Carica altre espansioni online nel menu qui sopra'}
                </button>
              ) : (
                <p className="text-[11px] font-semibold text-slate-500">
                  {remoteOnlySets.length} altre espansioni online pronte nel menu a tendina qui sopra (selezionane una per salvarla offline).
                </p>
              )}
            </div>
          )}

          {statusMessage && (
            <p className="text-xs font-bold text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">
              {statusMessage}
            </p>
          )}
        </div>
      )}

      {/* Filtri rapidi */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {FILTER_PILLS.map((pill) => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => {
                setFilter(pill.id);
                setPage(1);
              }}
              className={`min-h-11 px-3.5 rounded-2xl text-xs font-extrabold whitespace-nowrap transition ${
                active
                  ? 'bg-pikala-navy text-pikala-yellow shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Griglia 3x3 [REQ-02] */}
      <BinderGrid3x3
        cards={filteredCards}
        ownedMap={vault.myCollection.cards}
        page={page}
        onPageChange={setPage}
        onAdjustQty={onAdjustQty}
        onToggleWishlist={onToggleWishlist}
        onInspectCard={setInspectedCard}
      />

      <CardDetailModal
        card={inspectedCard}
        entry={inspectedCard ? vault.myCollection.cards[inspectedCard.cardId] : undefined}
        onClose={() => setInspectedCard(null)}
        onAdjustQty={onAdjustQty}
        onToggleWishlist={onToggleWishlist}
      />
    </section>
  );
}

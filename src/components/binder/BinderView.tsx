import { useMemo, useState } from 'react';
import { Camera, CloudDownload, Layers } from 'lucide-react';
import { fetchAvailableSets, fetchFullSetCards, type PokemonTcgSetSummary } from '../../services/pokemonTcgApi';
import type { CachedSetData, CatalogCard, PikalaVault } from '../../types/vault';
import { ProgressBar } from '../ui/ProgressBar';
import { BinderGrid3x3 } from './BinderGrid3x3';
import { CardDetailModal } from './CardDetailModal';
import { HybridSearchBar } from './HybridSearchBar';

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
  const [remoteSetChoice, setRemoteSetChoice] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const cachedSetsList = useMemo(
    () => Object.values(vault.cachedSets).sort((a, b) => a.name.localeCompare(b.name)),
    [vault.cachedSets]
  );

  const activeSet =
    vault.cachedSets[selectedSetId] ?? cachedSetsList[0] ?? Object.values(vault.cachedSets)[0];

  const ownedUniqueInSet = useMemo(() => {
    if (!activeSet) return 0;
    return activeSet.cards.filter((c) => (vault.myCollection.cards[c.cardId]?.qty ?? 0) >= 1)
      .length;
  }, [activeSet, vault.myCollection.cards]);

  const filteredCards = useMemo(() => {
    if (!activeSet) return [];
    return activeSet.cards.filter((card) => {
      const entry = vault.myCollection.cards[card.cardId];
      const qty = entry?.qty ?? 0;
      if (filter === 'owned') return qty >= 1;
      if (filter === 'missing') return qty === 0;
      if (filter === 'dupes') return qty >= 2;
      if (filter === 'wishlist') return qty === 0 && Boolean(entry?.isWishlist);
      return true;
    });
  }, [activeSet, filter, vault.myCollection.cards]);

  const handleSetChange = (newSetId: string) => {
    onSelectSetId(newSetId);
    setPage(1);
    setStatusMessage(null);
  };

  const handleDownloadFullSet = async (targetSetId: string, fallbackName?: string) => {
    setDownloadingSet(true);
    setStatusMessage(null);
    try {
      const fullSet = await fetchFullSetCards(
        targetSetId,
        vault.scannerSettings.pokemonTcgApiKey,
        fallbackName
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
      if (sets.length > 0 && !remoteSetChoice) {
        setRemoteSetChoice(sets[0].id);
      }
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Impossibile caricare la lista set da pokemontcg.io.'
      );
    } finally {
      setLoadingRemoteList(false);
    }
  };

  const FILTER_PILLS: Array<{ id: BinderFilter; label: string }> = [
    { id: 'all', label: 'Tutte' },
    { id: 'owned', label: 'Possedute' },
    { id: 'missing', label: 'Mancanti' },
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
      />

      {/* Selettore Espansione + Avanzamento Set [REQ-05] */}
      {activeSet && (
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
                value={activeSet.setId}
                onChange={(e) => handleSetChange(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-extrabold text-pikala-navy focus:border-pikala-blue focus:outline-none"
              >
                {cachedSetsList.map((s) => (
                  <option key={s.setId} value={s.setId}>
                    {s.name} ({s.cards.length}/{s.totalCards} in cache)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2 shrink-0 sm:self-end">
              {isOnline && activeSet.isSeedSubset && (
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

          <ProgressBar
            label={activeSet.name}
            owned={ownedUniqueInSet}
            total={activeSet.totalCards}
          />

          {/* Scarica altre espansioni online */}
          {isOnline && (
            <div className="pt-1 border-t border-slate-100">
              {remoteSets.length === 0 ? (
                <button
                  type="button"
                  onClick={() => void handleLoadMoreSets()}
                  disabled={loadingRemoteList}
                  className="text-xs font-bold text-pikala-blue hover:underline py-1"
                >
                  {loadingRemoteList
                    ? 'Caricamento catalogo espansioni...'
                    : '+ Scarica un’altra espansione da Pokémon TCG API'}
                </button>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <select
                    aria-label="Scegli nuova espansione da scaricare"
                    value={remoteSetChoice}
                    onChange={(e) => setRemoteSetChoice(e.target.value)}
                    className="flex-1 min-h-11 rounded-xl border border-slate-200 px-3 text-xs font-bold text-pikala-navy bg-slate-50"
                  >
                    {remoteSets.map((rs) => (
                      <option key={rs.id} value={rs.id}>
                        {rs.name} ({rs.printedTotal} carte)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={downloadingSet || !remoteSetChoice}
                    onClick={() => {
                      const chosen = remoteSets.find((r) => r.id === remoteSetChoice);
                      if (chosen) void handleDownloadFullSet(chosen.id, chosen.name);
                    }}
                    className="min-h-11 px-4 rounded-xl bg-pikala-navy text-pikala-yellow text-xs font-extrabold disabled:opacity-50"
                  >
                    {downloadingSet ? 'Scarico...' : 'Salva Offline'}
                  </button>
                </div>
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

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Globe, Heart, Minus, Plus, Search, Sparkles } from 'lucide-react';
import { resolveExpansionBySetId } from '../../data/expansionCatalog';
import { searchLocalCatalog } from '../../services/catalogSearch';
import { searchPokemonCardsHybrid } from '../../services/pokemonSearch';
import { formatEur, getCardPriceBreakdown } from '../../services/pricingEngine';
import { cachedCardToCatalogCard } from '../../types/pokemon';
import type { CatalogCard, PikalaVault } from '../../types/vault';

interface HybridSearchBarProps {
  vault: PikalaVault;
  isOnline: boolean;
  onAdjustQty: (card: CatalogCard, delta: number) => void;
  onToggleWishlist: (card: CatalogCard) => void;
  onCacheDiscoveredCards: (
    cards: CatalogCard[],
    setNames: Record<string, { name: string; totalCards: number }>
  ) => Promise<void>;
  onCardAddedFeedback?: (card: CatalogCard) => void;
  onSelectCardCustom?: (card: CatalogCard) => void;
  placeholder?: string;
}

const SEARCH_DEBOUNCE_MS = 400;

export function HybridSearchBar({
  vault,
  isOnline,
  onAdjustQty,
  onToggleWishlist,
  onCacheDiscoveredCards,
  onCardAddedFeedback,
  onSelectCardCustom,
  placeholder = 'Cerca Pokémon o numero (es. Pikachu, 025/165, SWSH100)...',
}: HybridSearchBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CatalogCard[]>([]);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const requestSeqRef = useRef(0);
  const vaultRef = useRef(vault);
  vaultRef.current = vault;

  const getSetLabel = (setId: string) =>
    vault.cachedSets[setId]?.name ??
    resolveExpansionBySetId(setId)?.name ??
    setId.toUpperCase();

  const mergeUniqueCards = (primary: CatalogCard[], secondary: CatalogCard[]): CatalogCard[] => {
    const map = new Map<string, CatalogCard>();
    for (const c of primary) map.set(c.cardId, c);
    for (const c of secondary) {
      if (!map.has(c.cardId)) map.set(c.cardId, c);
    }
    return Array.from(map.values());
  };

  const runSearch = useCallback(
    async (rawQuery: string, forceOnline = false) => {
      const trimmed = rawQuery.trim();
      const seq = ++requestSeqRef.current;

      if (!trimmed) {
        setResults([]);
        setHasSearched(false);
        setErrorMsg(null);
        setAddedFeedback(null);
        setLoading(false);
        setRevalidating(false);
        return;
      }

      setErrorMsg(null);
      setAddedFeedback(null);
      setHasSearched(true);

      const currentVault = vaultRef.current;

      // Step 1 (0 ms - Stale-While-Revalidate): risultati immediati da cache in memoria
      const localVaultMatches = searchLocalCatalog(
        currentVault.cachedSets,
        currentVault.myCollection.cards,
        trimmed
      );

      if (localVaultMatches.length > 0) {
        setResults(localVaultMatches);
        setSourceLabel('Cache locale offline');
      }

      if (!isOnline) {
        setLoading(false);
        setRevalidating(false);
        const offlinePipeline = await searchPokemonCardsHybrid(trimmed, { isOnline: false });
        if (seq !== requestSeqRef.current) return;
        const offlineCards = offlinePipeline.cards.map(cachedCardToCatalogCard);
        setResults(mergeUniqueCards(localVaultMatches, offlineCards));
        setSourceLabel('Cache locale offline');
        return;
      }

      // Se abbiamo già risultati locali e non è forzata la chiamata online, aggiorniamo in background (SWR)
      if (localVaultMatches.length > 0 && !forceOnline) {
        setRevalidating(true);
        setLoading(false);
      } else {
        setLoading(true);
        setRevalidating(false);
      }

      try {
        const outcome = await searchPokemonCardsHybrid(trimmed, {
          isOnline: true,
          apiKey: currentVault.scannerSettings.pokemonTcgApiKey,
          onOfflineResults: (idbCards) => {
            if (seq !== requestSeqRef.current) return;
            const mergedOffline = mergeUniqueCards(
              localVaultMatches,
              idbCards.map(cachedCardToCatalogCard)
            );
            if (mergedOffline.length > 0) {
              setResults(mergedOffline);
              setSourceLabel('Cache IndexedDB · aggiornamento...');
              setLoading(false);
              setRevalidating(true);
            }
          },
        });

        if (seq !== requestSeqRef.current) return;

        const mappedOnline = outcome.cards.map(cachedCardToCatalogCard);
        const setNames: Record<string, { name: string; totalCards: number }> = {};
        for (const item of outcome.cards) {
          if (item.setId && item.setName) {
            const totalPart = item.number.includes('/')
              ? Number(item.number.split('/')[1]) || 150
              : resolveExpansionBySetId(item.setId)?.printedTotal ?? 150;
            setNames[item.setId] = {
              name: item.setName,
              totalCards: totalPart,
            };
          }
        }

        const mergedFinal = mergeUniqueCards(
          forceOnline ? mappedOnline : localVaultMatches,
          forceOnline ? localVaultMatches : mappedOnline
        );
        setResults(mergedFinal);
        setSourceLabel(
          outcome.source === 'tcgdex'
            ? 'TCGdex IT/EN (salvato offline)'
            : outcome.source === 'pokemontcg'
              ? 'Pokémon TCG API (salvato offline)'
              : 'Cache locale offline'
        );

        if (mappedOnline.length > 0) {
          await onCacheDiscoveredCards(mappedOnline, setNames);
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Ricerca online non riuscita.');
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRevalidating(false);
        }
      }
    },
    [isOnline, onCacheDiscoveredCards]
  );

  // Debounce automatico di 400 ms sull'input (TECH_SPEC_SEARCH_DB.md)
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      requestSeqRef.current += 1;
      setResults([]);
      setHasSearched(false);
      setErrorMsg(null);
      setLoading(false);
      setRevalidating(false);
      return;
    }

    if (trimmed.length < 2) return;

    const timer = setTimeout(() => {
      void runSearch(trimmed, false);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, runSearch]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(query, false);
  };

  const handleAddCard = (card: CatalogCard) => {
    onAdjustQty(card, 1);
    onCardAddedFeedback?.(card);
    setAddedFeedback(`Aggiunta "${card.name}" (${card.number}) in ${getSetLabel(card.setId)}!`);
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-2xs space-y-3">
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label="Ricerca ibrida carte Pokémon"
            className="w-full min-h-11 pl-10 pr-3 rounded-2xl border border-slate-200 bg-slate-50 text-sm font-semibold text-pikala-navy focus:bg-white focus:border-pikala-blue focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="min-h-11 px-4 rounded-2xl bg-pikala-blue text-white font-bold text-sm hover:opacity-95 disabled:opacity-50 transition flex-1 sm:flex-none"
          >
            {loading ? 'Cerco...' : 'Cerca'}
          </button>
          {isOnline && (
            <button
              type="button"
              onClick={() => void runSearch(query, true)}
              disabled={loading || !query.trim()}
              title="Forza aggiornamento online (TCGdex / Pokémon TCG API)"
              className="min-h-11 px-3 rounded-2xl bg-slate-100 text-pikala-navy font-bold text-xs inline-flex items-center gap-1.5 hover:bg-slate-200 disabled:opacity-50 transition"
            >
              <Globe className="w-4 h-4 text-pikala-blue" />
              <span className="hidden sm:inline">Aggiorna Online</span>
            </button>
          )}
        </div>
      </form>

      {errorMsg && (
        <p className="text-xs font-semibold text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
          {errorMsg}
        </p>
      )}

      {addedFeedback && (
        <p className="text-xs font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-pikala-green shrink-0" />
          <span>{addedFeedback}</span>
        </p>
      )}

      {hasSearched && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 gap-2">
            <span>
              {results.length} {results.length === 1 ? 'carta trovata' : 'carte trovate'}
              {revalidating ? ' · aggiorno...' : ''}
            </span>
            {sourceLabel && (
              <span className="inline-flex items-center gap-1 text-pikala-blue truncate">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span className="truncate">{sourceLabel}</span>
              </span>
            )}
          </div>

          {results.length === 0 && !loading ? (
            <p className="text-xs text-slate-500 py-2">
              {isOnline
                ? 'Nessuna carta trovata. Prova con il nome Pokémon, il numero (es. 112/195) o il codice promo (es. SWSH100).'
                : 'Nessun risultato nella cache offline. Collegati a Internet o scarica l’espansione nel Profilo.'}
            </p>
          ) : (
            <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100 pr-1">
              {results.map((card) => {
                const owned = vault.myCollection.cards[card.cardId];
                const qty = owned?.qty ?? 0;
                const { marketEur, retailEbayEur } = getCardPriceBreakdown(card);
                return (
                  <li key={card.cardId} className="py-2 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={card.imageSmall}
                        alt={card.name}
                        width={245}
                        height={342}
                        loading="lazy"
                        className="w-10 h-14 object-cover rounded-lg bg-slate-100 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-pikala-navy truncate">
                          {card.name}
                        </p>
                        <p className="text-xs font-semibold text-slate-500 truncate">
                          {card.number} · {getSetLabel(card.setId)}
                        </p>
                        <p className="text-[11px] font-bold text-slate-600 truncate">
                          Medio {formatEur(marketEur)} ·{' '}
                          <span className="text-amber-800">
                            Negozio/eBay ~{formatEur(retailEbayEur)}
                          </span>
                        </p>
                      </div>
                    </div>

                    {onSelectCardCustom ? (
                      <button
                        type="button"
                        onClick={() => onSelectCardCustom(card)}
                        className="min-h-11 px-3.5 rounded-xl bg-pikala-yellow text-pikala-navy font-extrabold text-xs shrink-0"
                      >
                        Seleziona
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => onToggleWishlist(card)}
                            aria-label={`Wishlist ${card.name}`}
                            className={`min-h-11 min-w-11 rounded-xl inline-flex items-center justify-center ${
                              owned?.isWishlist
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            <Heart
                              className={`w-4 h-4 ${owned?.isWishlist ? 'fill-current' : ''}`}
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onAdjustQty(card, -1)}
                            aria-label={`Rimuovi una copia di ${card.name}`}
                            className="min-h-11 min-w-11 rounded-xl bg-slate-100 text-pikala-navy inline-flex items-center justify-center"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAddCard(card)}
                          aria-label={`Aggiungi ${card.name}`}
                          className="min-h-11 px-3 rounded-xl bg-pikala-yellow text-pikala-navy font-black text-xs inline-flex items-center gap-1"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{qty > 0 ? `×${qty}` : 'Aggiungi'}</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

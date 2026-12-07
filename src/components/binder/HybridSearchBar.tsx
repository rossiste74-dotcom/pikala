import { useState, type FormEvent } from 'react';
import { Globe, Heart, Plus, Search, Sparkles } from 'lucide-react';
import { executeHybridSearch } from '../../services/catalogSearch';
import { formatEur, getEffectiveCardPriceEur } from '../../services/pricingEngine';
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
  onSelectCardCustom?: (card: CatalogCard) => void;
  placeholder?: string;
}

export function HybridSearchBar({
  vault,
  isOnline,
  onAdjustQty,
  onToggleWishlist,
  onCacheDiscoveredCards,
  onSelectCardCustom,
  placeholder = 'Cerca Pokémon o numero (es. Pikachu, 025/165)...',
}: HybridSearchBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CatalogCard[]>([]);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const runSearch = async (forceOnline = false) => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setHasSearched(false);
      setErrorMsg(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setHasSearched(true);

    const outcome = await executeHybridSearch(vault, trimmed, {
      isOnline,
      forceOnline,
    });

    setResults(outcome.cards);
    setSourceLabel(
      outcome.source === 'local_cache'
        ? 'Cache locale offline'
        : outcome.source === 'hybrid'
          ? 'Cache locale + Pokémon TCG API'
          : 'Pokémon TCG API (salvato offline)'
    );
    if (outcome.errorMessage) {
      setErrorMsg(outcome.errorMessage);
    }

    if (outcome.discoveredOnlineCards.length > 0) {
      await onCacheDiscoveredCards(outcome.discoveredOnlineCards, outcome.discoveredSetNames);
    }

    setLoading(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(false);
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
              onClick={() => void runSearch(true)}
              disabled={loading || !query.trim()}
              title="Cerca anche online su pokemontcg.io"
              className="min-h-11 px-3 rounded-2xl bg-slate-100 text-pikala-navy font-bold text-xs inline-flex items-center gap-1.5 hover:bg-slate-200 disabled:opacity-50 transition"
            >
              <Globe className="w-4 h-4 text-pikala-blue" />
              <span className="hidden sm:inline">API Online</span>
            </button>
          )}
        </div>
      </form>

      {errorMsg && (
        <p className="text-xs font-semibold text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
          {errorMsg}
        </p>
      )}

      {hasSearched && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>
              {results.length} {results.length === 1 ? 'carta trovata' : 'carte trovate'}
            </span>
            {sourceLabel && (
              <span className="inline-flex items-center gap-1 text-pikala-blue">
                <Sparkles className="w-3 h-3" />
                {sourceLabel}
              </span>
            )}
          </div>

          {results.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              {isOnline
                ? 'Nessuna carta trovata. Prova con il solo nome inglese o numero (es. 025/165).'
                : 'Nessun risultato nella cache offline. Collegati a Internet per cercare nuove espansioni.'}
            </p>
          ) : (
            <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100 pr-1">
              {results.map((card) => {
                const owned = vault.myCollection.cards[card.cardId];
                const qty = owned?.qty ?? 0;
                const { priceEur } = getEffectiveCardPriceEur(card);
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
                        <p className="text-xs font-semibold text-slate-500">
                          {card.number} · <span className="uppercase">{card.setId}</span> ·{' '}
                          {formatEur(priceEur)}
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
                        {qty === 0 && (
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
                        )}
                        <button
                          type="button"
                          onClick={() => onAdjustQty(card, 1)}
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

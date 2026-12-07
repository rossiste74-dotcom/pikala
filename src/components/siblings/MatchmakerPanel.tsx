import { useMemo, useState } from 'react';
import { ArrowLeftRight, Heart, Sparkles } from 'lucide-react';
import { formatEur } from '../../services/pricingEngine';
import { buildTradePreloadFromMatchmaker, computeMatchmaker } from '../../services/siblingSync';
import type { CardEntry, CollectionSnapshot, TradePreloadPayload } from '../../types/vault';

interface MatchmakerPanelProps {
  myCollection: CollectionSnapshot;
  brotherCollection: CollectionSnapshot;
  onSimulateTrade: (payload: TradePreloadPayload) => void;
}

export function MatchmakerPanel({
  myCollection,
  brotherCollection,
  onSimulateTrade,
}: MatchmakerPanelProps) {
  const [selectedMyIds, setSelectedMyIds] = useState<string[]>([]);
  const [selectedBroIds, setSelectedBroIds] = useState<string[]>([]);

  const matchmaker = useMemo(
    () => computeMatchmaker(myCollection, brotherCollection),
    [myCollection, brotherCollection]
  );

  const toggleId = (list: string[], setter: (next: string[]) => void, cardId: string) => {
    setter(list.includes(cardId) ? list.filter((id) => id !== cardId) : [...list, cardId]);
  };

  const handleSimulate = () => {
    const mySelected: CardEntry[] = matchmaker.myDupesForBrother
      .filter((item) => selectedMyIds.includes(item.card.cardId))
      .map((item) => item.card);
    const broSelected: CardEntry[] = matchmaker.brotherDupesForMe
      .filter((item) => selectedBroIds.includes(item.card.cardId))
      .map((item) => item.card);

    onSimulateTrade(buildTradePreloadFromMatchmaker(mySelected, broSelected));
  };

  const brotherName = brotherCollection.profile.name;

  return (
    <div className="space-y-4">
      {(selectedMyIds.length > 0 || selectedBroIds.length > 0) && (
        <div className="sticky top-16 z-10 rounded-2xl bg-pikala-navy text-white p-3 shadow-lg flex items-center justify-between gap-2">
          <p className="text-xs font-bold">
            Selezionate: {selectedMyIds.length} tue ↔ {selectedBroIds.length} di {brotherName}
          </p>
          <button
            type="button"
            onClick={handleSimulate}
            className="min-h-11 px-4 rounded-xl bg-pikala-yellow text-pikala-navy font-extrabold text-xs inline-flex items-center gap-1.5 shrink-0"
          >
            <ArrowLeftRight className="w-4 h-4" />
            Simula Scambio
          </button>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        {/* Lista 1: Doppie tue che mancano a lui */}
        <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
          <h3 className="text-sm font-black text-pikala-navy">
            🎁 Doppie tue che mancano a {brotherName} ({matchmaker.myDupesForBrother.length})
          </h3>
          {matchmaker.myDupesForBrother.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Nessuna tua doppia manca attualmente a {brotherName}.
            </p>
          ) : (
            <ul className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {matchmaker.myDupesForBrother.map((item) => {
                const checked = selectedMyIds.includes(item.card.cardId);
                return (
                  <li key={item.card.cardId}>
                    <button
                      type="button"
                      onClick={() => toggleId(selectedMyIds, setSelectedMyIds, item.card.cardId)}
                      className={`w-full min-h-12 p-2 rounded-2xl border text-left flex items-center gap-2.5 transition ${
                        checked
                          ? 'border-pikala-blue bg-blue-50'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        readOnly
                        className="w-5 h-5 accent-pikala-blue pointer-events-none"
                      />
                      <img
                        src={item.card.imageSmall}
                        alt={item.card.name}
                        width={245}
                        height={342}
                        loading="lazy"
                        className="w-9 h-12 rounded object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-extrabold text-pikala-navy truncate">
                          {item.card.name}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">
                          {item.card.number} · {formatEur(item.priceEur)}
                        </p>
                        {item.inReceiverWishlist && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black text-rose-600">
                            <Heart className="w-3 h-3 fill-current" />
                            Nella Wishlist di {brotherName}!
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Lista 2: Doppie sue che mancano a te */}
        <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
          <h3 className="text-sm font-black text-pikala-navy">
            ✨ Doppie di {brotherName} che mancano a te ({matchmaker.brotherDupesForMe.length})
          </h3>
          {matchmaker.brotherDupesForMe.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              {brotherName} non ha doppie che ti mancano al momento.
            </p>
          ) : (
            <ul className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {matchmaker.brotherDupesForMe.map((item) => {
                const checked = selectedBroIds.includes(item.card.cardId);
                return (
                  <li key={item.card.cardId}>
                    <button
                      type="button"
                      onClick={() => toggleId(selectedBroIds, setSelectedBroIds, item.card.cardId)}
                      className={`w-full min-h-12 p-2 rounded-2xl border text-left flex items-center gap-2.5 transition ${
                        checked
                          ? 'border-pikala-blue bg-blue-50'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        readOnly
                        className="w-5 h-5 accent-pikala-blue pointer-events-none"
                      />
                      <img
                        src={item.card.imageSmall}
                        alt={item.card.name}
                        width={245}
                        height={342}
                        loading="lazy"
                        className="w-9 h-12 rounded object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-extrabold text-pikala-navy truncate">
                          {item.card.name}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">
                          {item.card.number} · {formatEur(item.priceEur)}
                        </p>
                        {item.inReceiverWishlist && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black text-rose-600">
                            <Sparkles className="w-3 h-3" />
                            È nella tua Wishlist!
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

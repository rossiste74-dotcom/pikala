import { useMemo, useState } from 'react';
import { Check, Minus, Plus, Scale, Trash2 } from 'lucide-react';
import { formatEur, getEffectiveCardPriceEur } from '../../services/pricingEngine';
import { calculateTradeFairness } from '../../services/tradeFairness';
import type { CatalogCard, PikalaVault, TradeSlotItem } from '../../types/vault';
import { HybridSearchBar } from '../binder/HybridSearchBar';
import { ModalDialog } from '../ui/ModalDialog';

interface TradeFairnessCalculatorProps {
  vault: PikalaVault;
  isOnline: boolean;
  giveItems: TradeSlotItem[];
  receiveItems: TradeSlotItem[];
  onChangeGiveItems: (items: TradeSlotItem[]) => void;
  onChangeReceiveItems: (items: TradeSlotItem[]) => void;
  onCacheDiscoveredCards: (
    cards: CatalogCard[],
    setNames: Record<string, { name: string; totalCards: number }>
  ) => Promise<void>;
  onConfirmTrade: (give: TradeSlotItem[], receive: TradeSlotItem[]) => void;
}

export function TradeFairnessCalculator({
  vault,
  isOnline,
  giveItems,
  receiveItems,
  onChangeGiveItems,
  onChangeReceiveItems,
  onCacheDiscoveredCards,
  onConfirmTrade,
}: TradeFairnessCalculatorProps) {
  const [pickerTarget, setPickerTarget] = useState<'give' | 'receive' | null>(null);
  const [tradeSuccessBanner, setTradeSuccessBanner] = useState(false);

  const evaluation = useMemo(
    () => calculateTradeFairness(giveItems, receiveItems),
    [giveItems, receiveItems]
  );

  const myDupes = useMemo(
    () =>
      Object.values(vault.myCollection.cards)
        .filter((c) => c.qty >= 2)
        .sort((a, b) => b.qty - a.qty),
    [vault.myCollection.cards]
  );

  const myWishlist = useMemo(
    () => Object.values(vault.myCollection.cards).filter((c) => c.isWishlist),
    [vault.myCollection.cards]
  );

  const addToSide = (side: 'give' | 'receive', card: CatalogCard) => {
    const list = side === 'give' ? giveItems : receiveItems;
    const setter = side === 'give' ? onChangeGiveItems : onChangeReceiveItems;
    const idx = list.findIndex((i) => i.card.cardId === card.cardId);

    if (idx >= 0) {
      const updated = [...list];
      updated[idx] = { ...updated[idx], qty: updated[idx].qty + 1 };
      setter(updated);
    } else {
      setter([...list, { card, qty: 1 }]);
    }
    setTradeSuccessBanner(false);
    setPickerTarget(null);
  };

  const adjustSideQty = (side: 'give' | 'receive', cardId: string, delta: number) => {
    const list = side === 'give' ? giveItems : receiveItems;
    const setter = side === 'give' ? onChangeGiveItems : onChangeReceiveItems;
    const next = list
      .map((item) =>
        item.card.cardId === cardId ? { ...item, qty: item.qty + delta } : item
      )
      .filter((item) => item.qty > 0);
    setter(next);
  };

  const handleApplyTrade = () => {
    if (giveItems.length === 0 && receiveItems.length === 0) return;
    onConfirmTrade(giveItems, receiveItems);
    onChangeGiveItems([]);
    onChangeReceiveItems([]);
    setTradeSuccessBanner(true);
  };

  const lightStyles =
    evaluation.light === 'green'
      ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
      : evaluation.light === 'yellow'
        ? 'bg-amber-50 border-amber-400 text-amber-950'
        : 'bg-rose-50 border-rose-500 text-rose-950';

  const dotColor =
    evaluation.light === 'green'
      ? 'bg-pikala-green'
      : evaluation.light === 'yellow'
        ? 'bg-pikala-amber'
        : 'bg-pikala-red';

  return (
    <div className="space-y-4">
      {/* Semaforo Equità [REQ-09] */}
      <div className={`rounded-3xl border-2 p-4 shadow-xs transition ${lightStyles}`}>
        <div className="flex items-start gap-3">
          <span
            className={`w-6 h-6 rounded-full shrink-0 mt-0.5 ring-4 ring-white shadow ${dotColor}`}
            aria-hidden="true"
          />
          <div className="flex-1 min-w-0 space-y-1">
            <h2 className="text-base font-black">{evaluation.headline}</h2>
            <p className="text-xs sm:text-sm font-semibold opacity-90">{evaluation.advice}</p>
            <div className="flex flex-wrap gap-3 pt-1 text-xs font-extrabold">
              <span>Io do: {formatEur(evaluation.giveTotalEur)}</span>
              <span>Io ricevo: {formatEur(evaluation.receiveTotalEur)}</span>
              <span>Scarto: {evaluation.diffPercent}%</span>
            </div>
            {evaluation.hasEstimatedPrices && (
              <p className="text-[11px] font-semibold opacity-75">
                * Alcune carte usano la stima per rarità (nessun prezzo live salvato).
              </p>
            )}
          </div>
        </div>
      </div>

      {tradeSuccessBanner && (
        <div className="rounded-2xl bg-emerald-100 border border-emerald-300 px-4 py-3 text-xs font-extrabold text-emerald-900 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          Scambio registrato! Il tuo raccoglitore e le doppie sono stati aggiornati.
        </div>
      )}

      {/* Colonne Io Do vs Io Ricevo */}
      <div className="grid sm:grid-cols-2 gap-3">
        {(['give', 'receive'] as const).map((side) => {
          const items = side === 'give' ? giveItems : receiveItems;
          const isGive = side === 'give';
          return (
            <div
              key={side}
              className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-2xs space-y-3 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="text-sm font-black text-pikala-navy">
                    {isGive ? '📤 Io do' : '📥 Io ricevo'}
                  </h3>
                  <span className="text-xs font-extrabold text-pikala-blue">
                    {formatEur(isGive ? evaluation.giveTotalEur : evaluation.receiveTotalEur)}
                  </span>
                </div>

                {items.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-2xl">
                    {isGive
                      ? 'Scegli una carta dalle tue Doppie o cerca.'
                      : 'Scegli cosa ti offrono in cambio.'}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {items.map((item) => {
                      const { priceEur } = getEffectiveCardPriceEur(item.card);
                      return (
                        <li
                          key={item.card.cardId}
                          className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 p-2 border border-slate-100"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={item.card.imageSmall}
                              alt={item.card.name}
                              width={245}
                              height={342}
                              loading="lazy"
                              className="w-9 h-12 rounded-md object-cover shrink-0 bg-slate-200"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-pikala-navy truncate">
                                {item.card.name}
                              </p>
                              <p className="text-[11px] font-semibold text-slate-500">
                                {formatEur(priceEur)} × {item.qty}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => adjustSideQty(side, item.card.cardId, -1)}
                              aria-label={`Rimuovi ${item.card.name}`}
                              className="min-h-11 min-w-11 rounded-xl bg-white border border-slate-200 inline-flex items-center justify-center"
                            >
                              {item.qty === 1 ? (
                                <Trash2 className="w-4 h-4 text-rose-500" />
                              ) : (
                                <Minus className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustSideQty(side, item.card.cardId, 1)}
                              aria-label={`Aggiungi altra copia di ${item.card.name}`}
                              className="min-h-11 min-w-11 rounded-xl bg-pikala-yellow text-pikala-navy inline-flex items-center justify-center"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <button
                type="button"
                onClick={() => setPickerTarget(side)}
                className="w-full min-h-11 rounded-2xl bg-slate-100 hover:bg-slate-200 text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" />
                {isGive ? 'Aggiungi a "Io do"' : 'Aggiungi a "Io ricevo"'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Azione Conferma Scambio */}
      {(giveItems.length > 0 || receiveItems.length > 0) && (
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={() => {
              onChangeGiveItems([]);
              onChangeReceiveItems([]);
            }}
            className="min-h-11 px-4 rounded-2xl bg-white border border-slate-200 text-slate-600 font-bold text-xs"
          >
            Azzera simulazione
          </button>
          <button
            type="button"
            onClick={handleApplyTrade}
            className="flex-1 min-h-12 px-5 rounded-2xl bg-pikala-navy text-pikala-yellow font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow"
          >
            <Scale className="w-4 h-4" />
            Scambio fatto! Aggiorna il Raccoglitore
          </button>
        </div>
      )}

      {/* Modale Selezione Carta per Io Do / Io Ricevo */}
      <ModalDialog
        open={pickerTarget !== null}
        onClose={() => setPickerTarget(null)}
        title={
          pickerTarget === 'give'
            ? 'Scegli una carta da dare'
            : 'Scegli una carta da ricevere'
        }
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <HybridSearchBar
            vault={vault}
            isOnline={isOnline}
            onAdjustQty={() => {}}
            onToggleWishlist={() => {}}
            onCacheDiscoveredCards={onCacheDiscoveredCards}
            onSelectCardCustom={(card) => {
              if (pickerTarget) addToSide(pickerTarget, card);
            }}
            placeholder="Cerca qualsiasi carta per nome o numero..."
          />

          {pickerTarget === 'give' && myDupes.length > 0 && (
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-500 mb-2">
                Suggerite dalle tue Doppie
              </h3>
              <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                {myDupes.map((card) => (
                  <button
                    key={card.cardId}
                    type="button"
                    onClick={() => addToSide('give', card)}
                    className="min-h-11 p-2 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-pikala-yellow/25 text-left flex items-center gap-2"
                  >
                    <img
                      src={card.imageSmall}
                      alt={card.name}
                      width={245}
                      height={342}
                      loading="lazy"
                      className="w-8 h-11 rounded object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold truncate">{card.name}</p>
                      <p className="text-[10px] font-bold text-pikala-blue">
                        {card.qty - 1} doppie · {formatEur(getEffectiveCardPriceEur(card).priceEur)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {pickerTarget === 'receive' && myWishlist.length > 0 && (
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-500 mb-2">
                Dalla tua Wishlist (Cosa Cerco)
              </h3>
              <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                {myWishlist.map((card) => (
                  <button
                    key={card.cardId}
                    type="button"
                    onClick={() => addToSide('receive', card)}
                    className="min-h-11 p-2 rounded-2xl border border-rose-200 bg-rose-50/50 hover:bg-rose-100 text-left flex items-center gap-2"
                  >
                    <img
                      src={card.imageSmall}
                      alt={card.name}
                      width={245}
                      height={342}
                      loading="lazy"
                      className="w-8 h-11 rounded object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold truncate">{card.name}</p>
                      <p className="text-[10px] font-bold text-rose-600">
                        Desiderata · {formatEur(getEffectiveCardPriceEur(card).priceEur)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </ModalDialog>
    </div>
  );
}

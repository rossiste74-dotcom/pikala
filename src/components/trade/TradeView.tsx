import { useEffect, useMemo, useState } from 'react';
import { Heart, Plus, ShieldCheck } from 'lucide-react';
import {
  formatEur,
  getCardPriceBreakdown,
  getEffectiveCardPriceEur,
} from '../../services/pricingEngine';
import type { CatalogCard, PikalaVault, TradePreloadPayload, TradeSlotItem } from '../../types/vault';
import { AntiFakeModal } from './AntiFakeModal';
import { TradeFairnessCalculator } from './TradeFairnessCalculator';

type TradeSubTab = 'simulator' | 'dupes' | 'wishlist';

interface TradeViewProps {
  vault: PikalaVault;
  isOnline: boolean;
  preloadPayload: TradePreloadPayload | null;
  onConsumePreload: () => void;
  onCacheDiscoveredCards: (
    cards: CatalogCard[],
    setNames: Record<string, { name: string; totalCards: number }>
  ) => Promise<void>;
  onConfirmTrade: (give: TradeSlotItem[], receive: TradeSlotItem[]) => void;
}

export function TradeView({
  vault,
  isOnline,
  preloadPayload,
  onConsumePreload,
  onCacheDiscoveredCards,
  onConfirmTrade,
}: TradeViewProps) {
  const [subTab, setSubTab] = useState<TradeSubTab>('simulator');
  const [antiFakeOpen, setAntiFakeOpen] = useState(false);
  const [giveItems, setGiveItems] = useState<TradeSlotItem[]>([]);
  const [receiveItems, setReceiveItems] = useState<TradeSlotItem[]>([]);

  useEffect(() => {
    if (!preloadPayload) return;
    setGiveItems(preloadPayload.give);
    setReceiveItems(preloadPayload.receive);
    setSubTab('simulator');
    onConsumePreload();
  }, [preloadPayload, onConsumePreload]);

  const myDupes = useMemo(
    () =>
      Object.values(vault.myCollection.cards)
        .filter((c) => c.qty >= 2)
        .sort((a, b) => getEffectiveCardPriceEur(b).priceEur - getEffectiveCardPriceEur(a).priceEur),
    [vault.myCollection.cards]
  );

  const myWishlist = useMemo(
    () =>
      Object.values(vault.myCollection.cards)
        .filter((c) => c.isWishlist)
        .sort((a, b) => getEffectiveCardPriceEur(b).priceEur - getEffectiveCardPriceEur(a).priceEur),
    [vault.myCollection.cards]
  );

  const sendCardToSimulator = (side: 'give' | 'receive', card: CatalogCard) => {
    const list = side === 'give' ? giveItems : receiveItems;
    const setter = side === 'give' ? setGiveItems : setReceiveItems;
    if (!list.some((i) => i.card.cardId === card.cardId)) {
      setter([...list, { card, qty: 1 }]);
    }
    setSubTab('simulator');
  };

  return (
    <section className="space-y-4">
      {/* Header Salva-Scambi + Check Carta Vera [REQ-10] */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black text-pikala-navy">Salva-Scambi</h1>
          <p className="text-xs font-semibold text-slate-600">
            Mostra le tue doppie e controlla che lo scambio sia equo prima di accettare.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAntiFakeOpen(true)}
          className="min-h-11 px-4 rounded-2xl bg-pikala-blue text-white font-extrabold text-xs inline-flex items-center justify-center gap-2 shadow-xs shrink-0"
        >
          <ShieldCheck className="w-4 h-4" />
          Check Carta Vera
        </button>
      </div>

      {/* Switch sub-tab [REQ-08] */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setSubTab('simulator')}
          className={`min-h-11 rounded-2xl text-xs font-extrabold px-2 transition ${
            subTab === 'simulator'
              ? 'bg-pikala-navy text-pikala-yellow shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Simulatore
        </button>
        <button
          type="button"
          onClick={() => setSubTab('dupes')}
          className={`min-h-11 rounded-2xl text-xs font-extrabold px-2 transition ${
            subTab === 'dupes'
              ? 'bg-pikala-navy text-pikala-yellow shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Le mie Doppie ({myDupes.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('wishlist')}
          className={`min-h-11 rounded-2xl text-xs font-extrabold px-2 transition ${
            subTab === 'wishlist'
              ? 'bg-pikala-navy text-pikala-yellow shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Cosa Cerco ({myWishlist.length})
        </button>
      </div>

      {subTab === 'simulator' && (
        <TradeFairnessCalculator
          vault={vault}
          isOnline={isOnline}
          giveItems={giveItems}
          receiveItems={receiveItems}
          onChangeGiveItems={setGiveItems}
          onChangeReceiveItems={setReceiveItems}
          onCacheDiscoveredCards={onCacheDiscoveredCards}
          onConfirmTrade={onConfirmTrade}
        />
      )}

      {subTab === 'dupes' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs">
          {myDupes.length === 0 ? (
            <p className="text-sm font-semibold text-slate-500 text-center py-6">
              Non hai ancora doppie! Quando avrai 2 o più copie di una carta apparirà qui in
              automatico.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {myDupes.map((card) => {
                const { marketEur, retailEbayEur } = getCardPriceBreakdown(card);
                return (
                  <li key={card.cardId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={card.imageSmall}
                        alt={card.name}
                        width={245}
                        height={342}
                        loading="lazy"
                        className="w-11 h-15 rounded-lg object-cover bg-slate-100 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-pikala-navy truncate">
                          {card.name}
                        </p>
                        <p className="text-xs font-semibold text-slate-500">
                          {card.number} ·{' '}
                          <span className="text-pikala-blue font-extrabold">
                            {card.qty - 1} {card.qty - 1 === 1 ? 'doppia' : 'doppie'}
                          </span>
                        </p>
                        <p className="text-[11px] font-bold text-slate-600">
                          Medio {formatEur(marketEur)} ·{' '}
                          <span className="text-amber-800">
                            Negozio/eBay ~{formatEur(retailEbayEur)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => sendCardToSimulator('give', card)}
                      className="min-h-11 px-3.5 rounded-xl bg-pikala-yellow text-pikala-navy font-extrabold text-xs inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      Offri
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {subTab === 'wishlist' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs">
          {myWishlist.length === 0 ? (
            <p className="text-sm font-semibold text-slate-500 text-center py-6">
              La tua lista "Cosa Cerco" è vuota. Tocca il cuore sulle carte mancanti nel
              Raccoglitore!
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {myWishlist.map((card) => {
                const { marketEur, retailEbayEur } = getCardPriceBreakdown(card);
                return (
                  <li key={card.cardId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={card.imageSmall}
                        alt={card.name}
                        width={245}
                        height={342}
                        loading="lazy"
                        className="w-11 h-15 rounded-lg object-cover bg-slate-100 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-pikala-navy truncate flex items-center gap-1.5">
                          <Heart className="w-3.5 h-3.5 text-rose-500 fill-current shrink-0" />
                          <span className="truncate">{card.name}</span>
                        </p>
                        <p className="text-xs font-semibold text-slate-500">
                          {card.number} · {card.rarity}
                        </p>
                        <p className="text-[11px] font-bold text-slate-600">
                          Medio {formatEur(marketEur)} ·{' '}
                          <span className="text-amber-800">
                            Negozio/eBay ~{formatEur(retailEbayEur)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => sendCardToSimulator('receive', card)}
                      className="min-h-11 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-pikala-navy font-extrabold text-xs inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      Simula
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <AntiFakeModal open={antiFakeOpen} onClose={() => setAntiFakeOpen(false)} />
    </section>
  );
}

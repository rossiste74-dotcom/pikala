import { Heart, Minus, Plus } from 'lucide-react';
import { formatEur, getCardPriceBreakdown } from '../../services/pricingEngine';
import type { CatalogCard } from '../../types/vault';

interface CardSlotProps {
  card: CatalogCard;
  qty: number;
  isWishlist: boolean;
  slotIndex: number; // 0..8 nella pagina 3x3
  onAdjustQty: (card: CatalogCard, delta: number) => void;
  onToggleWishlist: (card: CatalogCard) => void;
  onInspectCard: (card: CatalogCard) => void;
}

export function CardSlot({
  card,
  qty,
  isWishlist,
  slotIndex,
  onAdjustQty,
  onToggleWishlist,
  onInspectCard,
}: CardSlotProps) {
  const isOwned = qty >= 1;
  const isDupe = qty >= 2;
  const { marketEur, retailEbayEur, isEstimate } = getCardPriceBreakdown(card);

  return (
    <article
      className={`rounded-2xl border p-2 flex flex-col justify-between transition shadow-xs ${
        isOwned
          ? 'bg-white border-pikala-blue/25'
          : 'bg-slate-100/80 border-slate-200'
      }`}
    >
      <div className="relative">
        <button
          type="button"
          onClick={() => onInspectCard(card)}
          className="block w-full rounded-xl overflow-hidden bg-slate-200 focus:outline-2 focus:outline-pikala-blue"
          aria-label={`Dettagli ${card.name} (${card.number})`}
        >
          <img
            src={card.imageSmall}
            alt={`${card.name} ${card.number}`}
            width={245}
            height={342}
            fetchPriority={slotIndex < 2 ? 'high' : undefined}
            className={`w-full aspect-[5/7] object-cover transition duration-300 ${
              isOwned ? 'grayscale-0 opacity-100' : 'grayscale opacity-45'
            }`}
          />
        </button>

        {/* Badge Doppia [REQ-03] */}
        {isDupe && (
          <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-pikala-yellow text-pikala-navy text-[10px] font-black shadow border border-pikala-navy/15">
            Doppia ×{qty - 1}
          </span>
        )}

        {/* Badge Quantità o Toggle Wishlist [REQ-04] */}
        {isOwned ? (
          <span className="absolute top-1.5 right-1.5 min-w-6 h-6 px-1.5 rounded-full bg-pikala-navy text-white text-xs font-extrabold inline-flex items-center justify-center shadow">
            {qty}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onToggleWishlist(card)}
            aria-pressed={isWishlist}
            aria-label={
              isWishlist
                ? `Rimuovi ${card.name} dalla Wishlist`
                : `Aggiungi ${card.name} alla Wishlist`
            }
            className={`absolute top-1 right-1 min-h-11 min-w-11 rounded-full inline-flex items-center justify-center shadow-sm transition ${
              isWishlist
                ? 'bg-rose-500 text-white'
                : 'bg-white/90 text-slate-500 hover:text-rose-500'
            }`}
          >
            <Heart className={`w-5 h-5 ${isWishlist ? 'fill-current' : ''}`} />
          </button>
        )}
      </div>

      <div className="mt-1.5 px-0.5 space-y-0.5">
        <p className="text-xs font-extrabold text-pikala-navy truncate">{card.name}</p>
        <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 gap-1">
          <span className="tabular-nums truncate">{card.number}</span>
          <span
            className="tabular-nums shrink-0"
            title={isEstimate ? 'Prezzo medio (stima rarità)' : 'Prezzo medio Cardmarket'}
          >
            {isEstimate ? '~' : ''}
            {formatEur(marketEur)}
          </span>
        </div>
        <div
          className="flex items-center justify-between text-[9px] font-bold text-amber-800 gap-1"
          title="Stima prezzo vendita negozio / eBay"
        >
          <span className="truncate">Negozio/eBay</span>
          <span className="tabular-nums shrink-0">~{formatEur(retailEbayEur)}</span>
        </div>
      </div>

      {/* Controlli grandi >= 44x44px [REQ-03] */}
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onAdjustQty(card, -1)}
          disabled={qty === 0}
          aria-label={`Rimuovi una copia di ${card.name}`}
          className="min-h-11 rounded-xl bg-slate-100 text-pikala-navy font-black inline-flex items-center justify-center hover:bg-slate-200 disabled:opacity-35 transition"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onAdjustQty(card, 1)}
          aria-label={`Aggiungi una copia di ${card.name}`}
          className="min-h-11 rounded-xl bg-pikala-yellow text-pikala-navy font-black inline-flex items-center justify-center hover:bg-pikala-yellow-dark active:scale-95 transition shadow-xs"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </article>
  );
}

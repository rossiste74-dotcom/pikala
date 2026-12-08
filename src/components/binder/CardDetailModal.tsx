import { ExternalLink, Heart, Minus, Plus } from 'lucide-react';
import { getRarityMetadata } from '../../data/rarityFallbackPrices';
import {
  buildEbaySoldSearchUrl,
  formatEur,
  getCardPriceBreakdown,
} from '../../services/pricingEngine';
import type { CardEntry, CatalogCard } from '../../types/vault';
import { ModalDialog } from '../ui/ModalDialog';

interface CardDetailModalProps {
  card: CatalogCard | null;
  entry?: CardEntry;
  onClose: () => void;
  onAdjustQty: (card: CatalogCard, delta: number) => void;
  onToggleWishlist: (card: CatalogCard) => void;
}

export function CardDetailModal({
  card,
  entry,
  onClose,
  onAdjustQty,
  onToggleWishlist,
}: CardDetailModalProps) {
  if (!card) {
    return (
      <ModalDialog open={false} onClose={onClose} title="Dettaglio Carta">
        <div />
      </ModalDialog>
    );
  }

  const qty = entry?.qty ?? 0;
  const isWishlist = Boolean(entry?.isWishlist);
  const { marketEur, retailEbayEur, retailMinEur, retailMaxEur, isEstimate } =
    getCardPriceBreakdown(card);
  const rarityInfo = getRarityMetadata(card.rarity);
  const ebaySoldUrl = buildEbaySoldSearchUrl(card);

  return (
    <ModalDialog open={Boolean(card)} onClose={onClose} title={card.name} maxWidthClass="max-w-md">
      <div className="space-y-4">
        <div className="flex gap-4 items-start">
          <img
            src={card.imageSmall}
            alt={card.name}
            width={245}
            height={342}
            className={`w-32 rounded-xl shadow-md shrink-0 ${
              qty > 0 ? '' : 'grayscale opacity-65'
            }`}
          />
          <div className="space-y-2 text-sm flex-1 min-w-0">
            <p className="font-extrabold text-base text-pikala-navy">{card.name}</p>
            <p className="text-slate-600 font-semibold">
              Numero: <span className="text-pikala-navy font-bold">{card.number}</span>
            </p>
            <p className="text-slate-600 font-semibold">
              Set: <span className="uppercase font-bold text-pikala-blue">{card.setId}</span>
            </p>
            <p className="text-slate-600 font-semibold">
              Rarità: <span className="font-bold text-pikala-navy">{rarityInfo.labelIt}</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-100 p-2.5">
                <p className="text-[11px] text-slate-500 font-bold leading-tight">
                  {isEstimate ? 'Prezzo medio (stima)' : 'Prezzo medio'}
                </p>
                <p className="text-base font-black text-pikala-navy mt-0.5">
                  {formatEur(marketEur)}
                </p>
                <p className="text-[10px] font-semibold text-slate-500">
                  {isEstimate ? 'Per rarità' : 'Cardmarket'}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-2.5">
                <p className="text-[11px] text-amber-900 font-bold leading-tight">
                  Negozio / eBay
                </p>
                <p className="text-base font-black text-amber-950 mt-0.5">
                  ~{formatEur(retailEbayEur)}
                </p>
                <p className="text-[10px] font-semibold text-amber-800 tabular-nums">
                  {formatEur(retailMinEur)} – {formatEur(retailMaxEur)}
                </p>
              </div>
            </div>
            <a
              href={ebaySoldUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-pikala-blue hover:underline"
            >
              <ExternalLink className="w-3 h-3" />
              Controlla venduti reali su eBay
            </a>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAdjustQty(card, -1)}
              disabled={qty === 0}
              aria-label="Diminuisci quantità"
              className="min-h-11 min-w-11 rounded-xl bg-slate-100 text-pikala-navy inline-flex items-center justify-center disabled:opacity-40"
            >
              <Minus className="w-5 h-5" />
            </button>
            <span className="min-w-12 text-center font-black text-lg tabular-nums">{qty}</span>
            <button
              type="button"
              onClick={() => onAdjustQty(card, 1)}
              aria-label="Aumenta quantità"
              className="min-h-11 min-w-11 rounded-xl bg-pikala-yellow text-pikala-navy inline-flex items-center justify-center shadow-xs"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          {qty === 0 ? (
            <button
              type="button"
              onClick={() => onToggleWishlist(card)}
              className={`min-h-11 px-4 rounded-xl font-bold text-sm inline-flex items-center gap-2 ${
                isWishlist
                  ? 'bg-rose-500 text-white'
                  : 'bg-rose-50 text-rose-600 border border-rose-200'
              }`}
            >
              <Heart className={`w-4 h-4 ${isWishlist ? 'fill-current' : ''}`} />
              {isWishlist ? 'In Wishlist' : 'Desiderata'}
            </button>
          ) : qty >= 2 ? (
            <span className="px-3 py-1.5 rounded-xl bg-pikala-yellow text-pikala-navy text-xs font-black">
              Doppia disponibile per scambi!
            </span>
          ) : (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-bold">
              Nel raccoglitore
            </span>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}

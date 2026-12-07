import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CardEntry, CatalogCard } from '../../types/vault';
import { CardSlot } from './CardSlot';

interface BinderGrid3x3Props {
  cards: CatalogCard[];
  ownedMap: Record<string, CardEntry>;
  page: number;
  onPageChange: (nextPage: number) => void;
  onAdjustQty: (card: CatalogCard, delta: number) => void;
  onToggleWishlist: (card: CatalogCard) => void;
  onInspectCard: (card: CatalogCard) => void;
}

const CARDS_PER_PAGE = 9;

export function BinderGrid3x3({
  cards,
  ownedMap,
  page,
  onPageChange,
  onAdjustQty,
  onToggleWishlist,
  onInspectCard,
}: BinderGrid3x3Props) {
  const totalPages = Math.max(1, Math.ceil(cards.length / CARDS_PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * CARDS_PER_PAGE;
  const pageCards = cards.slice(startIdx, startIdx + CARDS_PER_PAGE);

  if (cards.length === 0) {
    return (
      <div className="rounded-3xl border-2 border-dashed border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-bold text-slate-600">
          Nessuna carta corrisponde a questo filtro in questa espansione.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Controlli Pagina Raccoglitore */}
      <div className="flex items-center justify-between bg-white rounded-2xl px-3 py-2 border border-slate-200 shadow-2xs">
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          aria-label="Pagina precedente del raccoglitore"
          className="min-h-11 min-w-11 rounded-xl bg-slate-100 text-pikala-navy inline-flex items-center justify-center disabled:opacity-35 hover:bg-slate-200 transition"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="text-center">
          <p className="text-xs font-extrabold uppercase tracking-wide text-pikala-blue">
            Foglio Raccoglitore 3×3
          </p>
          <p className="text-sm font-black text-pikala-navy tabular-nums">
            Pagina {safePage} di {totalPages}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          aria-label="Pagina successiva del raccoglitore"
          className="min-h-11 min-w-11 rounded-xl bg-slate-100 text-pikala-navy inline-flex items-center justify-center disabled:opacity-35 hover:bg-slate-200 transition"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Griglia 3x3 fissa su 3 colonne come le pagine fisiche del raccoglitore */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 bg-slate-200/70 p-2 sm:p-3 rounded-3xl border border-slate-300/70 shadow-inner">
        {pageCards.map((card, idx) => {
          const entry = ownedMap[card.cardId];
          return (
            <CardSlot
              key={card.cardId}
              card={card}
              qty={entry?.qty ?? 0}
              isWishlist={Boolean(entry?.isWishlist)}
              slotIndex={idx}
              onAdjustQty={onAdjustQty}
              onToggleWishlist={onToggleWishlist}
              onInspectCard={onInspectCard}
            />
          );
        })}
      </div>
    </div>
  );
}

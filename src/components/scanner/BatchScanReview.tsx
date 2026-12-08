import { useState } from 'react';
import { Check, Edit3, Plus, Trash2 } from 'lucide-react';
import { resolveExpansionBySetId } from '../../data/expansionCatalog';
import type { CatalogCard, PikalaVault } from '../../types/vault';
import { HybridSearchBar } from '../binder/HybridSearchBar';
import { ModalDialog } from '../ui/ModalDialog';

export interface ScannedReviewItem {
  id: string;
  slotLabel: string;
  thumbnailDataUrl: string;
  detectedTextHint: string;
  matchedCard: CatalogCard | null;
  confidence: 'high' | 'medium' | 'low';
  selected: boolean;
  quantity?: number;
}

interface BatchScanReviewProps {
  open: boolean;
  items: ScannedReviewItem[];
  vault: PikalaVault;
  isOnline: boolean;
  onClose: () => void;
  onChangeItems: (next: ScannedReviewItem[]) => void;
  onCacheDiscoveredCards: (
    cards: CatalogCard[],
    setNames: Record<string, { name: string; totalCards: number }>
  ) => Promise<void>;
  onConfirmAddCards: (cards: CatalogCard[]) => void;
}

export function BatchScanReview({
  open,
  items,
  vault,
  isOnline,
  onClose,
  onChangeItems,
  onCacheDiscoveredCards,
  onConfirmAddCards,
}: BatchScanReviewProps) {
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  const readyCards = items.filter((item) => item.selected && item.matchedCard !== null);
  const totalCopiesReady = readyCards.reduce((sum, item) => sum + (item.quantity ?? 1), 0);
  const newMatchedCount = items.filter(
    (item) =>
      item.matchedCard !== null &&
      (vault.myCollection.cards[item.matchedCard.cardId]?.qty ?? 0) === 0
  ).length;
  const ownedMatchedCount = items.filter(
    (item) =>
      item.matchedCard !== null &&
      (vault.myCollection.cards[item.matchedCard.cardId]?.qty ?? 0) >= 1
  ).length;

  const selectOnlyNewCards = () => {
    onChangeItems(
      items.map((item) => {
        if (!item.matchedCard) return { ...item, selected: false };
        const isNew = (vault.myCollection.cards[item.matchedCard.cardId]?.qty ?? 0) === 0;
        return { ...item, selected: isNew };
      })
    );
  };

  const selectAllMatchedCards = () => {
    onChangeItems(
      items.map((item) => ({
        ...item,
        selected: item.matchedCard !== null,
      }))
    );
  };

  const toggleItemSelection = (id: string) => {
    onChangeItems(
      items.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item))
    );
  };

  const ignoreItem = (id: string) => {
    onChangeItems(items.filter((item) => item.id !== id));
    if (editingItemId === id) setEditingItemId(null);
  };

  const assignCorrectedCard = (id: string, card: CatalogCard) => {
    onChangeItems(
      items.map((item) =>
        item.id === id
          ? { ...item, matchedCard: card, confidence: 'high', selected: true }
          : item
      )
    );
    setEditingItemId(null);
  };

  const handleBatchSubmit = () => {
    const cards: CatalogCard[] = [];
    for (const item of readyCards) {
      if (!item.matchedCard) continue;
      const copies = Math.max(1, item.quantity ?? 1);
      for (let i = 0; i < copies; i++) {
        cards.push(item.matchedCard);
      }
    }
    if (cards.length === 0) return;
    onConfirmAddCards(cards);
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Revisione Batch (${items.length} rilevate)`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        <p className="text-xs font-semibold text-slate-600">
          Controlla le carte riconosciute prima di aggiungerle al raccoglitore. Puoi correggere
          un abbinamento o ignorare eventuali slot vuoti.
        </p>

        {ownedMatchedCount > 0 && newMatchedCount > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={selectOnlyNewCards}
              className="min-h-9 px-3 rounded-xl bg-emerald-100 text-emerald-800 font-extrabold text-xs"
            >
              Seleziona solo nuove ({newMatchedCount})
            </button>
            <button
              type="button"
              onClick={selectAllMatchedCards}
              className="min-h-9 px-3 rounded-xl bg-slate-100 text-pikala-navy font-extrabold text-xs"
            >
              Seleziona tutte ({newMatchedCount + ownedMatchedCount})
            </button>
          </div>
        )}

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-sm font-bold text-slate-500">
            Nessuna carta rimasta nella lista di revisione.
          </div>
        ) : (
          <ul className="space-y-3 max-h-[55dvh] overflow-y-auto pr-1">
            {items.map((item) => {
              const isEditing = editingItemId === item.id;
              return (
                <li
                  key={item.id}
                  className={`rounded-2xl border p-3 space-y-2.5 transition ${
                    item.selected
                      ? 'bg-white border-pikala-blue/35 shadow-2xs'
                      : 'bg-slate-50 border-slate-200 opacity-70'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <label className="min-h-11 min-w-11 inline-flex items-center justify-center shrink-0">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        disabled={!item.matchedCard}
                        onChange={() => toggleItemSelection(item.id)}
                        aria-label={`Seleziona ${item.slotLabel}`}
                        className="w-5 h-5 accent-pikala-blue"
                      />
                    </label>

                    {item.thumbnailDataUrl && (
                      <img
                        src={item.thumbnailDataUrl}
                        alt={`Ritaglio ${item.slotLabel}`}
                        className="w-12 h-16 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                      />
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {item.slotLabel}
                        </span>
                        {(item.quantity ?? 1) > 1 && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-100 text-pikala-blue">
                            ×{item.quantity}
                          </span>
                        )}
                        {item.matchedCard ? (
                          <>
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                                item.confidence === 'high'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {item.confidence === 'high' ? 'Match Sicuro' : 'Da verificare'}
                            </span>
                            {(vault.myCollection.cards[item.matchedCard.cardId]?.qty ?? 0) === 0 ? (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Nuova
                              </span>
                            ) : (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-50 text-pikala-blue border border-blue-200">
                                Già nel raccoglitore ×
                                {vault.myCollection.cards[item.matchedCard.cardId]?.qty}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                            Non abbinata
                          </span>
                        )}
                      </div>

                      {item.matchedCard ? (
                        <div className="mt-1 flex items-center gap-2">
                          <img
                            src={item.matchedCard.imageSmall}
                            alt={item.matchedCard.name}
                            width={245}
                            height={342}
                            loading="lazy"
                            className="w-7 h-10 rounded object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-black text-pikala-navy truncate">
                              {item.matchedCard.name}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500 truncate">
                              {item.matchedCard.number} ·{' '}
                              {vault.cachedSets[item.matchedCard.setId]?.name ??
                                resolveExpansionBySetId(item.matchedCard.setId)?.name ??
                                item.matchedCard.setId.toUpperCase()}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs font-bold text-slate-600 mt-1">
                          {item.thumbnailDataUrl ? 'OCR' : 'JSON'}:{' '}
                          {item.detectedTextHint || 'testo non chiaro'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingItemId(isEditing ? null : item.id)}
                      className="flex-1 min-h-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {isEditing ? 'Chiudi ricerca' : 'Correggi / Cerca'}
                    </button>
                    <button
                      type="button"
                      onClick={() => ignoreItem(item.id)}
                      className="min-h-11 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold text-xs inline-flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Ignora
                    </button>
                  </div>

                  {isEditing && (
                    <div className="pt-1">
                      <HybridSearchBar
                        vault={vault}
                        isOnline={isOnline}
                        onAdjustQty={() => {}}
                        onToggleWishlist={() => {}}
                        onCacheDiscoveredCards={onCacheDiscoveredCards}
                        onSelectCardCustom={(card) => assignCorrectedCard(item.id, card)}
                        placeholder="Cerca la carta corretta..."
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 rounded-2xl bg-slate-100 text-slate-700 font-bold text-xs"
          >
            Annulla
          </button>
          <button
            type="button"
            disabled={readyCards.length === 0}
            onClick={handleBatchSubmit}
            className="flex-1 min-h-12 px-5 rounded-2xl bg-pikala-yellow text-pikala-navy font-black text-sm inline-flex items-center justify-center gap-2 shadow disabled:opacity-45"
          >
            {readyCards.length > 0 ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            Aggiungi {totalCopiesReady} {totalCopiesReady === 1 ? 'carta' : 'carte'} al
            Raccoglitore
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

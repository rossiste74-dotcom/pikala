import { useMemo } from 'react';
import { Award, Layers, Users } from 'lucide-react';
import { formatEur } from '../../services/pricingEngine';
import { computeTeamVaultStats } from '../../services/siblingSync';
import type { CachedSetData, CollectionSnapshot } from '../../types/vault';
import { ProgressBar } from '../ui/ProgressBar';

interface TeamVaultPanelProps {
  myCollection: CollectionSnapshot;
  brotherCollection: CollectionSnapshot;
  cachedSets: Record<string, CachedSetData>;
}

export function TeamVaultPanel({
  myCollection,
  brotherCollection,
  cachedSets,
}: TeamVaultPanelProps) {
  const stats = useMemo(
    () => computeTeamVaultStats(myCollection, brotherCollection, cachedSets),
    [myCollection, brotherCollection, cachedSets]
  );

  return (
    <div className="space-y-4">
      {/* KPI Famiglia */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Carte Uniche Unite</p>
          <p className="text-2xl font-black text-pikala-navy tabular-nums">
            {stats.uniqueCombinedCardsCount}
          </p>
          <p className="text-[11px] font-semibold text-slate-500">
            {stats.totalPhysicalCopiesCount} copie fisiche totali
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Valore Team Vault</p>
          <p className="text-2xl font-black text-pikala-green tabular-nums">
            {formatEur(stats.combinedTotalValueEur)}
          </p>
          <p className="text-[11px] font-semibold text-slate-500">
            Uniche: {formatEur(stats.combinedUniqueValueEur)}
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-2xs col-span-2 sm:col-span-1">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Doppie di Famiglia</p>
          <p className="text-2xl font-black text-pikala-blue tabular-nums">
            {stats.familyDuplicates.length}
          </p>
          <p className="text-[11px] font-semibold text-slate-500">
            Scambiabili tenendo 1 copia a testa
          </p>
        </div>
      </div>

      {/* Completamento Set Combinato */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <h3 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-pikala-blue" />
          Completamento Set Unito
        </h3>
        <div className="space-y-3">
          {stats.setProgressList.map((setProg) => (
            <ProgressBar
              key={setProg.setId}
              label={setProg.setName}
              owned={setProg.ownedUniqueCount}
              total={setProg.totalCards}
            />
          ))}
        </div>
      </div>

      {/* Top 10 Carte di Famiglia */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <h3 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
          <Award className="w-4 h-4 text-pikala-yellow-dark" />
          Top 10 Carte di Famiglia
        </h3>
        {stats.top10FamilyCards.length === 0 ? (
          <p className="text-xs text-slate-500">Nessuna carta ancora registrata nelle due collezioni.</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {stats.top10FamilyCards.map((item, idx) => (
              <li key={item.card.cardId} className="py-2 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-pikala-yellow text-pikala-navy text-xs font-black inline-flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <img
                    src={item.card.imageSmall}
                    alt={item.card.name}
                    width={245}
                    height={342}
                    loading="lazy"
                    className="w-9 h-12 rounded object-cover shrink-0 bg-slate-100"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-pikala-navy truncate">
                      {item.card.name}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500">
                      Tu: {item.myQty} · {brotherCollection.profile.name}: {item.brotherQty}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-black text-pikala-navy shrink-0">
                  {formatEur(item.priceEur)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Doppie di Famiglia (>= 3 copie totali) */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <h3 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
          <Users className="w-4 h-4 text-pikala-green" />
          Doppie di Famiglia (3+ copie totali)
        </h3>
        {stats.familyDuplicates.length === 0 ? (
          <p className="text-xs text-slate-500">
            Nessuna carta raggiunge almeno 3 copie sommate tra voi due.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {stats.familyDuplicates.map((dup) => (
              <li key={dup.card.cardId} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-pikala-navy truncate">
                    {dup.card.name} ({dup.card.number})
                  </p>
                  <p className="text-[11px] font-semibold text-slate-500">
                    Totali in casa: {dup.totalQty} (Tu {dup.myQty} + {brotherCollection.profile.name}{' '}
                    {dup.brotherQty})
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-emerald-100 text-emerald-900 text-[11px] font-black shrink-0">
                  {dup.externalTradableQty} extra fuori
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

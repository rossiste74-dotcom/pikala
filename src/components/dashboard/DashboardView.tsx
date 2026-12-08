import { useMemo } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Coins,
  Heart,
  Layers,
  Repeat2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { computeCollectionStats } from '../../services/collectionStats';
import { formatEur } from '../../services/pricingEngine';
import type { PikalaVault } from '../../types/vault';

interface DashboardViewProps {
  vault: PikalaVault;
  onOpenSetInBinder: (setId: string) => void;
}

const RARITY_BAR_COLORS = [
  'bg-pikala-blue',
  'bg-amber-500',
  'bg-emerald-500',
  'bg-purple-500',
  'bg-rose-500',
  'bg-cyan-500',
  'bg-slate-500',
];

export function DashboardView({ vault, onOpenSetInBinder }: DashboardViewProps) {
  const stats = useMemo(() => computeCollectionStats(vault), [vault]);

  return (
    <section className="space-y-4">
      {/* Hero Valore Collezione */}
      <div className="rounded-3xl bg-gradient-to-br from-pikala-navy via-[#243775] to-pikala-blue text-white p-4 sm:p-5 shadow-md space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-2xl bg-pikala-yellow text-pikala-navy inline-flex items-center justify-center shadow-xs">
              <BarChart3 className="w-5 h-5" />
            </span>
            <div>
              <h1 className="text-base sm:text-lg font-black leading-tight">
                Dashboard Collezione
              </h1>
              <p className="text-[11px] font-semibold text-white/75">
                Valore economico, completamento set e rarità
              </p>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-extrabold tabular-nums">
            {stats.totalCopiesCount} {stats.totalCopiesCount === 1 ? 'carta' : 'carte'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 p-3">
            <p className="text-[11px] font-bold text-white/80 flex items-center gap-1">
              <Coins className="w-3.5 h-3.5 text-pikala-yellow" />
              Valore Medio
            </p>
            <p className="text-xl sm:text-2xl font-black text-white tabular-nums mt-0.5">
              {formatEur(stats.totalMarketValueEur)}
            </p>
            <p className="text-[10px] font-semibold text-white/70 mt-0.5">
              Uniche: {formatEur(stats.uniqueMarketValueEur)}
            </p>
          </div>

          <div className="rounded-2xl bg-pikala-yellow/20 backdrop-blur-xs border border-pikala-yellow/40 p-3">
            <p className="text-[11px] font-bold text-pikala-yellow flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              Negozio / eBay
            </p>
            <p className="text-xl sm:text-2xl font-black text-pikala-yellow tabular-nums mt-0.5">
              ~{formatEur(stats.totalRetailEbayEur)}
            </p>
            <p className="text-[10px] font-semibold text-white/80 tabular-nums mt-0.5">
              {formatEur(stats.totalRetailMinEur)} – {formatEur(stats.totalRetailMaxEur)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15 text-[11px] font-semibold text-white/85">
          <span>
            Prezzo medio/carta:{' '}
            <strong className="text-white tabular-nums">{formatEur(stats.avgCardMarketEur)}</strong>
          </span>
          <span>
            Espansioni attive:{' '}
            <strong className="text-pikala-yellow tabular-nums">{stats.activeSetsCount}</strong>
            {stats.completedSetsCount > 0 && ` (${stats.completedSetsCount} al 100%)`}
          </span>
        </div>
      </div>

      {/* Griglia KPI 2x2 */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-extrabold text-slate-500 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-pikala-blue" />
            Completamento Set
          </p>
          <p className="text-2xl font-black text-pikala-navy tabular-nums mt-1">
            {stats.overallCompletionPercent}%
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
            {stats.uniqueOwnedCount} carte uniche possedute
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-extrabold text-slate-500 flex items-center gap-1.5">
            <Repeat2 className="w-3.5 h-3.5 text-amber-600" />
            Doppie Scambiabili
          </p>
          <p className="text-2xl font-black text-pikala-navy tabular-nums mt-1">
            {stats.dupesCopiesCount}
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5 truncate">
            {formatEur(stats.dupesMarketValueEur)} ·{' '}
            <span className="text-amber-800">~{formatEur(stats.dupesRetailEbayEur)}</span>
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-extrabold text-slate-500 flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5 text-rose-500" />
            Wishlist (Cosa Cerco)
          </p>
          <p className="text-2xl font-black text-pikala-navy tabular-nums mt-1">
            {stats.wishlistCount}
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
            Budget stimato: {formatEur(stats.wishlistMarketCostEur)}
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-extrabold text-slate-500 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-emerald-600" />
            Carta Più Preziosa
          </p>
          {stats.topCards[0] ? (
            <>
              <p className="text-lg font-black text-pikala-navy tabular-nums mt-1 truncate">
                {formatEur(stats.topCards[0].marketEur)}
              </p>
              <p className="text-[11px] font-semibold text-slate-500 mt-0.5 truncate">
                {stats.topCards[0].entry.name}
              </p>
            </>
          ) : (
            <p className="text-xs font-semibold text-slate-400 mt-2">Nessuna carta ancora</p>
          )}
        </div>
      </div>

      {/* Top 10 Carte Più Preziose (altezza compatta da ~5 righe, scorrevole verticale) */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-500" />
            Top 10 Carte Più Preziose
          </h2>
          {stats.topCards.length > 5 && (
            <span className="text-[11px] font-bold text-slate-500">Scorri ↓</span>
          )}
        </div>

        {stats.topCards.length === 0 ? (
          <p className="text-xs font-semibold text-slate-500 py-3 text-center">
            Appena aggiungi carte al raccoglitore appariranno qui le tue carte di maggior valore!
          </p>
        ) : (
          <ul className="max-h-[21rem] overflow-y-auto divide-y divide-slate-100 pr-1">
            {stats.topCards.map((item, idx) => (
              <li key={item.entry.cardId} className="py-2.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-black inline-flex items-center justify-center shrink-0 ${
                      idx === 0
                        ? 'bg-pikala-yellow text-pikala-navy'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <img
                    src={item.entry.imageSmall}
                    alt={item.entry.name}
                    width={245}
                    height={342}
                    loading="lazy"
                    className="w-9 h-12 rounded-lg object-cover bg-slate-100 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-pikala-navy truncate">
                      {item.entry.name}{' '}
                      {item.entry.qty > 1 && (
                        <span className="text-pikala-blue">×{item.entry.qty}</span>
                      )}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 truncate">
                      {item.entry.number} · {item.setName}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-black text-pikala-navy tabular-nums">
                    {formatEur(item.marketEur)}
                  </p>
                  <p className="text-[10px] font-bold text-amber-800 tabular-nums">
                    eBay ~{formatEur(item.retailEbayEur)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Avanzamento Collezioni / Espansioni (%) con scroll verticale */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-pikala-blue" />
            Completamento Espansioni (%)
          </h2>
          <span className="text-[11px] font-bold text-slate-500">
            Tocca per aprire
          </span>
        </div>

        {stats.setStats.length === 0 ? (
          <p className="text-xs font-semibold text-slate-500 py-3 text-center">
            Aggiungi carte o scarica un’espansione per vedere le percentuali di completamento.
          </p>
        ) : (
          <ul className="max-h-[21rem] overflow-y-auto space-y-2.5 pr-1">
            {stats.setStats.map((setStat) => {
              const isComplete = setStat.completionPercent >= 100;
              return (
                <li key={setStat.setId}>
                  <button
                    type="button"
                    onClick={() => onOpenSetInBinder(setStat.setId)}
                    className="w-full text-left rounded-2xl border border-slate-100 hover:border-pikala-blue/35 bg-slate-50/70 hover:bg-blue-50/40 p-3 transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-black text-pikala-navy truncate">
                          [{setStat.code}] {setStat.name}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">
                          Medio {formatEur(setStat.marketValueEur)} ·{' '}
                          <span className="text-amber-800 font-bold">
                            Negozio/eBay ~{formatEur(setStat.retailEbayValueEur)}
                          </span>
                        </p>
                      </div>
                      <div className="text-right shrink-0 flex items-center gap-1">
                        <div>
                          <p
                            className={`text-sm font-black tabular-nums ${
                              isComplete ? 'text-emerald-700' : 'text-pikala-blue'
                            }`}
                          >
                            {setStat.completionPercent}%
                          </p>
                          <p className="text-[10px] font-bold text-slate-500 tabular-nums">
                            {setStat.ownedUnique}/{setStat.totalCards}
                          </p>
                        </div>
                        <ArrowUpRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </div>

                    <div
                      className="h-2 w-full rounded-full bg-slate-200 overflow-hidden"
                      role="progressbar"
                      aria-valuenow={setStat.completionPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Completamento ${setStat.name}`}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isComplete
                            ? 'bg-emerald-500'
                            : 'bg-gradient-to-r from-pikala-blue to-pikala-yellow'
                        }`}
                        style={{ width: `${setStat.completionPercent}%` }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Distribuzione per Rarità */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <h2 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-purple-600" />
          Distribuzione per Rarità
        </h2>

        {stats.rarityStats.length === 0 ? (
          <p className="text-xs font-semibold text-slate-500 py-3 text-center">
            Nessuna carta posseduta per calcolare la distribuzione per rarità.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {stats.rarityStats.map((r, idx) => (
              <li key={r.rarityKey} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-pikala-navy truncate">{r.labelIt}</span>
                  <span className="font-bold text-slate-600 tabular-nums shrink-0">
                    {r.uniqueCount} ({r.sharePercent}%) · {formatEur(r.marketValueEur)}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      RARITY_BAR_COLORS[idx % RARITY_BAR_COLORS.length]
                    }`}
                    style={{ width: `${Math.max(4, r.sharePercent)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

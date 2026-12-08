import { resolveExpansionBySetId } from '../data/expansionCatalog';
import { getRarityMetadata } from '../data/rarityFallbackPrices';
import type { CardEntry, PikalaVault } from '../types/vault';
import { getCardPriceBreakdown } from './pricingEngine';

export interface SetCompletionStat {
  setId: string;
  code: string;
  name: string;
  ownedUnique: number;
  totalCards: number;
  completionPercent: number;
  totalCopies: number;
  marketValueEur: number;
  retailEbayValueEur: number;
}

export interface RarityStat {
  rarityKey: string;
  labelIt: string;
  uniqueCount: number;
  totalCopies: number;
  sharePercent: number;
  marketValueEur: number;
}

export interface TopValuableCardStat {
  entry: CardEntry;
  setName: string;
  marketEur: number;
  retailEbayEur: number;
  totalMarketEur: number;
}

export interface CollectionDashboardStats {
  uniqueOwnedCount: number;
  totalCopiesCount: number;
  dupesCopiesCount: number;
  wishlistCount: number;

  totalMarketValueEur: number;
  uniqueMarketValueEur: number;
  totalRetailEbayEur: number;
  totalRetailMinEur: number;
  totalRetailMaxEur: number;
  dupesMarketValueEur: number;
  dupesRetailEbayEur: number;
  wishlistMarketCostEur: number;
  avgCardMarketEur: number;

  overallCompletionPercent: number;
  completedSetsCount: number;
  activeSetsCount: number;

  setStats: SetCompletionStat[];
  rarityStats: RarityStat[];
  topCards: TopValuableCardStat[];
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function getSetCodeAndName(vault: PikalaVault, setId: string): { code: string; name: string; totalCards: number } {
  const cached = vault.cachedSets[setId];
  const meta = resolveExpansionBySetId(setId);
  const code =
    meta && meta.code.toLowerCase() !== setId.toLowerCase()
      ? `${meta.code} · ${setId.toUpperCase()}`
      : setId.toUpperCase();
  const name = cached?.name ?? meta?.name ?? setId.toUpperCase();
  const totalCards = cached?.totalCards || meta?.printedTotal || 0;
  return { code, name, totalCards };
}

export function computeCollectionStats(vault: PikalaVault): CollectionDashboardStats {
  const allEntries = Object.values(vault.myCollection.cards);
  const ownedEntries = allEntries.filter((c) => c.qty >= 1);
  const wishlistEntries = allEntries.filter((c) => c.qty === 0 && c.isWishlist);

  let totalCopiesCount = 0;
  let dupesCopiesCount = 0;
  let totalMarketValueEur = 0;
  let uniqueMarketValueEur = 0;
  let totalRetailEbayEur = 0;
  let totalRetailMinEur = 0;
  let totalRetailMaxEur = 0;
  let dupesMarketValueEur = 0;
  let dupesRetailEbayEur = 0;
  let wishlistMarketCostEur = 0;

  const setMap = new Map<
    string,
    {
      ownedUnique: number;
      totalCopies: number;
      marketValueEur: number;
      retailEbayValueEur: number;
    }
  >();

  // Inizializza tutti i set in cache così appaiono anche quelli allo 0%
  for (const setId of Object.keys(vault.cachedSets)) {
    setMap.set(setId, {
      ownedUnique: 0,
      totalCopies: 0,
      marketValueEur: 0,
      retailEbayValueEur: 0,
    });
  }

  const rarityMap = new Map<
    string,
    {
      labelIt: string;
      uniqueCount: number;
      totalCopies: number;
      marketValueEur: number;
    }
  >();

  const topCards: TopValuableCardStat[] = [];

  for (const entry of ownedEntries) {
    const qty = entry.qty;
    const dupes = Math.max(0, qty - 1);
    const prices = getCardPriceBreakdown(entry);

    totalCopiesCount += qty;
    dupesCopiesCount += dupes;
    totalMarketValueEur += prices.marketEur * qty;
    uniqueMarketValueEur += prices.marketEur;
    totalRetailEbayEur += prices.retailEbayEur * qty;
    totalRetailMinEur += prices.retailMinEur * qty;
    totalRetailMaxEur += prices.retailMaxEur * qty;

    if (dupes > 0) {
      dupesMarketValueEur += prices.marketEur * dupes;
      dupesRetailEbayEur += prices.retailEbayEur * dupes;
    }

    const setAgg = setMap.get(entry.setId) ?? {
      ownedUnique: 0,
      totalCopies: 0,
      marketValueEur: 0,
      retailEbayValueEur: 0,
    };
    setAgg.ownedUnique += 1;
    setAgg.totalCopies += qty;
    setAgg.marketValueEur += prices.marketEur * qty;
    setAgg.retailEbayValueEur += prices.retailEbayEur * qty;
    setMap.set(entry.setId, setAgg);

    const rarityMeta = getRarityMetadata(entry.rarity);
    const rarityKey = rarityMeta.labelIt;
    const rarityAgg = rarityMap.get(rarityKey) ?? {
      labelIt: rarityMeta.labelIt,
      uniqueCount: 0,
      totalCopies: 0,
      marketValueEur: 0,
    };
    rarityAgg.uniqueCount += 1;
    rarityAgg.totalCopies += qty;
    rarityAgg.marketValueEur += prices.marketEur * qty;
    rarityMap.set(rarityKey, rarityAgg);

    const { name: setName } = getSetCodeAndName(vault, entry.setId);
    topCards.push({
      entry,
      setName,
      marketEur: prices.marketEur,
      retailEbayEur: prices.retailEbayEur,
      totalMarketEur: round2(prices.marketEur * qty),
    });
  }

  for (const wish of wishlistEntries) {
    const prices = getCardPriceBreakdown(wish);
    wishlistMarketCostEur += prices.marketEur;
  }

  const setStats: SetCompletionStat[] = Array.from(setMap.entries())
    .map(([setId, agg]) => {
      const info = getSetCodeAndName(vault, setId);
      const safeTotal = Math.max(info.totalCards, agg.ownedUnique, 1);
      const completionPercent = Math.min(100, Math.round((agg.ownedUnique / safeTotal) * 100));
      return {
        setId,
        code: info.code,
        name: info.name,
        ownedUnique: agg.ownedUnique,
        totalCards: safeTotal,
        completionPercent,
        totalCopies: agg.totalCopies,
        marketValueEur: round2(agg.marketValueEur),
        retailEbayValueEur: round2(agg.retailEbayValueEur),
      };
    })
    .sort(
      (a, b) =>
        b.ownedUnique - a.ownedUnique ||
        b.completionPercent - a.completionPercent ||
        a.name.localeCompare(b.name)
    );

  const activeSetStats = setStats.filter((s) => s.ownedUnique > 0);
  const completedSetsCount = activeSetStats.filter((s) => s.completionPercent >= 100).length;
  const overallCompletionPercent =
    activeSetStats.length > 0
      ? Math.round(
          (activeSetStats.reduce((sum, s) => sum + s.ownedUnique, 0) /
            Math.max(
              1,
              activeSetStats.reduce((sum, s) => sum + s.totalCards, 0)
            )) *
            100
        )
      : 0;

  const uniqueOwnedCount = ownedEntries.length;
  const rarityStats: RarityStat[] = Array.from(rarityMap.entries())
    .map(([rarityKey, agg]) => ({
      rarityKey,
      labelIt: agg.labelIt,
      uniqueCount: agg.uniqueCount,
      totalCopies: agg.totalCopies,
      sharePercent:
        uniqueOwnedCount > 0 ? Math.round((agg.uniqueCount / uniqueOwnedCount) * 100) : 0,
      marketValueEur: round2(agg.marketValueEur),
    }))
    .sort((a, b) => b.uniqueCount - a.uniqueCount || b.marketValueEur - a.marketValueEur);

  topCards.sort((a, b) => b.marketEur - a.marketEur || b.totalMarketEur - a.totalMarketEur);

  return {
    uniqueOwnedCount,
    totalCopiesCount,
    dupesCopiesCount,
    wishlistCount: wishlistEntries.length,
    totalMarketValueEur: round2(totalMarketValueEur),
    uniqueMarketValueEur: round2(uniqueMarketValueEur),
    totalRetailEbayEur: round2(totalRetailEbayEur),
    totalRetailMinEur: round2(totalRetailMinEur),
    totalRetailMaxEur: round2(totalRetailMaxEur),
    dupesMarketValueEur: round2(dupesMarketValueEur),
    dupesRetailEbayEur: round2(dupesRetailEbayEur),
    wishlistMarketCostEur: round2(wishlistMarketCostEur),
    avgCardMarketEur: totalCopiesCount > 0 ? round2(totalMarketValueEur / totalCopiesCount) : 0,
    overallCompletionPercent,
    completedSetsCount,
    activeSetsCount: activeSetStats.length,
    setStats,
    rarityStats,
    topCards: topCards.slice(0, 10),
  };
}

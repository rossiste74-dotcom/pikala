import { Share } from '@capacitor/share';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { getRarityMetadata } from '../data/rarityFallbackPrices';
import type {
  CachedSetData,
  CardEntry,
  CollectionSnapshot,
  TradePreloadPayload,
} from '../types/vault';
import { getEffectiveCardPriceEur } from './pricingEngine';

export interface MatchmakerItem {
  card: CardEntry;
  availableExtraQty: number;
  inReceiverWishlist: boolean;
  priceEur: number;
}

export interface MatchmakerResult {
  myDupesForBrother: MatchmakerItem[];
  brotherDupesForMe: MatchmakerItem[];
}

export interface CombinedSetProgress {
  setId: string;
  setName: string;
  ownedUniqueCount: number;
  totalCards: number;
  percent: number;
}

export interface FamilyTopCard {
  card: CardEntry;
  myQty: number;
  brotherQty: number;
  priceEur: number;
}

export interface FamilyDuplicateItem {
  card: CardEntry;
  myQty: number;
  brotherQty: number;
  totalQty: number;
  externalTradableQty: number;
  priceEur: number;
}

export interface TeamVaultStats {
  uniqueCombinedCardsCount: number;
  totalPhysicalCopiesCount: number;
  combinedUniqueValueEur: number;
  combinedTotalValueEur: number;
  setProgressList: CombinedSetProgress[];
  top10FamilyCards: FamilyTopCard[];
  familyDuplicates: FamilyDuplicateItem[];
}

/**
 * [REQ-11] Condivide il JSON tramite Capacitor Share / Web Share API con fallback a download blob.
 */
export async function shareOrDownloadJson(
  filename: string,
  jsonContent: string
): Promise<'shared' | 'downloaded'> {
  // 1. Tenta condivisione nativa Capacitor (Android / iOS)
  try {
    const writeRes = await Filesystem.writeFile({
      path: filename,
      data: jsonContent,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    if (writeRes?.uri) {
      const canShare = await Share.canShare();
      if (canShare.value) {
        await Share.share({
          title: 'Collezione PikaLa',
          text: 'Ecco la mia collezione Pokémon aggiornata su PikaLa!',
          url: writeRes.uri,
          dialogTitle: 'Condividi file collezione PikaLa',
        });
        return 'shared';
      }
    }
  } catch {
    // Fallback a Web Share API o download browser
  }

  // 2. Web Share API con File (browser mobile moderni)
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([jsonContent], filename, { type: 'application/json' });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShareFiles) {
        await navigator.share({
          title: 'Collezione PikaLa',
          text: 'File collezione Pokémon PikaLa per Fratelli Dex',
          files: [file],
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
    }
  }

  // 3. Fallback universal download
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

/**
 * [REQ-13.1] Matchmaker Scambi tra fratelli:
 * - Doppie tue che mancano a lui: myQty >= 2 && brotherQty == 0
 * - Doppie sue che mancano a te: brotherQty >= 2 && myQty == 0
 * Ordina mettendo prima le carte nella Wishlist del ricevente, poi per valore decrescente.
 */
export function computeMatchmaker(
  myCollection: CollectionSnapshot,
  brotherCollection: CollectionSnapshot
): MatchmakerResult {
  const myDupesForBrother: MatchmakerItem[] = [];
  const brotherDupesForMe: MatchmakerItem[] = [];

  for (const myCard of Object.values(myCollection.cards)) {
    const broCard = brotherCollection.cards[myCard.cardId];
    const broQty = broCard?.qty ?? 0;
    if (myCard.qty >= 2 && broQty === 0) {
      myDupesForBrother.push({
        card: myCard,
        availableExtraQty: myCard.qty - 1,
        inReceiverWishlist: Boolean(broCard?.isWishlist),
        priceEur: getEffectiveCardPriceEur(myCard).priceEur,
      });
    }
  }

  for (const broCard of Object.values(brotherCollection.cards)) {
    const myCard = myCollection.cards[broCard.cardId];
    const myQty = myCard?.qty ?? 0;
    if (broCard.qty >= 2 && myQty === 0) {
      brotherDupesForMe.push({
        card: broCard,
        availableExtraQty: broCard.qty - 1,
        inReceiverWishlist: Boolean(myCard?.isWishlist),
        priceEur: getEffectiveCardPriceEur(broCard).priceEur,
      });
    }
  }

  const sortItems = (a: MatchmakerItem, b: MatchmakerItem) => {
    if (a.inReceiverWishlist !== b.inReceiverWishlist) {
      return a.inReceiverWishlist ? -1 : 1;
    }
    return b.priceEur - a.priceEur || a.card.name.localeCompare(b.card.name);
  };

  myDupesForBrother.sort(sortItems);
  brotherDupesForMe.sort(sortItems);

  return { myDupesForBrother, brotherDupesForMe };
}

export function buildTradePreloadFromMatchmaker(
  mySelectedCards: CardEntry[],
  brotherSelectedCards: CardEntry[]
): TradePreloadPayload {
  return {
    give: mySelectedCards.map((card) => ({ card, qty: 1 })),
    receive: brotherSelectedCards.map((card) => ({ card, qty: 1 })),
  };
}

/**
 * [REQ-13.2] Collezione Unita ("Team Vault"):
 * Calcola myCollection ∪ brotherCollection, completamento set combinato,
 * valore di famiglia, Top 10 Carte di Famiglia e Doppie di Famiglia (myQty + brotherQty >= 3).
 */
export function computeTeamVaultStats(
  myCollection: CollectionSnapshot,
  brotherCollection: CollectionSnapshot,
  cachedSets: Record<string, CachedSetData>
): TeamVaultStats {
  const allCardIds = new Set<string>([
    ...Object.keys(myCollection.cards),
    ...Object.keys(brotherCollection.cards),
  ]);

  let uniqueCombinedCardsCount = 0;
  let totalPhysicalCopiesCount = 0;
  let combinedUniqueValueEur = 0;
  let combinedTotalValueEur = 0;

  const uniqueOwnedBySet = new Map<string, Set<string>>();
  const topCandidates: FamilyTopCard[] = [];
  const familyDuplicates: FamilyDuplicateItem[] = [];

  for (const cardId of allCardIds) {
    const myEntry = myCollection.cards[cardId];
    const broEntry = brotherCollection.cards[cardId];
    const myQty = myEntry?.qty ?? 0;
    const broQty = broEntry?.qty ?? 0;
    const totalQty = myQty + broQty;

    if (totalQty <= 0) continue;

    const representative = myEntry ?? broEntry!;
    const { priceEur } = getEffectiveCardPriceEur(representative);

    uniqueCombinedCardsCount += 1;
    totalPhysicalCopiesCount += totalQty;
    combinedUniqueValueEur += priceEur;
    combinedTotalValueEur += priceEur * totalQty;

    if (!uniqueOwnedBySet.has(representative.setId)) {
      uniqueOwnedBySet.set(representative.setId, new Set());
    }
    uniqueOwnedBySet.get(representative.setId)!.add(cardId);

    topCandidates.push({
      card: representative,
      myQty,
      brotherQty: broQty,
      priceEur,
    });

    if (totalQty >= 3) {
      familyDuplicates.push({
        card: representative,
        myQty,
        brotherQty: broQty,
        totalQty,
        externalTradableQty: totalQty - 2,
        priceEur,
      });
    }
  }

  const setIds = new Set<string>([
    ...Object.keys(cachedSets),
    ...Array.from(uniqueOwnedBySet.keys()),
  ]);

  const setProgressList: CombinedSetProgress[] = [];
  for (const setId of setIds) {
    const ownedInSet = uniqueOwnedBySet.get(setId)?.size ?? 0;
    const setMeta = cachedSets[setId];
    if (!setMeta && ownedInSet === 0) continue;
    const totalCards = Math.max(setMeta?.totalCards ?? ownedInSet, ownedInSet, 1);
    const percent = Math.min(100, Math.round((ownedInSet / totalCards) * 100));
    setProgressList.push({
      setId,
      setName: setMeta?.name ?? setId.toUpperCase(),
      ownedUniqueCount: ownedInSet,
      totalCards,
      percent,
    });
  }

  setProgressList.sort((a, b) => b.percent - a.percent || b.ownedUniqueCount - a.ownedUniqueCount);

  topCandidates.sort(
    (a, b) =>
      b.priceEur - a.priceEur ||
      getRarityMetadata(b.card.rarity).tier - getRarityMetadata(a.card.rarity).tier
  );

  familyDuplicates.sort(
    (a, b) => b.externalTradableQty - a.externalTradableQty || b.priceEur - a.priceEur
  );

  return {
    uniqueCombinedCardsCount,
    totalPhysicalCopiesCount,
    combinedUniqueValueEur: Number(combinedUniqueValueEur.toFixed(2)),
    combinedTotalValueEur: Number(combinedTotalValueEur.toFixed(2)),
    setProgressList,
    top10FamilyCards: topCandidates.slice(0, 10),
    familyDuplicates,
  };
}

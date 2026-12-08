export type ScanMode = 'single' | 'binder_3x3' | 'ai_multi';

export type AppTab = 'binder' | 'dashboard' | 'trade' | 'siblings' | 'profile';

export interface CardEntry {
  cardId: string; // es. "sv3pt5-25" (Set ID + Number)
  setId: string; // es. "sv3pt5"
  number: string; // es. "025/165"
  name: string; // es. "Pikachu"
  rarity: string; // es. "Illustration Rare"
  imageSmall: string; // URL immagine
  marketPriceEur?: number; // Prezzo medio stimato (Cardmarket trend)
  qty: number; // Quantità posseduta (0 se solo in wishlist)
  isWishlist: boolean; // True se desiderata
  updatedAt: string; // ISO timestamp
}

export type CatalogCard = Omit<CardEntry, 'qty' | 'isWishlist' | 'updatedAt'>;

export interface UserProfile {
  id: string;
  name: string;
  avatarId: string; // es. "pikachu", "charizard", "eevee"
  lastExportedAt?: string;
}

export interface CollectionSnapshot {
  schemaVersion: 1;
  profile: UserProfile;
  cards: Record<string, CardEntry>; // Indicizzato per cardId
}

export interface ScannerSettings {
  defaultScanMode: ScanMode;
  geminiApiKey?: string; // Opzionale BYOK per scansione libera multi-carta
  pokemonTcgApiKey?: string; // Opzionale per aumentare i rate limit API
  autoSkipEmptySlots: boolean; // Default: true
}

export interface CachedSetData {
  setId: string;
  name: string;
  totalCards: number;
  fetchedAt: string;
  isSeedSubset?: boolean;
  cards: CatalogCard[];
}

export interface BrotherCollectionSlot {
  importedAt: string;
  snapshot: CollectionSnapshot;
}

export interface PikalaVault {
  myCollection: CollectionSnapshot;
  brotherCollection?: BrotherCollectionSlot;
  scannerSettings: ScannerSettings;
  cachedSets: Record<string, CachedSetData>;
}

export type TrafficLightColor = 'green' | 'yellow' | 'red';

export interface TradeSlotItem {
  card: CatalogCard;
  qty: number;
}

export interface TradePreloadPayload {
  give: TradeSlotItem[];
  receive: TradeSlotItem[];
}

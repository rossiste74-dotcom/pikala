interface RarityPriceRule {
  fallbackEur: number;
  tier: number;
  labelIt: string;
}

const RARITY_RULES: Record<string, RarityPriceRule> = {
  common: { fallbackEur: 0.1, tier: 1, labelIt: 'Comune' },
  uncommon: { fallbackEur: 0.25, tier: 2, labelIt: 'Non Comune' },
  rare: { fallbackEur: 0.6, tier: 3, labelIt: 'Rara' },
  'rare holo': { fallbackEur: 1.2, tier: 4, labelIt: 'Rara Holo' },
  promo: { fallbackEur: 1.5, tier: 4, labelIt: 'Promo' },
  'black star promo': { fallbackEur: 1.8, tier: 4, labelIt: 'Promo' },
  'double rare': { fallbackEur: 2.5, tier: 5, labelIt: 'Doppia Rara (ex)' },
  'ace spec rare': { fallbackEur: 3.5, tier: 6, labelIt: 'ASSO TATTICO' },
  'rare holo v': { fallbackEur: 2.5, tier: 5, labelIt: 'Pokémon V' },
  'rare holo vmax': { fallbackEur: 5.5, tier: 6, labelIt: 'VMAX' },
  'rare holo vstar': { fallbackEur: 4.5, tier: 6, labelIt: 'VSTAR' },
  'shiny rare': { fallbackEur: 3.5, tier: 6, labelIt: 'Rara Cromatica' },
  'shiny ultra rare': { fallbackEur: 14.0, tier: 8, labelIt: 'Ultra Rara Cromatica' },
  'ultra rare': { fallbackEur: 6.5, tier: 7, labelIt: 'Ultra Rara' },
  'illustration rare': { fallbackEur: 8.5, tier: 8, labelIt: 'Rara Illustrazione' },
  'special illustration rare': { fallbackEur: 32.0, tier: 10, labelIt: 'Rara Illustrazione Speciale' },
  'hyper rare': { fallbackEur: 18.0, tier: 9, labelIt: 'Rara Iper (Oro)' },
  'rare secret': { fallbackEur: 20.0, tier: 9, labelIt: 'Rara Segreta' },
  'rare rainbow': { fallbackEur: 16.0, tier: 9, labelIt: 'Rara Arcobaleno' },
};

const DEFAULT_RULE: RarityPriceRule = {
  fallbackEur: 0.5,
  tier: 3,
  labelIt: 'Standard',
};

export function getRarityMetadata(rarity?: string): RarityPriceRule {
  if (!rarity) return DEFAULT_RULE;
  const normalized = rarity.trim().toLowerCase();
  if (RARITY_RULES[normalized]) return RARITY_RULES[normalized];
  if (normalized.includes('special illustration')) return RARITY_RULES['special illustration rare'];
  if (normalized.includes('illustration')) return RARITY_RULES['illustration rare'];
  if (normalized.includes('hyper')) return RARITY_RULES['hyper rare'];
  if (normalized.includes('ultra')) return RARITY_RULES['ultra rare'];
  if (normalized.includes('double')) return RARITY_RULES['double rare'];
  if (normalized.includes('shiny')) return RARITY_RULES['shiny rare'];
  if (normalized.includes('holo')) return RARITY_RULES['rare holo'];
  if (normalized.includes('uncommon')) return RARITY_RULES['uncommon'];
  if (normalized.includes('common')) return RARITY_RULES['common'];
  return DEFAULT_RULE;
}

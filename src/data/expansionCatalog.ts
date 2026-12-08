export interface ExpansionMeta {
  setId: string;
  code: string;
  name: string;
  printedTotal: number;
}

export const EXPANSION_CATALOG: ExpansionMeta[] = [
  // Scarlatto e Violetto
  { setId: 'sv1', code: 'SVI', name: 'Scarlatto e Violetto', printedTotal: 198 },
  { setId: 'sv2', code: 'PAL', name: 'Scarlatto e Violetto — Evoluzioni a Paldea', printedTotal: 193 },
  { setId: 'sv3', code: 'OBF', name: 'Scarlatto e Violetto — Ossidiana Infuocata', printedTotal: 197 },
  { setId: 'sv3pt5', code: 'MEW', name: 'Scarlatto e Violetto — 151', printedTotal: 165 },
  { setId: 'sv4', code: 'PAR', name: 'Scarlatto e Violetto — Paradosso Temporale', printedTotal: 182 },
  { setId: 'sv4pt5', code: 'PAF', name: 'Scarlatto e Violetto — Destino di Paldea', printedTotal: 91 },
  { setId: 'sv5', code: 'TEF', name: 'Scarlatto e Violetto — Cronoforze', printedTotal: 162 },
  { setId: 'sv6', code: 'TWM', name: 'Scarlatto e Violetto — Crepuscolo Mascherato', printedTotal: 167 },
  { setId: 'sv6pt5', code: 'SFA', name: 'Scarlatto e Violetto — Segreto Fiabesco', printedTotal: 64 },
  { setId: 'sv7', code: 'SCR', name: 'Scarlatto e Violetto — Corona Astrale', printedTotal: 142 },
  { setId: 'sv8', code: 'SSP', name: 'Scarlatto e Violetto — Scintille Folgoranti', printedTotal: 191 },
  { setId: 'sv8pt5', code: 'PRE', name: 'Scarlatto e Violetto — Evoluzioni Prismatiche', printedTotal: 131 },
  { setId: 'sv9', code: 'JTG', name: 'Scarlatto e Violetto — Avventure Insieme', printedTotal: 159 },
  { setId: 'sv10', code: 'DRI', name: 'Scarlatto e Violetto — Rivali Predestinati', printedTotal: 182 },
  { setId: 'svp', code: 'SVP', name: 'Promo Scarlatto e Violetto', printedTotal: 200 },

  // Spada e Scudo
  { setId: 'swsh1', code: 'SSH', name: 'Spada e Scudo', printedTotal: 202 },
  { setId: 'swsh2', code: 'RCL', name: 'Spada e Scudo — Fragore Ribelle', printedTotal: 192 },
  { setId: 'swsh3', code: 'DAA', name: 'Spada e Scudo — Fiamme Oscure', printedTotal: 189 },
  { setId: 'swsh35', code: 'CPA', name: 'Futuri Campioni', printedTotal: 73 },
  { setId: 'swsh4', code: 'VIV', name: 'Spada e Scudo — Voltaggio Sfolgorante', printedTotal: 185 },
  { setId: 'swsh45', code: 'SHF', name: 'Destino Splendente', printedTotal: 72 },
  { setId: 'swsh5', code: 'BST', name: 'Spada e Scudo — Stili di Lotta', printedTotal: 163 },
  { setId: 'swsh6', code: 'CRE', name: 'Spada e Scudo — Regno Glaciale', printedTotal: 198 },
  { setId: 'swsh7', code: 'EVS', name: 'Spada e Scudo — Evoluzioni Eteree', printedTotal: 203 },
  { setId: 'cel25', code: 'CEL', name: 'Gran Festa', printedTotal: 25 },
  { setId: 'swsh8', code: 'FST', name: 'Spada e Scudo — Colpo Fusione', printedTotal: 264 },
  { setId: 'swsh9', code: 'BRS', name: 'Spada e Scudo — Astri Lucenti', printedTotal: 172 },
  { setId: 'swsh10', code: 'ASR', name: 'Spada e Scudo — Lucentezza Siderale', printedTotal: 189 },
  { setId: 'pgo', code: 'PGO', name: 'Pokémon GO', printedTotal: 78 },
  { setId: 'swsh11', code: 'LOR', name: 'Spada e Scudo — Origine Perduta', printedTotal: 196 },
  { setId: 'swsh12', code: 'SIT', name: 'Spada e Scudo — Tempesta Argentata', printedTotal: 195 },
  { setId: 'swsh12pt5', code: 'CRZ', name: 'Zenit Regale', printedTotal: 159 },
];

const BY_CODE = new Map<string, ExpansionMeta>(
  EXPANSION_CATALOG.map((item) => [item.code.toUpperCase(), item])
);

const BY_SET_ID = new Map<string, ExpansionMeta>(
  EXPANSION_CATALOG.map((item) => [item.setId.toLowerCase(), item])
);

const NON_SET_TOKENS = new Set(['THE', 'AND', 'FOR', 'NOT', 'ALL', 'ONE', 'TWO', 'TCG', 'ENG', 'ITA', 'HP', 'PS']);

export function resolveExpansionByCode(code: string): ExpansionMeta | undefined {
  return BY_CODE.get(code.trim().toUpperCase());
}

export function resolveExpansionBySetId(setId: string): ExpansionMeta | undefined {
  return BY_SET_ID.get(setId.trim().toLowerCase());
}

export function findExpansionsByPrintedTotal(printedTotal: number): ExpansionMeta[] {
  return EXPANSION_CATALOG.filter((item) => item.printedTotal === printedTotal);
}

export function extractExpansionCodeFromText(rawText: string): ExpansionMeta | undefined {
  if (!rawText) return undefined;
  const tokens = rawText
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    if (NON_SET_TOKENS.has(token)) continue;
    const match = BY_CODE.get(token);
    if (match) return match;
  }
  return undefined;
}

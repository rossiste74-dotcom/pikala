export interface AvatarOption {
  id: string;
  name: string;
  tagline: string;
  bgHex: string;
  accentHex: string;
  emoji: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: 'pikachu',
    name: 'Pikachu',
    tagline: 'Scintilla Rapida',
    bgHex: '#FFCB05',
    accentHex: '#1D2C5E',
    emoji: '⚡',
  },
  {
    id: 'charizard',
    name: 'Charizard',
    tagline: 'Fiamma Leggendaria',
    bgHex: '#F97316',
    accentHex: '#7C2D12',
    emoji: '🔥',
  },
  {
    id: 'eevee',
    name: 'Eevee',
    tagline: 'Mille Evoluzioni',
    bgHex: '#D97706',
    accentHex: '#FFFBEB',
    emoji: '🦊',
  },
  {
    id: 'squirtle',
    name: 'Squirtle',
    tagline: 'Onda Fresca',
    bgHex: '#38BDF8',
    accentHex: '#0C4A6E',
    emoji: '💧',
  },
  {
    id: 'bulbasaur',
    name: 'Bulbasaur',
    tagline: 'Foglia Lesta',
    bgHex: '#10B981',
    accentHex: '#064E3B',
    emoji: '🌿',
  },
  {
    id: 'mew',
    name: 'Mew',
    tagline: 'Mistero Psico',
    bgHex: '#F472B6',
    accentHex: '#831843',
    emoji: '✨',
  },
  {
    id: 'lucario',
    name: 'Lucario',
    tagline: 'Aura Pura',
    bgHex: '#2A75BB',
    accentHex: '#EFF6FF',
    emoji: '🥊',
  },
  {
    id: 'gengar',
    name: 'Gengar',
    tagline: 'Ombra Furba',
    bgHex: '#8B5CF6',
    accentHex: '#F5F3FF',
    emoji: '👻',
  },
];

export function getAvatarOption(avatarId: string): AvatarOption {
  return AVATAR_OPTIONS.find((item) => item.id === avatarId) ?? AVATAR_OPTIONS[0];
}

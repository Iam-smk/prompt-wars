export interface LotIdentity {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
}

export const LOT_IDENTITIES: LotIdentity[] = [
  { id: 'phoenix', name: 'Phoenix', primaryColor: '#F97316', secondaryColor: '#EF4444' },
  { id: 'dragons', name: 'Dragons', primaryColor: '#EF4444', secondaryColor: '#B91C1C' },
  { id: 'pegasus', name: 'Pegasus', primaryColor: '#38BDF8', secondaryColor: '#818CF8' },
  { id: 'thunderbird', name: 'Thunderbird', primaryColor: '#FACC15', secondaryColor: '#38BDF8' },
  { id: 'unicorns', name: 'Unicorns', primaryColor: '#E879F9', secondaryColor: '#A855F7' },
  { id: 'titans', name: 'Titans', primaryColor: '#F59E0B', secondaryColor: '#D97706' },
  { id: 'guardians', name: 'Guardians', primaryColor: '#22D3EE', secondaryColor: '#0EA5E9' },
  { id: 'warriors', name: 'Warriors', primaryColor: '#FB7185', secondaryColor: '#E11D48' },
  { id: 'sentinels', name: 'Sentinels', primaryColor: '#60A5FA', secondaryColor: '#2563EB' },
  { id: 'avengers', name: 'Avengers', primaryColor: '#8B5CF6', secondaryColor: '#3B82F6' },
  { id: 'hurricanes', name: 'Hurricanes', primaryColor: '#06B6D4', secondaryColor: '#0284C7' },
  { id: 'glaciers', name: 'Glaciers', primaryColor: '#67E8F9', secondaryColor: '#38BDF8' },
  { id: 'blaze', name: 'Blaze', primaryColor: '#FB923C', secondaryColor: '#DC2626' },
  { id: 'falcons', name: 'Falcons', primaryColor: '#FBBF24', secondaryColor: '#EA580C' },
  { id: 'panthers', name: 'Panthers', primaryColor: '#A855F7', secondaryColor: '#6366F1' },
  { id: 'griffins', name: 'Griffins', primaryColor: '#F59E0B', secondaryColor: '#B45309' },
  { id: 'frost-wolves', name: 'Frost Wolves', primaryColor: '#7DD3FC', secondaryColor: '#6366F1' },
  { id: 'hydras', name: 'Hydras', primaryColor: '#10B981', secondaryColor: '#0D9488' },
  { id: 'cyclops', name: 'Cyclops', primaryColor: '#F43F5E', secondaryColor: '#9333EA' },
  { id: 'celestials', name: 'Celestials', primaryColor: '#C084FC', secondaryColor: '#22D3EE' },
  { id: 'stormbreakers', name: 'Stormbreakers', primaryColor: '#38BDF8', secondaryColor: '#7C3AED' },
  { id: 'vipers', name: 'Vipers', primaryColor: '#22C55E', secondaryColor: '#15803D' },
  { id: 'beyonders', name: 'Beyonders', primaryColor: '#A78BFA', secondaryColor: '#EC4899' },
  { id: 'meteors', name: 'Meteors', primaryColor: '#FB923C', secondaryColor: '#FACC15' },
  { id: 'terminators', name: 'Terminators', primaryColor: '#94A3B8', secondaryColor: '#EF4444' },
  { id: 'asgardians', name: 'Asgardians', primaryColor: '#FDE047', secondaryColor: '#38BDF8' },
  { id: 'lightbringers', name: 'Lightbringers', primaryColor: '#FDE047', secondaryColor: '#F97316' },
  { id: 'immortals', name: 'Immortals', primaryColor: '#34D399', secondaryColor: '#06B6D4' },
  { id: 'scorpions', name: 'Scorpions', primaryColor: '#F43F5E', secondaryColor: '#F59E0B' },
  { id: 'defenders', name: 'Defenders', primaryColor: '#3B82F6', secondaryColor: '#1D4ED8' },
];

const LOT_BY_ID = new Map<string, LotIdentity>(
  LOT_IDENTITIES.map((item) => [item.id, item])
);

const ALIAS_MAP: Record<string, string> = {
  dragon: 'dragons',
  unicorn: 'unicorns',
  titan: 'titans',
  guardian: 'guardians',
  warrior: 'warriors',
  sentinel: 'sentinels',
  avenger: 'avengers',
  hurricane: 'hurricanes',
  glacier: 'glaciers',
  falcon: 'falcons',
  panther: 'panthers',
  griffin: 'griffins',
  gryphon: 'griffins',
  'frost-wolf': 'frost-wolves',
  frostwolf: 'frost-wolves',
  frostwolves: 'frost-wolves',
  hydra: 'hydras',
  celestial: 'celestials',
  stormbreaker: 'stormbreakers',
  viper: 'vipers',
  beyonder: 'beyonders',
  meteor: 'meteors',
  terminator: 'terminators',
  asgardian: 'asgardians',
  lightbringer: 'lightbringers',
  immortal: 'immortals',
  scorpion: 'scorpions',
  defender: 'defenders',
  thunderbirds: 'thunderbird',
  phoenixes: 'phoenix',
  blazes: 'blaze',
};

export function findLotIdentity(input?: string | null): LotIdentity | null {
  if (!input) return null;
  const normalized = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!normalized) return null;
  if (LOT_BY_ID.has(normalized)) return LOT_BY_ID.get(normalized)!;

  const aliased = ALIAS_MAP[normalized];
  if (aliased && LOT_BY_ID.has(aliased)) return LOT_BY_ID.get(aliased)!;

  // Partial word match inside a longer team name (e.g. "Team Thunderbird" -> "thunderbird")
  const tokens = normalized.split('-');
  for (const token of tokens) {
    if (LOT_BY_ID.has(token)) return LOT_BY_ID.get(token)!;
    const tokenAlias = ALIAS_MAP[token];
    if (tokenAlias && LOT_BY_ID.has(tokenAlias)) return LOT_BY_ID.get(tokenAlias)!;
  }

  return null;
}

export function getLotIdentity(input?: string | null): LotIdentity {
  return (
    findLotIdentity(input) || {
      id: 'neutral-team',
      name: 'Team Identity Crest',
      primaryColor: '#22D3EE',
      secondaryColor: '#6366F1',
    }
  );
}

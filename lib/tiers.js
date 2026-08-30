// Static VALORANT competitive tier IDs -> display names. Stable since Ascendant (Episode 5).
// Pre-Ascendant acts (Episode 1-4) reused IDs 21-23 for "Immortal 1-3" and 24 for "Radiant".
const MODERN_TIERS = {
  0: 'Unranked', 3: 'Iron 1', 4: 'Iron 2', 5: 'Iron 3',
  6: 'Bronze 1', 7: 'Bronze 2', 8: 'Bronze 3',
  9: 'Silver 1', 10: 'Silver 2', 11: 'Silver 3',
  12: 'Gold 1', 13: 'Gold 2', 14: 'Gold 3',
  15: 'Platinum 1', 16: 'Platinum 2', 17: 'Platinum 3',
  18: 'Diamond 1', 19: 'Diamond 2', 20: 'Diamond 3',
  21: 'Ascendant 1', 22: 'Ascendant 2', 23: 'Ascendant 3',
  24: 'Immortal 1', 25: 'Immortal 2', 26: 'Immortal 3',
  27: 'Radiant',
};

const LEGACY_TIERS = {
  ...MODERN_TIERS,
  21: 'Immortal 1', 22: 'Immortal 2', 23: 'Immortal 3',
  24: 'Radiant', 25: 'Radiant', 26: 'Radiant', 27: 'Radiant',
};

function tierName(tierId, legacy = false) {
  const table = legacy ? LEGACY_TIERS : MODERN_TIERS;
  return table[tierId] ?? `Tier ${tierId}`;
}

module.exports = { tierName };

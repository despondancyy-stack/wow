// HenrikDev's leaderboard endpoint documents these exact "season_short" codes as valid
// (Episode 1 Act 1 through Episode 9 Act 3). We list from Episode 2 Act 1 onward, per the
// request, plus a "current" option (omitting the season param returns the live/current act).
// This avoids depending on any second external site just to build a dropdown.
const ACTS = [
  { value: '', label: 'Current act' },
  { value: 'e9a3', label: 'Episode 9 · Act 3' },
  { value: 'e9a2', label: 'Episode 9 · Act 2' },
  { value: 'e9a1', label: 'Episode 9 · Act 1' },
  { value: 'e8a3', label: 'Episode 8 · Act 3' },
  { value: 'e8a2', label: 'Episode 8 · Act 2' },
  { value: 'e8a1', label: 'Episode 8 · Act 1' },
  { value: 'e7a3', label: 'Episode 7 · Act 3' },
  { value: 'e7a2', label: 'Episode 7 · Act 2' },
  { value: 'e7a1', label: 'Episode 7 · Act 1' },
  { value: 'e6a3', label: 'Episode 6 · Act 3' },
  { value: 'e6a2', label: 'Episode 6 · Act 2' },
  { value: 'e6a1', label: 'Episode 6 · Act 1' },
  { value: 'e5a3', label: 'Episode 5 · Act 3' },
  { value: 'e5a2', label: 'Episode 5 · Act 2' },
  { value: 'e5a1', label: 'Episode 5 · Act 1' },
  { value: 'e4a3', label: 'Episode 4 · Act 3' },
  { value: 'e4a2', label: 'Episode 4 · Act 2' },
  { value: 'e4a1', label: 'Episode 4 · Act 1' },
  { value: 'e3a3', label: 'Episode 3 · Act 3' },
  { value: 'e3a2', label: 'Episode 3 · Act 2' },
  { value: 'e3a1', label: 'Episode 3 · Act 1' },
  { value: 'e2a3', label: 'Episode 2 · Act 3' },
  { value: 'e2a2', label: 'Episode 2 · Act 2' },
  { value: 'e2a1', label: 'Episode 2 · Act 1' },
];

// Ascendant rank was introduced in Episode 5. Acts before that use the legacy tier set.
function isLegacyEra(actShort) {
  if (!actShort) return false; // "current" act is always modern era
  const m = /^e(\d+)a\d+$/.exec(actShort);
  return m ? Number(m[1]) < 5 : false;
}

// Parses "e9a3" -> { episode: 9, act: 3 }. Returns null for anything that doesn't match
// (e.g. an unrecognized season code), so callers can push those to the end instead of crashing.
function parseActShort(actShort) {
  const m = /^e(\d+)a(\d+)$/i.exec(actShort || '');
  if (!m) return null;
  return { episode: Number(m[1]), act: Number(m[2]) };
}

// Sorts a list of objects with a `seasonShort` field newest-first, by episode then act —
// numeric comparison, not string comparison, so it stays correct once episode numbers hit
// double digits (string-sorting "e10a1" would otherwise land it before "e9a3").
function sortBySeasonDesc(items, getSeasonShort = (x) => x.seasonShort) {
  return [...items].sort((a, b) => {
    const pa = parseActShort(getSeasonShort(a));
    const pb = parseActShort(getSeasonShort(b));
    if (!pa && !pb) return 0;
    if (!pa) return 1;
    if (!pb) return -1;
    if (pa.episode !== pb.episode) return pb.episode - pa.episode;
    return pb.act - pa.act;
  });
}

module.exports = { ACTS, isLegacyEra, parseActShort, sortBySeasonDesc };

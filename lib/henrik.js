const BASE_URL = 'https://api.henrikdev.xyz/valorant';
const LEADERBOARD_CHUNK_SIZE = 200;

async function henrikFetch(path, query = {}) {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  }
  const res = await fetch(url, {
    headers: { Authorization: process.env.HENRIK_API_KEY, Accept: 'application/json' },
  });
  let body;
  try { body = await res.json(); } catch { throw httpError(res.status, 'HenrikDev API returned a non-JSON response.'); }
  if (!res.ok) {
    const message = body?.errors?.[0]?.message || body?.message || res.statusText;
    throw httpError(res.status, message);
  }
  return body;
}

function httpError(status, message) { const err = new Error(message); err.status = status; return err; }
function isAccountNotFoundError(err) { return err?.status === 404 || /not found/i.test(err?.message || ''); }

async function getLeaderboard(actShort, { region, platform = 'pc', size = 100 } = {}) {
  const targetSize = Math.min(Number(size) || 100, 300);
  let players = [];
  let updatedAt = null;
  for (let startIndex = 0; players.length < targetSize; startIndex += LEADERBOARD_CHUNK_SIZE) {
    const chunkSize = Math.min(LEADERBOARD_CHUNK_SIZE, targetSize - players.length);
    const data = await henrikFetch(`/v3/leaderboard/${region}/${platform}`, {
      season_short: actShort || undefined, size: chunkSize, start_index: startIndex,
    });
    const page = data.data ?? data;
    updatedAt = page.updated_at ?? updatedAt;
    const pagePlayers = page.players ?? [];
    players = players.concat(pagePlayers);
    if (pagePlayers.length < chunkSize) break;
  }
  return { updated_at: updatedAt, players: players.slice(0, targetSize) };
}

async function getMatchesByPlatform({ puuid, name, tag }, region, platform, size = 10) {
  try {
    const data = await henrikFetch(`/v4/by-puuid/matches/${region}/${platform}/${puuid}`, { size, start: 0 });
    return data.data ?? [];
  } catch (err) {
    if (isAccountNotFoundError(err) && name && tag) {
      const data = await henrikFetch(`/v4/matches/${region}/${platform}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`, { size, start: 0 });
      return data.data ?? [];
    }
    throw err;
  }
}

async function getLastMatches({ puuid, name, tag }, region) {
  const [pc, consoleMatches] = await Promise.allSettled([
    getMatchesByPlatform({ puuid, name, tag }, region, 'pc', 10),
    getMatchesByPlatform({ puuid, name, tag }, region, 'console', 10),
  ]);

  const candidates = [];
  if (pc.status === 'fulfilled' && pc.value[0]) candidates.push(normalizeValorantMatch(pc.value[0], 'pc'));
  if (consoleMatches.status === 'fulfilled' && consoleMatches.value[0]) candidates.push(normalizeValorantMatch(consoleMatches.value[0], 'console'));
  candidates.sort((a, b) => b.unix - a.unix);

  return {
    last: candidates[0] ?? null,
    platforms: {
      pc: pc.status === 'fulfilled' ? (pc.value[0] ? normalizeValorantMatch(pc.value[0], 'pc') : null) : null,
      console: consoleMatches.status === 'fulfilled' ? (consoleMatches.value[0] ? normalizeValorantMatch(consoleMatches.value[0], 'console') : null) : null,
    },
    errors: {
      pc: pc.status === 'rejected' ? pc.reason.message : null,
      console: consoleMatches.status === 'rejected' ? consoleMatches.reason.message : null,
    },
  };
}

function normalizeValorantMatch(match, platformFallback) {
  const m = match?.metadata ?? {};
  const unix = Number(m.started_at ? Date.parse(m.started_at) / 1000 : m.game_start);
  return {
    unix,
    map: m.map?.name ?? m.map ?? null,
    mode: m.queue?.name ?? m.mode ?? null,
    queue: m.queue?.id ?? m.mode_id ?? null,
    platform: String(m.platform ?? platformFallback).toLowerCase(),
    matchId: m.match_id ?? m.matchid ?? null,
    startedAt: m.started_at ?? null,
    gameLengthMs: m.game_length_in_ms ?? (m.game_length ?? null),
    season: m.season?.short ?? null,
  };
}

async function getLastMatch({ puuid, name, tag }, region) {
  const history = await getLastMatches({ puuid, name, tag }, region);
  return history.last;
}

function mapSeasonalMmr(seasonal) {
  return seasonal.map((s) => ({
    seasonShort: s.season?.short ?? '', tierName: s.end_tier?.name || 'Unranked',
    wins: s.wins ?? null, games: s.games ?? null,
  })).filter((s) => s.seasonShort);
}

async function getRankHistory({ puuid, name, tag }, region, platform = 'pc') {
  try {
    const data = await henrikFetch(`/v3/by-puuid/mmr/${region}/${platform}/${puuid}`);
    return { account: data?.data?.account ?? null, rankHistory: mapSeasonalMmr(data?.data?.seasonal ?? []) };
  } catch (err) {
    if (isAccountNotFoundError(err) && name && tag) {
      const data = await henrikFetch(`/v3/mmr/${region}/${platform}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`);
      return { account: data?.data?.account ?? { puuid, name, tag }, rankHistory: mapSeasonalMmr(data?.data?.seasonal ?? []) };
    }
    throw err;
  }
}

module.exports = { getLeaderboard, getLastMatch, getLastMatches, getRankHistory };

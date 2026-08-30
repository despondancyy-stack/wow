const ROUTING = {
  na: 'americas', latam: 'americas', br: 'americas',
  eu: 'europe', ap: 'asia', kr: 'asia',
};

const QUEUES = {
  0: 'Custom', 400: 'Normal Draft', 420: 'Ranked Solo/Duo', 430: 'Normal Blind',
  440: 'Ranked Flex', 450: 'ARAM', 490: 'Quickplay', 830: 'Co-op vs AI Intro',
  840: 'Co-op vs AI Beginner', 850: 'Co-op vs AI Intermediate', 900: 'URF / ARURF',
  1020: 'One for All', 1300: 'Nexus Blitz', 1400: 'Ultimate Spellbook',
  1700: 'Arena', 1710: 'Arena', 1810: 'Swarm', 1820: 'Swarm', 1830: 'Swarm', 1840: 'Swarm',
  1900: 'Pick URF', 2000: 'Tutorial', 2010: 'Tutorial', 2020: 'Tutorial',
};

function riotError(status, message) { const err = new Error(message); err.status = status; return err; }
function requireKey() {
  if (!process.env.RIOT_API_KEY) throw riotError(503, 'RIOT_API_KEY is not configured; League/TFT activity is unavailable.');
}

async function riotFetch(host, path, query = {}) {
  requireKey();
  const url = new URL(`https://${host}.api.riotgames.com${path}`);
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null) url.searchParams.set(key, value);
  const res = await fetch(url, { headers: { 'X-Riot-Token': process.env.RIOT_API_KEY, Accept: 'application/json' } });
  if (!res.ok) {
    let message = res.statusText;
    try { const body = await res.json(); message = body?.status?.message || message; } catch {}
    throw riotError(res.status, message);
  }
  return res.json();
}

function routing(region) { return ROUTING[region] || 'americas'; }

async function getLeagueLatest(puuid, region) {
  const host = routing(region);
  const ids = await riotFetch(host, `/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids`, { start: 0, count: 1 });
  if (!ids?.[0]) return null;
  const match = await riotFetch(host, `/lol/match/v5/matches/${encodeURIComponent(ids[0])}`);
  const info = match?.info;
  if (!info) return null;
  return {
    game: 'League of Legends', unix: Math.floor(info.gameStartTimestamp / 1000),
    mode: QUEUES[info.queueId] || info.gameMode || `Queue ${info.queueId}`,
    queueId: info.queueId, map: info.mapName || null, matchId: ids[0],
    gameDuration: info.gameDuration, platform: info.platformId || null,
  };
}

async function getTftLatest(puuid, region) {
  const host = routing(region);
  const ids = await riotFetch(host, `/tft/match/v1/matches/by-puuid/${encodeURIComponent(puuid)}/ids`, { start: 0, count: 1 });
  if (!ids?.[0]) return null;
  const match = await riotFetch(host, `/tft/match/v1/matches/${encodeURIComponent(ids[0])}`);
  const info = match?.info;
  if (!info) return null;
  return {
    game: 'Teamfight Tactics', unix: Math.floor(info.game_datetime / 1000),
    mode: info.tft_game_type || info.queue_id || 'TFT',
    queueId: info.queue_id ?? null, map: info.mapId || null, matchId: ids[0],
    gameDuration: info.game_length ?? null, platform: info.platformId || null,
  };
}

async function getRiotActivity(puuid, region) {
  const [lol, tft] = await Promise.allSettled([getLeagueLatest(puuid, region), getTftLatest(puuid, region)]);
  const games = [];
  if (lol.status === 'fulfilled' && lol.value) games.push(lol.value);
  if (tft.status === 'fulfilled' && tft.value) games.push(tft.value);
  games.sort((a, b) => b.unix - a.unix);
  return {
    last: games[0] ?? null,
    league: lol.status === 'fulfilled' ? lol.value : null,
    tft: tft.status === 'fulfilled' ? tft.value : null,
    errors: { league: lol.status === 'rejected' ? lol.reason.message : null, tft: tft.status === 'rejected' ? tft.reason.message : null },
  };
}

module.exports = { getRiotActivity };

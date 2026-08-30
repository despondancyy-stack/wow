require('dotenv').config();
const path = require('node:path');
const express = require('express');
const { ACTS, isLegacyEra, sortBySeasonDesc } = require('./lib/acts');
const { getLeaderboard, getLastMatches, getRankHistory } = require('./lib/henrik');
const { getRiotActivity } = require('./lib/riot');
const { tierName } = require('./lib/tiers');

const app = express();
const PORT = process.env.PORT || 3000;

// Tiny in-memory TTL cache. Cuts repeat requests (reloading the board, re-expanding a row you
// already opened) down to zero extra API calls instead of hitting HenrikDev again, which is
// most of what "fast" and "don't rate-limit" come down to for a page people click around on a
// lot. Not shared across server restarts/processes — fine for this app's scale.
const cache = new Map();
function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = fn().catch((err) => {
    cache.delete(key); // don't cache failures
    throw err;
  });
  cache.set(key, { value, expires: Date.now() + ttlMs });
  return value;
}

if (!process.env.HENRIK_API_KEY) {
  console.warn('[warn] HENRIK_API_KEY is not set in .env — requests will fail. See .env.example.');
}

app.use(express.static(path.join(__dirname, 'public')));

function trackerUrl(name, tag) {
  if (!name || !tag) return null; // anonymized / hidden players have no tracker.gg profile to link to
  return `https://tracker.gg/valorant/profile/riot/${encodeURIComponent(name)}%23${encodeURIComponent(tag)}/overview`;
}

function prettyActShort(short) {
  const m = /^e(\d+)a(\d+)$/i.exec(short || '');
  return m ? `Episode ${m[1]} · Act ${m[2]}` : short;
}

app.get('/api/acts', (req, res) => {
  res.json({ acts: ACTS });
});

app.get('/api/leaderboard', async (req, res) => {
  const { act = '', region, platform = 'pc', size = 100 } = req.query;

  if (!region) {
    res.status(400).json({ error: 'region is required.' });
    return;
  }

  try {
    const board = await cached(
      `board:${act}:${region}:${platform}:${size}`,
      60_000, // leaderboard standings don't move fast enough to justify refetching every load
      () => getLeaderboard(act, { region, platform, size: Number(size) })
    );
    const legacy = isLegacyEra(act);

    const players = (board.players ?? []).map((p) => ({
      rank: p.leaderboard_rank,
      puuid: p.puuid,
      name: p.is_anonymized ? null : p.name,
      tag: p.is_anonymized ? null : p.tag,
      isAnonymized: Boolean(p.is_anonymized),
      tierName: tierName(p.tier, legacy),
      rr: p.rr,
      wins: p.wins,
      trackerUrl: trackerUrl(p.is_anonymized ? null : p.name, p.is_anonymized ? null : p.tag),
    }));

    res.json({ updatedAt: board.updated_at ?? null, players });
  } catch (err) {
    console.error(err);
    res.status(err.status && err.status < 500 ? err.status : 502).json({ error: err.message });
  }
});

app.get('/api/player', async (req, res) => {
  const { puuid, name, tag, region, platform = 'pc' } = req.query;
  if (!puuid || !region) { res.status(400).json({ error: 'puuid and region are required.' }); return; }
  const player = { puuid, name: name || null, tag: tag || null };
  try {
    const [valResult, rankResult, riotResult] = await Promise.all([
      cached(`val-last:${puuid}:${region}`, 30_000, () => getLastMatches(player, region)).catch((err) => ({ __error: err })),
      cached(`rank:${puuid}:${region}:${platform}`, 60_000, () => getRankHistory(player, region, platform)).catch((err) => ({ __error: err })),
      cached(`riot-activity:${puuid}:${region}`, 60_000, () => getRiotActivity(puuid, region)).catch((err) => ({ __error: err })),
    ]);

    const rankOk = rankResult && !rankResult.__error;
    const rankHistory = rankOk ? sortBySeasonDesc(rankResult.rankHistory, (h) => h.seasonShort).map((h) => ({ ...h, label: prettyActShort(h.seasonShort) })) : [];
    const currentAccount = rankOk ? rankResult.account : null;
    const freshTrackerUrl = trackerUrl(currentAccount?.name || name || null, currentAccount?.tag || tag || null);
    const val = valResult && !valResult.__error ? valResult : { last: null, platforms: { pc: null, console: null }, errors: { pc: valResult?.__error?.message, console: valResult?.__error?.message } };
    const riot = riotResult && !riotResult.__error ? riotResult : { last: null, league: null, tft: null, errors: { league: riotResult?.__error?.message, tft: riotResult?.__error?.message } };

    const activity = [
      val.platforms.pc ? { ...val.platforms.pc, game: 'VALORANT', source: 'PC' } : null,
      val.platforms.console ? { ...val.platforms.console, game: 'VALORANT', source: 'Console' } : null,
      riot.league ? { ...riot.league, source: 'League of Legends' } : null,
      riot.tft ? { ...riot.tft, source: 'TFT' } : null,
    ].filter(Boolean).sort((a, b) => b.unix - a.unix);

    res.json({
      puuid, trackerUrl: freshTrackerUrl,
      currentName: currentAccount?.name || null, currentTag: currentAccount?.tag || null,
      lastPlayed: val.last ? { ...val.last } : null,
      lastPlayedError: valResult?.__error ? valResult.__error.message : null,
      valorant: val,
      riot: { last: riot.last, league: riot.league, tft: riot.tft, errors: riot.errors },
      allActivity: activity,
      rankHistory, rankHistoryError: !rankOk ? rankResult?.__error?.message : null,
    });
  } catch (err) { console.error(err); res.status(502).json({ error: err.message }); }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});

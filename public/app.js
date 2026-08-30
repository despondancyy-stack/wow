const actSelect = document.getElementById('act-select');
const regionSelect = document.getElementById('region-select');
const platformSelect = document.getElementById('platform-select');
const sizeSelect = document.getElementById('size-select');
const loadBtn = document.getElementById('load-btn');
const statusText = document.getElementById('status-text');
const boardBody = document.getElementById('board-body');

const playerCache = new Map();

init();

async function init() {
  const res = await fetch('/api/acts');
  const data = await res.json();
  actSelect.innerHTML = data.acts.map((a) => `<option value="${a.value}">${escapeHtml(a.label)}</option>`).join('');

  loadBtn.addEventListener('click', loadLeaderboard);
  loadLeaderboard();
}

async function loadLeaderboard() {
  const act = actSelect.value;
  const region = regionSelect.value;
  const platform = platformSelect.value;
  const size = sizeSelect.value;

  loadBtn.disabled = true;
  statusText.textContent = 'Loading…';
  boardBody.innerHTML = `<tr><td colspan="7">Loading…</td></tr>`;

  const params = new URLSearchParams({ act, region, platform, size });

  try {
    const res = await fetch(`/api/leaderboard?${params}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load leaderboard.');

    statusText.textContent = `Showing ${data.players.length} players — ${actSelect.options[actSelect.selectedIndex].text} — ${region.toUpperCase()} — ${platform.toUpperCase()}`;
    renderBoard(data.players);
  } catch (err) {
    boardBody.innerHTML = `<tr><td colspan="7" class="error-text">${escapeHtml(err.message)}</td></tr>`;
    statusText.textContent = 'Failed to load.';
  } finally {
    loadBtn.disabled = false;
  }
}

function renderBoard(players) {
  if (!players.length) {
    boardBody.innerHTML = `<tr><td colspan="7">No leaderboard data for this act/region/platform.</td></tr>`;
    return;
  }

  boardBody.innerHTML = '';
  for (const p of players) {
    const row = document.createElement('tr');
    row.className = 'player-row';

    const displayName = p.isAnonymized
      ? `<span class="anon-name">Hidden Player</span>`
      : `${escapeHtml(p.name)}<span class="tag">#${escapeHtml(p.tag)}</span>`;

    // The tracker link is NOT written out here as a plain href. This leaderboard row's
    // name/tag is a point-in-time snapshot (especially for older acts) — a player who has
    // since renamed would produce a dead tracker.gg link if we linked to it directly. Instead
    // the button below resolves the player's *current* Riot ID by puuid on click (see
    // openTracker/fetchPlayerDetail) and opens the up-to-date profile.
    const trackerCell = p.trackerUrl
      ? `<button type="button" class="tracker-link" data-role="tracker">Tracker ↗</button>`
      : `<span class="tracker-disabled">—</span>`;

    row.innerHTML = `
      <td class="rank-cell">#${p.rank}</td>
      <td>${displayName}</td>
      <td>${escapeHtml(p.tierName)}</td>
      <td>${p.rr}</td>
      <td>${p.wins}</td>
      <td data-role="lastseen">Click to check</td>
      <td>${trackerCell}</td>
    `;
    row.addEventListener('click', () => toggleDetail(row, p));

    const trackerBtn = row.querySelector('[data-role="tracker"]');
    if (trackerBtn) {
      trackerBtn.addEventListener('click', (event) => openTracker(event, trackerBtn, row, p));
    }

    boardBody.appendChild(row);
  }
}

// Shared by the row-expand flow and the Tracker button: resolves + caches the player's
// current name/tag, last match, and rank history in a single request keyed by puuid (so
// clicking Tracker first, then expanding the row, doesn't trigger a second API call).
async function fetchPlayerDetail(player, region, platform) {
  const cacheKey = `${player.puuid}#${region}#${platform}`;
  let detail = playerCache.get(cacheKey);
  if (!detail) {
    // name/tag are sent as a fallback hint — the server prefers puuid but will retry
    // via name/tag if HenrikDev hasn't cached this puuid internally yet.
    const params = new URLSearchParams({ puuid: player.puuid, region, platform });
    if (player.name && player.tag) {
      params.set('name', player.name);
      params.set('tag', player.tag);
    }
    const res = await fetch(`/api/player?${params}`);
    detail = await res.json();
    if (!res.ok) throw new Error(detail.error || 'Failed to load player detail.');
    playerCache.set(cacheKey, detail);
  }
  return detail;
}

async function openTracker(event, btn, row, player) {
  event.stopPropagation(); // don't also toggle the detail row
  const region = regionSelect.value;
  const platform = platformSelect.value;
  const originalLabel = btn.textContent;

  btn.disabled = true;
  btn.textContent = 'Loading…';

  let detail = null;
  try {
    detail = await fetchPlayerDetail(player, region, platform);
  } catch {
    // Swallow — we still have the leaderboard snapshot's link as a fallback below.
  }

  const url = detail?.trackerUrl || player.trackerUrl;
  if (url) {
    window.open(url, '_blank', 'noopener');
    if (detail) updateLastSeenCell(row, detail);
    btn.textContent = originalLabel;
    btn.disabled = false;
  } else {
    btn.textContent = 'Unavailable';
    setTimeout(() => {
      btn.textContent = originalLabel;
      btn.disabled = false;
    }, 1500);
  }
}

async function toggleDetail(row, player) {
  const existing = row.nextElementSibling;
  if (existing && existing.classList.contains('detail-row')) {
    existing.remove();
    return;
  }

  document.querySelectorAll('tr.detail-row').forEach((el) => el.remove());

  const detailRow = document.createElement('tr');
  detailRow.className = 'detail-row';
  detailRow.innerHTML = `<td colspan="7">Loading complete Riot account activity (VAL PC + Console + League + TFT) + rank history…</td>`;
  row.after(detailRow);

  const region = regionSelect.value;
  const platform = platformSelect.value;

  try {
    const detail = await fetchPlayerDetail(player, region, platform);
    updateLastSeenCell(row, detail);
    renderDetail(detailRow, row, detail);
  } catch (err) {
    detailRow.innerHTML = `<td colspan="7" class="error-text">${escapeHtml(err.message)}</td>`;
  }
}

function updateLastSeenCell(row, detail) {
  const lastSeenCell = row.querySelector('[data-role="lastseen"]');
  if (!lastSeenCell) return;
  if (detail.lastPlayed) {
    lastSeenCell.textContent = timeAgo(detail.lastPlayed.unix);
  } else {
    lastSeenCell.textContent = detail.lastPlayedError ? 'Unavailable' : 'No recent matches';
  }
}

function renderDetail(detailRow, row, detail) {
  let renamedNote = '';
  if (detail.currentName && detail.currentTag) {
    const shownName = row.querySelector('td:nth-child(2)')?.textContent?.trim() || '';
    const currentFull = `${detail.currentName}#${detail.currentTag}`;
    if (shownName && !shownName.startsWith(detail.currentName)) renamedNote = `<div class="muted" style="margin-top:0.3rem;">Current Riot ID: ${escapeHtml(currentFull)}</div>`;
  }

  const allActivityHtml = detail.allActivity?.length
    ? detail.allActivity.map((a) => `<div class="act-chip"><span class="chip-act">${escapeHtml(a.game)}</span><span class="chip-rank">${escapeHtml(a.source || '')}</span><span class="chip-record">${escapeHtml(a.mode || 'Unknown mode')} · ${new Date(a.unix * 1000).toLocaleString()}</span></div>`).join('')
    : `<span class="muted">No cross-game activity was returned.</span>`;

  const valPc = detail.valorant?.platforms?.pc;
  const valConsole = detail.valorant?.platforms?.console;
  const league = detail.riot?.league;
  const tft = detail.riot?.tft;
  const activityErrors = detail.riot?.errors || {};

  const latest = detail.allActivity?.[0];
  const lastLine = latest
    ? `${escapeHtml(latest.game)} · ${escapeHtml(latest.source || '')} · ${escapeHtml(latest.mode || 'Unknown mode')} · ${new Date(latest.unix * 1000).toLocaleString()} (${timeAgo(latest.unix)})`
    : 'No activity found.';

  const historyHtml = detail.rankHistory?.length
    ? detail.rankHistory.map((h) => `<div class="act-chip"><span class="chip-act">${escapeHtml(h.label)}</span><span class="chip-rank">${escapeHtml(h.tierName)}</span>${h.wins != null ? `<span class="chip-record">${h.wins}W / ${h.games}G</span>` : ''}</div>`).join('')
    : `<span class="muted">${detail.rankHistoryError ? `Rank history unavailable: ${escapeHtml(detail.rankHistoryError)}` : 'No act history on record.'}</span>`;

  const rowFor = (label, item, error) => item
    ? `<div class="act-chip"><span class="chip-act">${escapeHtml(label)}</span><span class="chip-rank">${escapeHtml(item.mode || 'Unknown mode')}</span><span class="chip-record">${new Date(item.unix * 1000).toLocaleString()}</span></div>`
    : `<div class="muted">${escapeHtml(label)}: ${escapeHtml(error || 'No match found')}</div>`;

  detailRow.innerHTML = `
    <td colspan="7">
      <div class="detail-block">
        <h3>Last Riot Account Activity — EVER AVAILABLE TO THESE APIs</h3>
        <div>${lastLine}</div>
        ${renamedNote}
        <div class="muted" style="margin-top:.4rem;">This compares the newest returned match across VALORANT PC, VALORANT Console, League of Legends, and TFT. It is not a literal guarantee of lifetime activity if Riot's match-history retention/API limits do not expose an older game.</div>
      </div>
      <div class="detail-block">
        <h3>Game-by-Game Last Activity</h3>
        <div class="act-history-list">
          ${rowFor('VALORANT PC', valPc, detail.valorant?.errors?.pc)}
          ${rowFor('VALORANT Console', valConsole, detail.valorant?.errors?.console)}
          ${rowFor('League of Legends', league, activityErrors.league)}
          ${rowFor('Teamfight Tactics', tft, activityErrors.tft)}
        </div>
      </div>
      <div class="detail-block">
        <h3>All Returned Cross-Game Activity</h3>
        <div class="act-history-list">${allActivityHtml}</div>
      </div>
      <div class="detail-block">
        <h3>VALORANT Rank History</h3>
        <div class="act-history-list">${historyHtml}</div>
      </div>
    </td>
  `;
}
function timeAgo(unixSeconds) {
  if (!unixSeconds) return 'Unknown';
  const diffMs = Date.now() - unixSeconds * 1000;
  const minutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const months = Math.floor(days / 30);

  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 30) return `${days}d ago`;
  return `${months}mo ago`;
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

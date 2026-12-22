import { WIND_NAMES } from '../engine/tiles.js';
import { MahjongGame } from '../engine/gameState.js';
import {
  TUTOR_LEVELS,
  getAllowedTutorLevels,
  getTutorLevelMeta,
} from '../engine/tutorLevels.js';
import { playSound } from './sound.js';
import { createP2PHostSession, createP2PGuestSession } from '../net/p2pRoomClient.js';
import {
  renderMahjongTable,
  renderTutorSidebar,
  renderHoverPreviewSlot,
  renderRoundOverModal,
} from './tableRenderer.js';

function tutorOptionsHtml(levels, selected) {
  return levels
    .map((l) => `<option value="${l.id}" ${l.id === selected ? 'selected' : ''}>${l.label}</option>`)
    .join('');
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function createMultiplayerView({
  getBeginnerLabels,
  setBeginnerLabels,
  getSoundEnabled,
  setSoundEnabled,
  initialRoomCode = '',
  onSaveReview = null,
  onOpenReview = null,
}) {
  const root = document.createElement('div');
  let subMode = 'online'; // 'online' | 'local'
  let userPickedSubMode = false;
  let hasBackendServer = null; // null = unknown, true = Node backend live, false = static host (GitHub Pages)
  let autoSort = true;

  // ---------- Online Room State ----------
  let transportMode = 'detecting'; // 'detecting' | 'server' | 'p2p'
  let serverInfo = { port: 8080, lanUrls: [] };
  let openRooms = [];
  let onlineError = '';
  let onlineNotice = '';
  let onlineBusy = ''; // '' | 'creating' | 'joining'
  let sseStatus = ''; // '' | 'connecting' | 'connected' | 'reconnecting'
  let session = null; // { code, playerId, mode: 'server'|'p2p', ... }
  let p2pSession = null;
  let roomView = null;
  let eventSource = null;
  let joinCodeDraft = (initialRoomCode || '').toUpperCase().slice(0, 4);
  let createNameDraft = 'Host';
  let joinNameDraft = 'Guest';
  let createTutorDraft = 'full';
  let joinTutorDraft = 'full';
  let createMaxTutorDraft = 'full';
  let createVariantDraft = 'singapore';
  let createSpeedDraft = 1650;
  let onlineRevealHint = false;
  let onlineHoveredTile = null;
  let onlineRoundModalShownForTurn = -1;
  let onlineRoundReviewSavedForTurn = -1;

  // ---------- Pass & Play State ----------
  let localHumanCount = 2;
  let localVariant = 'singapore';
  let localPlayers = [
    { name: 'Player 1', tutorLevel: 'full' },
    { name: 'Player 2', tutorLevel: 'nudge' },
    { name: 'Player 3', tutorLevel: 'ondemand' },
    { name: 'Player 4', tutorLevel: 'minimal' },
  ];
  let localSpeedMs = 1650;
  let localGame = null;
  let localAITimer = null;
  let localActiveSeat = 0; // Whose hand is shown on bottom
  let localNeedsCurtain = false;
  let localRevealHint = false;
  let localHoveredTile = null;
  let localRoundModalShown = false;

  // ---------- DOM Containers ----------
  const modeBar = document.createElement('div');
  modeBar.className = 'mp-mode-bar';
  const body = document.createElement('div');
  const roundModal = document.createElement('div');
  roundModal.className = 'modal-backdrop hidden';

  root.appendChild(modeBar);
  root.appendChild(body);
  root.appendChild(roundModal);

  function renderModeBar() {
    modeBar.innerHTML = `
      <div class="mp-mode-switch">
        <button type="button" class="mp-mode-btn ${subMode === 'online' ? 'is-active' : ''}" data-mode="online">
          🌐 Online / LAN Room (1–4 Players)
        </button>
        <button type="button" class="mp-mode-btn ${subMode === 'local' ? 'is-active' : ''}" data-mode="local">
          🤝 Pass &amp; Play (Same Device)
        </button>
      </div>
      <div class="small muted">Empty seats are automatically filled by AI agents. Each player can pick their own Tutor assistance level.</div>
    `;
    modeBar.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        userPickedSubMode = true;
        subMode = btn.dataset.mode;
        onlineError = '';
        render();
      });
    });
  }

  function buildInviteUrl(code) {
    const u = new URL(window.location.href);
    u.search = `?room=${encodeURIComponent(code)}`;
    u.hash = '';
    return u.toString();
  }

  function connChipLabel() {
    if (sseStatus === 'connecting') return '○ Connecting…';
    if (sseStatus === 'reconnecting') return '○ Reconnecting…';
    return transportMode === 'p2p' ? '● Live P2P' : '● Live';
  }

  // ---------- ONLINE / LAN HELPERS ----------
  async function loadServerAndRooms() {
    // Skip local Node API probe on static GitHub Pages host to avoid unnecessary 404s
    if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
      hasBackendServer = false;
      transportMode = 'p2p';
      if (subMode === 'online' && !session) {
        renderOnlineSetup();
      }
      return;
    }

    try {
      const [infoRes, roomsRes] = await Promise.all([
        apiJson('/api/info'),
        apiJson('/api/rooms'),
      ]);
      if (infoRes && typeof infoRes.port === 'number') {
        hasBackendServer = true;
        transportMode = 'server';
        serverInfo = infoRes;
        openRooms = roomsRes.rooms || [];
        if (subMode === 'online' && !session) {
          renderOnlineSetup();
        }
        return;
      }
      throw new Error('Static host');
    } catch {
      hasBackendServer = false;
      transportMode = 'p2p';
      if (subMode === 'online' && !session) {
        renderOnlineSetup();
      }
    }
  }

  function closeSSE() {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    sseStatus = '';
  }

  function applyIncomingView(nextView) {
    const prevPhase = roomView && roomView.game ? roomView.game.phase : null;
    const prevTurn = roomView && roomView.game ? roomView.game.turnNumber : -1;
    const prevCurrent = roomView && roomView.game ? roomView.game.currentPlayer : -1;
    const prevDrawnId = roomView && roomView.game && roomView.game.drawnTile ? roomView.game.drawnTile.id : null;
    roomView = nextView;

    if (roomView.game) {
      if (roomView.game.turnNumber !== prevTurn || roomView.game.currentPlayer !== prevCurrent) {
        onlineRevealHint = false;
        onlineHoveredTile = null;
      }
      const newDrawnId = roomView.game.drawnTile ? roomView.game.drawnTile.id : null;
      if (roomView.game.phase === 'round_over' && prevPhase !== 'round_over') {
        playSound('win', getSoundEnabled());
      } else if (roomView.myPendingClaims && (!prevPhase || prevPhase !== 'claim_window')) {
        playSound('claim', getSoundEnabled());
      } else if (
        roomView.game.phase === 'player_turn' &&
        roomView.game.currentPlayer === roomView.mySeat &&
        newDrawnId !== null &&
        newDrawnId !== prevDrawnId
      ) {
        playSound('draw', getSoundEnabled());
      }
    }
    if (subMode === 'online') renderOnlineActive();
  }

  function updateConnChip(status) {
    sseStatus = status;
    const chip = body.querySelector('#mp-conn-chip');
    if (chip) chip.textContent = connChipLabel();
  }

  function connectSSE() {
    closeSSE();
    if (!session || session.mode !== 'server') return;
    const url = `/api/rooms/${encodeURIComponent(session.code)}/events?playerId=${encodeURIComponent(session.playerId)}`;
    const es = new EventSource(url);
    eventSource = es;

    es.onopen = () => updateConnChip('connected');

    es.addEventListener('update', (ev) => {
      try {
        applyIncomingView(JSON.parse(ev.data));
      } catch {
        // ignore parse error
      }
    });

    es.onerror = () => updateConnChip('reconnecting');
  }

  async function ensureTransportDetected() {
    if (transportMode === 'detecting') {
      await loadServerAndRooms();
    }
  }

  async function handleCreateRoom() {
    if (onlineBusy) return;
    onlineError = '';
    onlineBusy = 'creating';
    renderOnlineSetup();

    try {
      await ensureTransportDetected();
      if (transportMode === 'server') {
        const res = await apiJson('/api/rooms', {
          method: 'POST',
          body: JSON.stringify({
            playerName: createNameDraft,
            tutorLevel: createTutorDraft,
            tutorMaxLevel: createMaxTutorDraft,
            variant: createVariantDraft,
            aiSpeedMs: createSpeedDraft,
          }),
        });
        session = { mode: 'server', code: res.code, playerId: res.playerId };
        roomView = res.view;
        onlineNotice = '';
        connectSSE();
      } else {
        const host = await createP2PHostSession({
          playerName: createNameDraft,
          tutorLevel: createTutorDraft,
          tutorMaxLevel: createMaxTutorDraft,
          variant: createVariantDraft,
          aiSpeedMs: createSpeedDraft,
          onUpdate: (v) => applyIncomingView(v),
          onStatus: (st) => updateConnChip(st),
          onError: (msg) => {
            onlineNotice = msg;
            if (subMode === 'online' && roomView) renderOnlineActive();
          },
        });
        p2pSession = host;
        session = { mode: 'p2p', code: host.code, playerId: host.playerId };
        roomView = host.initialView;
        onlineNotice = '';
      }
      onlineBusy = '';
      renderOnlineActive();
    } catch (err) {
      onlineBusy = '';
      onlineError = err.message;
      renderOnlineSetup();
    }
  }

  async function handleJoinRoom(codeOverride = null) {
    if (onlineBusy) return;
    onlineError = '';
    const code = (codeOverride || joinCodeDraft || '').trim().toUpperCase();
    if (code.length !== 4) {
      onlineError = 'Enter a 4-character room code (e.g., K7MP).';
      renderOnlineSetup();
      return;
    }

    onlineBusy = 'joining';
    renderOnlineSetup();

    try {
      await ensureTransportDetected();
      if (transportMode === 'server') {
        const res = await apiJson(`/api/rooms/${encodeURIComponent(code)}/join`, {
          method: 'POST',
          body: JSON.stringify({
            playerName: joinNameDraft,
            tutorLevel: joinTutorDraft,
          }),
        });
        session = { mode: 'server', code: res.code, playerId: res.playerId };
        roomView = res.view;
        onlineNotice = '';
        connectSSE();
      } else {
        const guest = await createP2PGuestSession({
          code,
          playerName: joinNameDraft,
          tutorLevel: joinTutorDraft,
          onUpdate: (v) => applyIncomingView(v),
          onStatus: (st) => updateConnChip(st),
          onActionError: (msg) => {
            onlineNotice = msg;
            if (subMode === 'online' && roomView) renderOnlineActive();
          },
          onDisconnect: (reason) => {
            p2pSession = null;
            session = null;
            roomView = null;
            onlineError = reason || 'Disconnected from host.';
            roundModal.classList.add('hidden');
            render();
          },
        });
        p2pSession = guest;
        session = { mode: 'p2p', code: guest.code, playerId: guest.playerId };
        roomView = guest.initialView;
        onlineNotice = '';
      }
      onlineBusy = '';
      renderOnlineActive();
    } catch (err) {
      onlineBusy = '';
      onlineError = err.message;
      renderOnlineSetup();
    }
  }

  async function handleLeaveRoom() {
    if (!session) return;
    const oldSession = session;
    const oldP2P = p2pSession;
    closeSSE();
    session = null;
    p2pSession = null;
    roomView = null;
    onlineRevealHint = false;
    onlineHoveredTile = null;
    onlineNotice = '';
    onlineRoundModalShownForTurn = -1;
    onlineRoundReviewSavedForTurn = -1;
    roundModal.classList.add('hidden');
    if (oldSession.mode === 'p2p' && oldP2P) {
      oldP2P.leave();
    } else {
      try {
        await apiJson(`/api/rooms/${encodeURIComponent(oldSession.code)}/leave`, {
          method: 'POST',
          body: JSON.stringify({ playerId: oldSession.playerId }),
        });
      } catch {
        // ignore
      }
      loadServerAndRooms();
    }
    render();
  }

  async function sendOnlineSettings(patch) {
    if (!session) return;
    try {
      if (session.mode === 'p2p' && p2pSession) {
        const nextView = await p2pSession.updateSettings(patch);
        if (nextView) roomView = nextView;
        renderOnlineActive();
      } else {
        const res = await apiJson(`/api/rooms/${encodeURIComponent(session.code)}/settings`, {
          method: 'POST',
          body: JSON.stringify({ playerId: session.playerId, ...patch }),
        });
        roomView = res.view;
        renderOnlineActive();
      }
    } catch (err) {
      onlineError = err.message;
      renderOnlineActive();
    }
  }

  async function sendOnlineAction(payload) {
    if (!session) return;
    try {
      if (session.mode === 'p2p' && p2pSession) {
        const nextView = await p2pSession.performAction(payload);
        if (nextView) roomView = nextView;
      } else {
        const res = await apiJson(`/api/rooms/${encodeURIComponent(session.code)}/action`, {
          method: 'POST',
          body: JSON.stringify({ playerId: session.playerId, ...payload }),
        });
        roomView = res.view;
      }
      if (payload.type === 'discard') playSound('clack', getSoundEnabled());
      if (payload.type === 'claim' || payload.type === 'concealed_kong' || payload.type === 'added_kong') {
        playSound('claim', getSoundEnabled());
      }
      if (payload.type === 'next_round') {
        roundModal.classList.add('hidden');
        onlineRoundModalShownForTurn = -1;
        onlineRoundReviewSavedForTurn = -1;
      }
      renderOnlineActive();
    } catch (err) {
      onlineNotice = err.message;
      renderOnlineActive();
    }
  }

  function renderTutorLegend() {
    const legend = document.createElement('div');
    legend.className = 'tutor-legend-grid';
    TUTOR_LEVELS.forEach((lvl) => {
      const item = document.createElement('div');
      item.className = 'tutor-legend-card';
      item.innerHTML = `
        <div class="tutor-legend-title">${lvl.label}</div>
        <div class="small muted">${lvl.description}</div>
      `;
      legend.appendChild(item);
    });
    return legend;
  }

  function renderOnlineSetup() {
    const isP2P = transportMode === 'p2p';
    const isCreating = onlineBusy === 'creating';
    const isJoining = onlineBusy === 'joining';
    const modeBanner = isP2P
      ? `<div class="mp-alert" style="border-color:rgba(40,163,108,0.45); background:var(--emerald-bg); color:#b9f7d7;"><strong>Live Peer-to-Peer Multiplayer Ready</strong> — play with up to 4 friends anywhere via 4-letter room code or invite link (no server required).</div>`
      : '';

    body.innerHTML = `
      ${onlineError ? `<div class="mp-alert mp-alert--error">${onlineError}</div>` : ''}
      ${modeBanner}
      <div class="mp-setup-grid">
        <div class="mp-card">
          <h3>Create a Multiplayer Table</h3>
          <p class="small muted" style="margin-top:0;">${isP2P ? 'Host 1–4 players on any phone, tablet, or laptop. Any empty seat is filled by an AI agent automatically.' : 'Host 1–4 players via browser tabs or phones on the same Wi-Fi. Any empty seat is played by an AI agent automatically.'}</p>
          <div class="mp-form-grid">
            <label class="mp-field">
              <span>Your Name</span>
              <input class="text-input" id="create-name" maxlength="24" value="${createNameDraft}" />
            </label>
            <label class="mp-field">
              <span>Your Tutor Level</span>
              <select class="select-input" id="create-tutor">${tutorOptionsHtml(TUTOR_LEVELS, createTutorDraft)}</select>
            </label>
            <label class="mp-field">
              <span>Max Tutor Allowed (Room Ceiling)</span>
              <select class="select-input" id="create-max-tutor">${tutorOptionsHtml(TUTOR_LEVELS, createMaxTutorDraft)}</select>
            </label>
            <label class="mp-field">
              <span>Ruleset</span>
              <select class="select-input" id="create-variant">
                <option value="singapore" ${createVariantDraft === 'singapore' ? 'selected' : ''}>Singapore (148 Tiles · 1–5 Tai)</option>
                <option value="classic" ${createVariantDraft === 'classic' ? 'selected' : ''}>Classic HK (136 Tiles)</option>
              </select>
            </label>
            <label class="mp-field">
              <span>AI Agent Speed</span>
              <select class="select-input" id="create-speed">
                <option value="2600" ${createSpeedDraft === 2600 ? 'selected' : ''}>Relaxed (2.6s)</option>
                <option value="1650" ${createSpeedDraft === 1650 ? 'selected' : ''}>Normal (1.6s)</option>
                <option value="700" ${createSpeedDraft === 700 ? 'selected' : ''}>Fast (0.7s)</option>
              </select>
            </label>
          </div>
          <button type="button" class="btn btn--primary" id="btn-create-room" style="margin-top:14px; width:100%;" ${onlineBusy ? 'disabled' : ''}>${isCreating ? 'Creating Room…' : 'Create Room →'}</button>
        </div>

        <div class="mp-card">
          <h3>Join an Existing Table</h3>
          <p class="small muted" style="margin-top:0;">${isP2P ? 'Enter your friend\'s 4-character room code (or open their invite link).' : 'Enter a friend\'s 4-character room code or pick an open table below.'}</p>
          <div class="mp-form-grid">
            <label class="mp-field">
              <span>Room Code</span>
              <input class="text-input text-input--code" id="join-code" maxlength="4" placeholder="ABCD" value="${joinCodeDraft}" />
            </label>
            <label class="mp-field">
              <span>Your Name</span>
              <input class="text-input" id="join-name" maxlength="24" value="${joinNameDraft}" />
            </label>
            <label class="mp-field" style="grid-column: 1 / -1;">
              <span>Your Tutor Level</span>
              <select class="select-input" id="join-tutor">${tutorOptionsHtml(TUTOR_LEVELS, joinTutorDraft)}</select>
            </label>
          </div>
          <button type="button" class="btn btn--emerald" id="btn-join-room" style="margin-top:14px; width:100%;" ${onlineBusy ? 'disabled' : ''}>${isJoining ? 'Connecting…' : 'Join Room'}</button>

          ${
            isP2P
              ? `<div class="mp-open-rooms"><div class="small muted" style="line-height:1.45;"><strong>How it works:</strong> The host's browser runs the game and AI agents over encrypted WebRTC peer-to-peer. Keep the host tab open during the match!</div></div>`
              : `<div class="mp-open-rooms">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <strong class="small">Open Tables on This Server</strong>
                    <button type="button" class="btn btn--ghost btn--sm" id="btn-refresh-rooms">Refresh</button>
                  </div>
                  <div id="open-rooms-list"></div>
                </div>`
          }
        </div>
      </div>

      <div class="mp-card" style="margin-top:16px;">
        <h3 style="margin-bottom:10px;">Tutor Assistance Levels Guide</h3>
        <div id="tutor-legend-slot"></div>
      </div>
    `;

    body.querySelector('#tutor-legend-slot').appendChild(renderTutorLegend());

    const listEl = body.querySelector('#open-rooms-list');
    if (listEl) {
      if (openRooms.length === 0) {
        listEl.innerHTML = `<div class="small muted">No open rooms right now — create one on the left!</div>`;
      } else {
        openRooms.forEach((r) => {
          const row = document.createElement('div');
          row.className = 'open-room-row';
          row.innerHTML = `
            <div>
              <strong>${r.code}</strong> · ${r.hostName}
              <div class="small muted">${r.humanCount}/4 humans · ${r.aiFillCount} AI fill · ${r.variant === 'classic' ? 'Classic HK' : 'Singapore'} · Max tutor: ${getTutorLevelMeta(r.tutorMaxLevel).shortLabel}</div>
            </div>
            <button type="button" class="btn btn--sm btn--primary">Join</button>
          `;
          row.querySelector('button').addEventListener('click', () => handleJoinRoom(r.code));
          listEl.appendChild(row);
        });
      }
    }

    body.querySelector('#create-name').addEventListener('input', (e) => { createNameDraft = e.target.value; });
    body.querySelector('#create-tutor').addEventListener('change', (e) => { createTutorDraft = e.target.value; });
    body.querySelector('#create-max-tutor').addEventListener('change', (e) => { createMaxTutorDraft = e.target.value; });
    body.querySelector('#create-variant').addEventListener('change', (e) => { createVariantDraft = e.target.value; });
    body.querySelector('#create-speed').addEventListener('change', (e) => { createSpeedDraft = Number(e.target.value); });
    body.querySelector('#join-code').addEventListener('input', (e) => {
      joinCodeDraft = e.target.value.toUpperCase().slice(0, 4);
      e.target.value = joinCodeDraft;
    });
    body.querySelector('#join-name').addEventListener('input', (e) => { joinNameDraft = e.target.value; });
    body.querySelector('#join-tutor').addEventListener('change', (e) => { joinTutorDraft = e.target.value; });
    body.querySelector('#btn-create-room').addEventListener('click', handleCreateRoom);
    body.querySelector('#btn-join-room').addEventListener('click', () => handleJoinRoom());
    const refreshBtn = body.querySelector('#btn-refresh-rooms');
    if (refreshBtn) refreshBtn.addEventListener('click', loadServerAndRooms);
  }

  function renderOnlineLobby() {
    const inviteUrl = buildInviteUrl(roomView.code);
    const isP2P = session && session.mode === 'p2p';
    const lanHint = isP2P
      ? `Share the code or invite link: <code>${inviteUrl}</code> (keep the host tab open during play)`
      : serverInfo.lanUrls && serverInfo.lanUrls.length > 0
        ? `Friends on your Wi-Fi can open: <code>${serverInfo.lanUrls[0]}/?room=${roomView.code}</code>`
        : `Share this URL or open a second tab at <code>${inviteUrl}</code>`;
    const allowedLevels = getAllowedTutorLevels(roomView.tutorMaxLevel);

    body.innerHTML = `
      <div class="mp-card">
        <div class="lobby-header">
          <div>
            <div class="small muted">Room Code</div>
            <div class="room-code-display">${roomView.code}</div>
            <div class="small muted" style="margin-top:4px;">${lanHint}</div>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
            <span class="conn-chip" id="mp-conn-chip">${connChipLabel()}</span>
            <button type="button" class="btn btn--sm" id="btn-copy-invite">Copy Invite Link</button>
            <button type="button" class="btn btn--ghost btn--sm" id="btn-leave-room">Leave Room</button>
          </div>
        </div>

        ${onlineNotice ? `<div class="mp-alert">${onlineNotice}</div>` : ''}

        <div class="lobby-seats-grid">
          ${roomView.seats
            .map(
              (s) => `
              <div class="lobby-seat-card ${s.isHuman ? 'is-human' : 'is-ai'} ${s.isMe ? 'is-me' : ''}">
                <div class="lobby-seat-top">
                  <span class="seat-wind-chip">${s.wind[0]}</span>
                  <strong>${s.wind} Seat</strong>
                  ${s.isHost ? '<span class="seat-role-chip seat-role-chip--host">Host</span>' : ''}
                  ${s.isMe ? '<span class="seat-role-chip seat-role-chip--human">You</span>' : ''}
                </div>
                <div class="lobby-seat-name">${s.isHuman ? s.name : 'AI Agent (Auto-Fill)'}</div>
                <div class="small muted">
                  ${s.isHuman ? `Tutor: <strong>${getTutorLevelMeta(s.tutorLevel).label}</strong>` : 'Fills seat automatically when game starts'}
                </div>
              </div>
            `
            )
            .join('')}
        </div>

        <div class="lobby-controls">
          <label class="mp-field">
            <span>Your Tutor Assistance Level</span>
            <select class="select-input" id="lobby-my-tutor">
              ${tutorOptionsHtml(allowedLevels, roomView.effectiveTutorLevel)}
            </select>
          </label>
          ${
            roomView.isHost
              ? `
                <label class="mp-field">
                  <span>Room Tutor Ceiling (Max Allowed)</span>
                  <select class="select-input" id="lobby-max-tutor">
                    ${tutorOptionsHtml(TUTOR_LEVELS, roomView.tutorMaxLevel)}
                  </select>
                </label>
                <label class="mp-field">
                  <span>Ruleset</span>
                  <select class="select-input" id="lobby-variant">
                    <option value="singapore" ${roomView.variant === 'singapore' ? 'selected' : ''}>Singapore (148 · 1–5 Tai)</option>
                    <option value="classic" ${roomView.variant === 'classic' ? 'selected' : ''}>Classic HK (136)</option>
                  </select>
                </label>
                <label class="mp-field">
                  <span>AI Agent Speed</span>
                  <select class="select-input" id="lobby-speed">
                    <option value="2600" ${roomView.aiSpeedMs === 2600 ? 'selected' : ''}>Relaxed (2.6s)</option>
                    <option value="1650" ${roomView.aiSpeedMs === 1650 ? 'selected' : ''}>Normal (1.6s)</option>
                    <option value="700" ${roomView.aiSpeedMs === 700 ? 'selected' : ''}>Fast (0.7s)</option>
                  </select>
                </label>
              `
              : `<div class="small muted" style="align-self:end; padding-bottom:8px;">Host policy caps Tutor at <strong>${getTutorLevelMeta(roomView.tutorMaxLevel).label}</strong>. Waiting for host to start…</div>`
          }
        </div>

        ${
          roomView.isHost
            ? `<div style="margin-top:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <span class="small muted">${roomView.humanCount} human player${roomView.humanCount === 1 ? '' : 's'} joined · <strong>${roomView.aiFillCount} AI agent${roomView.aiFillCount === 1 ? '' : 's'}</strong> will fill the rest.</span>
                <button type="button" class="btn btn--primary btn--lg" id="btn-start-mp">Start Game (${roomView.humanCount} Human${roomView.humanCount === 1 ? '' : 's'} + ${roomView.aiFillCount} AI) →</button>
              </div>`
            : ''
        }
      </div>
    `;

    body.querySelector('#btn-copy-invite').addEventListener('click', async () => {
      const targetUrl = inviteUrl;
      try {
        await navigator.clipboard.writeText(targetUrl);
        onlineNotice = `Copied invite link: ${targetUrl}`;
      } catch {
        onlineNotice = `Share this link: ${targetUrl}`;
      }
      renderOnlineLobby();
    });
    body.querySelector('#btn-leave-room').addEventListener('click', handleLeaveRoom);
    body.querySelector('#lobby-my-tutor').addEventListener('change', (e) => {
      sendOnlineSettings({ tutorLevel: e.target.value });
    });

    if (roomView.isHost) {
      body.querySelector('#lobby-max-tutor').addEventListener('change', (e) => {
        sendOnlineSettings({ tutorMaxLevel: e.target.value });
      });
      body.querySelector('#lobby-variant').addEventListener('change', (e) => {
        sendOnlineSettings({ variant: e.target.value });
      });
      body.querySelector('#lobby-speed').addEventListener('change', (e) => {
        sendOnlineSettings({ aiSpeedMs: Number(e.target.value) });
      });
      body.querySelector('#btn-start-mp').addEventListener('click', async () => {
        try {
          if (session.mode === 'p2p' && p2pSession) {
            const nextView = await p2pSession.startGame();
            if (nextView) roomView = nextView;
          } else {
            const res = await apiJson(`/api/rooms/${encodeURIComponent(session.code)}/start`, {
              method: 'POST',
              body: JSON.stringify({ playerId: session.playerId }),
            });
            roomView = res.view;
          }
          renderOnlineActive();
        } catch (err) {
          onlineNotice = err.message;
          renderOnlineLobby();
        }
      });
    }
  }

  function renderOnlineGame() {
    const allowedLevels = getAllowedTutorLevels(roomView.tutorMaxLevel);
    const labelsOn = getBeginnerLabels();
    const soundOn = getSoundEnabled();

    const isRoundOver = roomView.game.phase === 'round_over';
    const roundReviewData = roomView.myGameReview || null;
    const roundSummaryText = isRoundOver
      ? roomView.game.eventBanner ||
        (roomView.game.winnerInfo && roomView.game.winnerInfo.isDraw
          ? 'Exhaustive Draw — hand finished.'
          : 'Hand finished — view results or start the next hand.')
      : '';
    const roundOverBarHtml = isRoundOver
      ? `<div class="mp-alert" id="mp-round-over-bar" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; border-color:rgba(244,197,66,0.55); background:rgba(244,197,66,0.12); color:#fff4cf;">
          <span><strong>🏁 Hand Finished:</strong> ${roundSummaryText}</span>
          <span style="display:flex; flex-wrap:wrap; gap:6px;">
            <button type="button" class="btn btn--sm" id="mp-ro-results">View Results</button>
            ${onOpenReview && roundReviewData && roundReviewData.moves?.length > 0 ? `<button type="button" class="btn btn--sm btn--emerald" id="mp-ro-review">📊 Game Review</button>` : ''}
            <button type="button" class="btn btn--sm btn--primary" id="mp-ro-next">Play Next Hand →</button>
          </span>
        </div>`
      : '';

    body.innerHTML = `
      <div class="play-toolbar">
        <div class="toolbar-group">
          <span class="room-chip">Room ${roomView.code}</span>
          <span class="conn-chip" id="mp-conn-chip">${connChipLabel()}</span>
          <label class="small muted" style="display:flex; align-items:center; gap:5px;">
            Your Tutor:
            <select class="select-input" id="mp-sel-tutor">${tutorOptionsHtml(allowedLevels, roomView.effectiveTutorLevel)}</select>
          </label>
          ${roomView.isHost ? `<button type="button" class="btn btn--ghost btn--sm" id="mp-btn-lobby">Back to Lobby</button>` : ''}
          <button type="button" class="btn btn--ghost btn--sm" id="mp-btn-leave">Leave</button>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn--sm btn--toggle ${autoSort ? 'is-on' : ''}" id="mp-autosort">Auto-Sort: ${autoSort ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn btn--sm btn--toggle ${labelsOn ? 'is-on' : ''}" id="mp-labels">Labels: ${labelsOn ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn btn--sm btn--toggle ${soundOn ? 'is-on' : ''}" id="mp-sound">Sound: ${soundOn ? 'ON' : 'OFF'}</button>
        </div>
      </div>
      ${onlineNotice ? `<div class="mp-alert">${onlineNotice}</div>` : ''}
      ${roundOverBarHtml}
      <div class="play-layout">
        <div class="table-frame"><div class="table-felt" id="mp-table-felt"></div></div>
        <aside class="tutor-panel" id="mp-tutor-panel"></aside>
      </div>
    `;

    body.querySelector('#mp-sel-tutor').addEventListener('change', (e) => {
      onlineRevealHint = false;
      sendOnlineSettings({ tutorLevel: e.target.value });
    });
    body.querySelector('#mp-btn-leave').addEventListener('click', handleLeaveRoom);
    if (roomView.isHost) {
      body.querySelector('#mp-btn-lobby').addEventListener('click', () => {
        onlineRoundModalShownForTurn = -1;
        onlineRoundReviewSavedForTurn = -1;
        roundModal.classList.add('hidden');
        sendOnlineAction({ type: 'return_lobby' });
      });
    }
    body.querySelector('#mp-autosort').addEventListener('click', () => { autoSort = !autoSort; renderOnlineGame(); });
    body.querySelector('#mp-labels').addEventListener('click', () => { setBeginnerLabels(!labelsOn); renderOnlineGame(); });
    body.querySelector('#mp-sound').addEventListener('click', () => { setSoundEnabled(!soundOn); renderOnlineGame(); });

    const tableFelt = body.querySelector('#mp-table-felt');
    const tutorPanel = body.querySelector('#mp-tutor-panel');
    const myPlayer = roomView.game.players[roomView.mySeat];

    renderMahjongTable(tableFelt, {
      gameView: roomView.game,
      perspectiveSeat: roomView.mySeat,
      tutorLevel: roomView.effectiveTutorLevel,
      revealedOnDemand: onlineRevealHint,
      autoSort,
      showLabels: labelsOn,
      showRoleBadges: true,
      analysis: roomView.myTutorAnalysis,
      selfActions: roomView.mySelfActions,
      pendingClaims: roomView.myPendingClaims,
      waitingOnClaimsFrom: roomView.waitingOnClaimsFrom,
      onHoverTile(tileType) {
        onlineHoveredTile = tileType;
        renderHoverPreviewSlot(tutorPanel, {
          analysis: roomView.myTutorAnalysis,
          tutorLevel: roomView.effectiveTutorLevel,
          revealedOnDemand: onlineRevealHint,
          hoveredTileType: onlineHoveredTile,
        });
      },
      onDiscard(tile) {
        onlineNotice = '';
        onlineHoveredTile = null;
        onlineRevealHint = false;
        sendOnlineAction({ type: 'discard', tileId: tile.id });
      },
      onClaim(action, chowOpt) {
        onlineNotice = '';
        onlineHoveredTile = null;
        onlineRevealHint = false;
        sendOnlineAction({ type: 'claim', claimAction: action, chowOption: chowOpt });
      },
      onSelfWin() {
        sendOnlineAction({ type: 'self_win' });
      },
      onConcealedKong(tileType) {
        sendOnlineAction({ type: 'concealed_kong', tileType });
      },
      onAddedKong(tileType) {
        sendOnlineAction({ type: 'added_kong', tileType });
      },
    });

    const ceilingNote =
      roomView.tutorMaxLevel !== 'full'
        ? `Host cap: max ${getTutorLevelMeta(roomView.tutorMaxLevel).label}.`
        : '';

    renderTutorSidebar(tutorPanel, {
      tutorLevel: roomView.effectiveTutorLevel,
      revealedOnDemand: onlineRevealHint,
      analysis: roomView.myTutorAnalysis,
      openMeldsCount: (myPlayer.openMelds || []).length,
      hoveredTileType: onlineHoveredTile,
      extraNote: ceilingNote,
      onRevealHint() {
        onlineRevealHint = true;
        renderOnlineGame();
      },
    });

    const openOnlineRoundModal = () => {
      renderRoundOverModal(roundModal, {
        gameView: roomView.game,
        perspectiveSeat: roomView.mySeat,
        reviewData: roomView.myGameReview || null,
        onOpenReview,
        onClose: () => roundModal.classList.add('hidden'),
        onNextHand: () => sendOnlineAction({ type: 'next_round' }),
        onBackToLobby: roomView.isHost
          ? () => {
              onlineRoundModalShownForTurn = -1;
              onlineRoundReviewSavedForTurn = -1;
              roundModal.classList.add('hidden');
              sendOnlineAction({ type: 'return_lobby' });
            }
          : null,
      });
    };

    if (isRoundOver) {
      const resultsBtn = body.querySelector('#mp-ro-results');
      if (resultsBtn) resultsBtn.addEventListener('click', openOnlineRoundModal);
      const reviewBtn = body.querySelector('#mp-ro-review');
      if (reviewBtn && onOpenReview && roundReviewData) {
        reviewBtn.addEventListener('click', () => {
          roundModal.classList.add('hidden');
          onOpenReview(roundReviewData);
        });
      }
      const nextBtn = body.querySelector('#mp-ro-next');
      if (nextBtn) nextBtn.addEventListener('click', () => sendOnlineAction({ type: 'next_round' }));

      const roundKey = roomView.game.roundNumber * 1000 + roomView.game.turnNumber;
      if (onlineRoundModalShownForTurn !== roundKey) {
        onlineRoundModalShownForTurn = roundKey;
        if (roundReviewData && roundReviewData.moves?.length > 0) {
          onlineRoundReviewSavedForTurn = roundKey;
          if (onSaveReview) onSaveReview(roundReviewData);
        }
        openOnlineRoundModal();
      } else if (roundReviewData && onlineRoundReviewSavedForTurn !== roundKey) {
        onlineRoundReviewSavedForTurn = roundKey;
        if (onSaveReview && roundReviewData.moves?.length > 0) onSaveReview(roundReviewData);
        if (!roundModal.classList.contains('hidden')) {
          openOnlineRoundModal();
        }
      }
    } else {
      roundModal.classList.add('hidden');
      onlineRoundModalShownForTurn = -1;
      onlineRoundReviewSavedForTurn = -1;
    }
  }

  function renderOnlineActive() {
    if (!session || !roomView) {
      renderOnlineSetup();
      return;
    }
    if (roomView.status === 'lobby') {
      roundModal.classList.add('hidden');
      renderOnlineLobby();
    } else {
      renderOnlineGame();
    }
  }

  // ---------- PASS & PLAY (LOCAL) ----------
  function clearLocalAITimer() {
    if (localAITimer) {
      clearTimeout(localAITimer);
      localAITimer = null;
    }
  }

  function getNextHumanNeedingInput() {
    if (!localGame) return null;
    if (localGame.state.phase === 'claim_window') {
      const seats = localGame.getPendingClaimSeats();
      return seats.length > 0 ? seats[0] : null;
    }
    if (localGame.state.phase === 'player_turn' && !localGame.isAISeat(localGame.state.currentPlayer)) {
      return localGame.state.currentPlayer;
    }
    return null;
  }

  function syncLocalTurnAndScheduleAI() {
    clearLocalAITimer();
    if (!localGame) return;

    const nextHuman = getNextHumanNeedingInput();
    if (nextHuman !== null) {
      if (nextHuman !== localActiveSeat) {
        localActiveSeat = nextHuman;
        localNeedsCurtain = true;
        localRevealHint = false;
        localHoveredTile = null;
      }
      renderLocalGame();
      return;
    }

    if (localGame.state.phase === 'player_turn' && localGame.isAISeat(localGame.state.currentPlayer)) {
      renderLocalGame();
      const delay = Math.round(localSpeedMs * (0.82 + Math.random() * 0.36));
      localAITimer = setTimeout(() => {
        localAITimer = null;
        if (!localGame) return;
        const ok = localGame.stepAITurn();
        if (ok) {
          if (localGame.state.phase === 'round_over') playSound('win', getSoundEnabled());
          else if (localGame.state.phase === 'claim_window') playSound('claim', getSoundEnabled());
          else if (!localGame.isAISeat(localGame.state.currentPlayer) && localGame.state.drawnTile) playSound('draw', getSoundEnabled());
          else playSound('clack', getSoundEnabled());
        }
        syncLocalTurnAndScheduleAI();
      }, delay);
      return;
    }

    renderLocalGame();
  }

  function startLocalGame() {
    clearLocalAITimer();
    const seatConfig = [0, 1, 2, 3].map((idx) => {
      if (idx < localHumanCount) {
        return {
          isHuman: true,
          name: localPlayers[idx].name.trim() || `Player ${idx + 1}`,
          tutorLevel: localPlayers[idx].tutorLevel,
        };
      }
      return { isHuman: false, name: null, tutorLevel: 'off' };
    });
    localGame = new MahjongGame({ variant: localVariant, seatConfig });
    localActiveSeat = seatConfig[0].isHuman ? 0 : 0;
    localNeedsCurtain = localHumanCount > 1;
    localRevealHint = false;
    localHoveredTile = null;
    localRoundModalShown = false;
    roundModal.classList.add('hidden');
    syncLocalTurnAndScheduleAI();
  }

  function renderLocalSetup() {
    const aiFill = 4 - localHumanCount;
    body.innerHTML = `
      <div class="mp-card" style="max-width:780px; margin:0 auto;">
        <h3>Local Pass &amp; Play (Same Device)</h3>
        <p class="small muted" style="margin-top:0;">Pick 2–4 humans to share this screen with a privacy curtain between turns. Any remaining seats are automatically filled by AI agents.</p>
        <div class="toolbar-group" style="margin-bottom:14px;">
          <span class="small muted" style="font-weight:700;">Human Players:</span>
          ${[2, 3, 4]
            .map(
              (n) => `<button type="button" class="btn btn--sm ${localHumanCount === n ? 'btn--primary' : ''}" data-count="${n}">${n} Humans${4 - n > 0 ? ` + ${4 - n} AI` : ''}</button>`
            )
            .join('')}
          <label class="small muted" style="display:flex; align-items:center; gap:6px; margin-left:auto;">
            Rules:
            <select class="select-input" id="local-variant">
              <option value="singapore" ${localVariant === 'singapore' ? 'selected' : ''}>Singapore (148)</option>
              <option value="classic" ${localVariant === 'classic' ? 'selected' : ''}>Classic HK (136)</option>
            </select>
          </label>
          <label class="small muted" style="display:flex; align-items:center; gap:6px;">
            AI Speed:
            <select class="select-input" id="local-speed">
              <option value="2600" ${localSpeedMs === 2600 ? 'selected' : ''}>Relaxed (2.6s)</option>
              <option value="1650" ${localSpeedMs === 1650 ? 'selected' : ''}>Normal (1.6s)</option>
              <option value="700" ${localSpeedMs === 700 ? 'selected' : ''}>Fast (0.7s)</option>
            </select>
          </label>
        </div>

        <div class="lobby-seats-grid">
          ${[0, 1, 2, 3]
            .map((idx) => {
              const isHuman = idx < localHumanCount;
              return `
                <div class="lobby-seat-card ${isHuman ? 'is-human' : 'is-ai'}">
                  <div class="lobby-seat-top">
                    <span class="seat-wind-chip">${WIND_NAMES[idx][0]}</span>
                    <strong>${WIND_NAMES[idx]} Seat</strong>
                    <span class="seat-role-chip ${isHuman ? 'seat-role-chip--human' : 'seat-role-chip--ai'}">${isHuman ? 'Human' : 'AI'}</span>
                  </div>
                  ${
                    isHuman
                      ? `
                        <label class="mp-field" style="margin-top:6px;">
                          <span>Name</span>
                          <input class="text-input" data-local-name="${idx}" maxlength="24" value="${localPlayers[idx].name}" />
                        </label>
                        <label class="mp-field" style="margin-top:6px;">
                          <span>Tutor Assistance Level</span>
                          <select class="select-input" data-local-tutor="${idx}">
                            ${tutorOptionsHtml(TUTOR_LEVELS, localPlayers[idx].tutorLevel)}
                          </select>
                        </label>
                      `
                      : `<div class="small muted" style="margin-top:12px;">AI Agent fills this seat automatically.</div>`
                  }
                </div>
              `;
            })
            .join('')}
        </div>

        <div style="margin-top:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <span class="small muted">Starting with <strong>${localHumanCount} Humans</strong> + <strong>${aiFill} AI Agent${aiFill === 1 ? '' : 's'}</strong>.</span>
          <button type="button" class="btn btn--primary btn--lg" id="btn-start-local">Start Pass &amp; Play →</button>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-count]').forEach((btn) => {
      btn.addEventListener('click', () => {
        localHumanCount = Number(btn.dataset.count);
        renderLocalSetup();
      });
    });
    body.querySelector('#local-variant').addEventListener('change', (e) => {
      localVariant = e.target.value;
    });
    body.querySelector('#local-speed').addEventListener('change', (e) => {
      localSpeedMs = Number(e.target.value);
    });
    body.querySelectorAll('[data-local-name]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        localPlayers[Number(e.target.dataset.localName)].name = e.target.value;
      });
    });
    body.querySelectorAll('[data-local-tutor]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        localPlayers[Number(e.target.dataset.localTutor)].tutorLevel = e.target.value;
      });
    });
    body.querySelector('#btn-start-local').addEventListener('click', startLocalGame);
  }

  function renderLocalGame() {
    if (!localGame) {
      renderLocalSetup();
      return;
    }
    const labelsOn = getBeginnerLabels();
    const soundOn = getSoundEnabled();
    const activePlayer = localGame.state.players[localActiveSeat];
    const activeTutor = activePlayer.tutorLevel;

    body.innerHTML = `
      <div class="play-toolbar">
        <div class="toolbar-group">
          <button type="button" class="btn btn--ghost btn--sm" id="local-back-setup">← Setup</button>
          <span class="room-chip">Pass &amp; Play</span>
          <span class="small muted">Viewing: <strong>${activePlayer.name}</strong></span>
          <label class="small muted" style="display:flex; align-items:center; gap:5px;">
            ${activePlayer.name}'s Tutor:
            <select class="select-input" id="local-active-tutor">
              ${tutorOptionsHtml(TUTOR_LEVELS, activeTutor)}
            </select>
          </label>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn--sm btn--toggle ${autoSort ? 'is-on' : ''}" id="local-autosort">Auto-Sort: ${autoSort ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn btn--sm btn--toggle ${labelsOn ? 'is-on' : ''}" id="local-labels">Labels: ${labelsOn ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn btn--sm btn--toggle ${soundOn ? 'is-on' : ''}" id="local-sound">Sound: ${soundOn ? 'ON' : 'OFF'}</button>
        </div>
      </div>
      ${
        localNeedsCurtain && localGame.state.phase !== 'round_over'
          ? `
            <div class="privacy-curtain">
              <div class="privacy-curtain-card">
                <div class="seat-wind-chip" style="width:36px; height:36px; font-size:1rem; margin:0 auto 10px;">${WIND_NAMES[activePlayer.seatWind][0]}</div>
                <h2 style="margin:0 0 6px;">Pass Device to ${activePlayer.name}</h2>
                <p class="muted" style="margin:0 0 16px;">${localGame.state.phase === 'claim_window' ? `You may have a claim on the last discard!` : `It is your turn to act.`} Keep other players' hands private!</p>
                <button type="button" class="btn btn--primary btn--lg" id="btn-reveal-turn">I'm ${activePlayer.name} — Reveal My Hand</button>
              </div>
            </div>
          `
          : `
            <div class="play-layout">
              <div class="table-frame"><div class="table-felt" id="local-table-felt"></div></div>
              <aside class="tutor-panel" id="local-tutor-panel"></aside>
            </div>
          `
      }
    `;

    body.querySelector('#local-back-setup').addEventListener('click', () => {
      clearLocalAITimer();
      localGame = null;
      roundModal.classList.add('hidden');
      renderLocalSetup();
    });
    body.querySelector('#local-active-tutor').addEventListener('change', (e) => {
      localGame.setSeatTutorLevel(localActiveSeat, e.target.value);
      localRevealHint = false;
      renderLocalGame();
    });
    body.querySelector('#local-autosort').addEventListener('click', () => { autoSort = !autoSort; renderLocalGame(); });
    body.querySelector('#local-labels').addEventListener('click', () => { setBeginnerLabels(!labelsOn); renderLocalGame(); });
    body.querySelector('#local-sound').addEventListener('click', () => { setSoundEnabled(!soundOn); renderLocalGame(); });

    if (localNeedsCurtain && localGame.state.phase !== 'round_over') {
      body.querySelector('#btn-reveal-turn').addEventListener('click', () => {
        localNeedsCurtain = false;
        playSound('clack', getSoundEnabled());
        renderLocalGame();
      });
      return;
    }

    const analysis = localGame.getTutorAnalysisForSeat(localActiveSeat);
    const pendingClaims =
      localGame.state.phase === 'claim_window' &&
      localGame.state.pendingClaims &&
      localGame.state.pendingClaims.humanPending[localActiveSeat] &&
      !(localActiveSeat in localGame.state.pendingClaims.humanResponses)
        ? localGame.state.pendingClaims.humanPending[localActiveSeat]
        : null;
    const selfActions =
      localGame.state.phase === 'player_turn' && localGame.state.currentPlayer === localActiveSeat
        ? localGame.getSelfActions(localActiveSeat)
        : { canWin: false, concealedKongs: [], addedKongs: [] };

    const gameView = {
      variant: localGame.variant,
      wallReserve: localGame.wallReserve,
      playableWallCount: localGame.getPlayableWallCount(),
      roundWind: localGame.roundWind,
      roundNumber: localGame.roundNumber,
      scores: localGame.scores,
      wallCount: localGame.state.wall.length,
      currentPlayer: localGame.state.currentPlayer,
      drawnTile: localGame.state.drawnTile,
      lastDrawWasReplacement: Boolean(localGame.state.lastDrawWasReplacement),
      phase: localGame.state.phase,
      lastDiscard: localGame.state.lastDiscard,
      eventBanner: localGame.state.eventBanner,
      winnerInfo: localGame.state.winnerInfo,
      players: localGame.state.players,
    };

    const tableFelt = body.querySelector('#local-table-felt');
    const tutorPanel = body.querySelector('#local-tutor-panel');

    renderMahjongTable(tableFelt, {
      gameView,
      perspectiveSeat: localActiveSeat,
      tutorLevel: activeTutor,
      revealedOnDemand: localRevealHint,
      autoSort,
      showLabels: labelsOn,
      showRoleBadges: true,
      analysis,
      selfActions,
      pendingClaims,
      onHoverTile(tileType) {
        localHoveredTile = tileType;
        renderHoverPreviewSlot(tutorPanel, {
          analysis,
          tutorLevel: activeTutor,
          revealedOnDemand: localRevealHint,
          hoveredTileType: localHoveredTile,
        });
      },
      onDiscard(tile) {
        localHoveredTile = null;
        localRevealHint = false;
        if (localGame.discardTile(tile.id, { byId: true, recordTutor: true, expectedSeat: localActiveSeat })) {
          if (localGame.state.phase === 'round_over') playSound('win', getSoundEnabled());
          else if (localGame.state.phase === 'claim_window') playSound('claim', getSoundEnabled());
          else playSound('clack', getSoundEnabled());
          syncLocalTurnAndScheduleAI();
        }
      },
      onClaim(action, chowOpt) {
        localHoveredTile = null;
        localRevealHint = false;
        localGame.submitClaimResponse(localActiveSeat, action, chowOpt);
        if (localGame.state.phase === 'round_over') playSound('win', getSoundEnabled());
        else playSound('claim', getSoundEnabled());
        syncLocalTurnAndScheduleAI();
      },
      onSelfWin() {
        localGame.declareSelfWin(localActiveSeat);
        playSound('win', getSoundEnabled());
        renderLocalGame();
      },
      onConcealedKong(t) {
        localGame.declareConcealedKong(t, localActiveSeat);
        playSound('claim', getSoundEnabled());
        renderLocalGame();
      },
      onAddedKong(t) {
        localGame.declareAddedKong(t, localActiveSeat);
        playSound('claim', getSoundEnabled());
        renderLocalGame();
      },
    });

    renderTutorSidebar(tutorPanel, {
      tutorLevel: activeTutor,
      revealedOnDemand: localRevealHint,
      analysis,
      openMeldsCount: activePlayer.openMelds.length,
      hoveredTileType: localHoveredTile,
      onRevealHint() {
        localRevealHint = true;
        renderLocalGame();
      },
    });

    if (localGame.state.phase === 'round_over') {
      if (!localRoundModalShown) {
        localRoundModalShown = true;
        const reviewData = localGame.getGameReviewForSeat(localActiveSeat);
        if (onSaveReview && reviewData && reviewData.moves.length > 0) onSaveReview(reviewData);
        renderRoundOverModal(roundModal, {
          gameView,
          perspectiveSeat: localActiveSeat,
          reviewData,
          onOpenReview,
          onClose: () => roundModal.classList.add('hidden'),
          onNextHand: () => {
            roundModal.classList.add('hidden');
            localRoundModalShown = false;
            localGame.startNewRound({ advanceDealer: true });
            localNeedsCurtain = localHumanCount > 1;
            syncLocalTurnAndScheduleAI();
          },
          onBackToLobby: () => {
            clearLocalAITimer();
            localGame = null;
            roundModal.classList.add('hidden');
            renderLocalSetup();
          },
        });
      }
    } else {
      roundModal.classList.add('hidden');
      localRoundModalShown = false;
    }
  }

  function render() {
    renderModeBar();
    if (subMode === 'online') {
      renderOnlineActive();
      if (!session) loadServerAndRooms();
    } else {
      if (localGame) renderLocalGame();
      else renderLocalSetup();
    }
  }

  window.addEventListener('beforeunload', () => {
    if (p2pSession) {
      try { p2pSession.leave(); } catch { /* ignore */ }
    }
  });

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (
        document.visibilityState === 'visible' &&
        session &&
        session.mode === 'p2p' &&
        p2pSession &&
        !p2pSession.isHost &&
        typeof p2pSession.requestSync === 'function'
      ) {
        p2pSession.requestSync();
      }
    });
  }

  render();

  return {
    el: root,
    refresh: render,
    onShow() {
      render();
      if (subMode === 'online' && !session) loadServerAndRooms();
      if (subMode === 'local' && localGame) syncLocalTurnAndScheduleAI();
    },
    onHide() {
      clearLocalAITimer();
    },
  };
}

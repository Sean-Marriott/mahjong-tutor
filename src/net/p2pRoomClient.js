import { RoomManager } from '../server/roomManager.js';

const PEER_PREFIX = 'sg-mahjong-tutor-v1-';
const PEERJS_CDNS = [
  'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
];

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const MAX_FRAME_BYTES = 10000;
const CHUNK_DATA_MAX_BYTES = 4500;
const CHUNK_TTL_MS = 30000;
const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
let nextChunkId = 1;

function utf8ByteLength(str) {
  if (utf8Encoder) return utf8Encoder.encode(str).byteLength;
  return unescape(encodeURIComponent(str)).length;
}

function splitStringByUtf8Bytes(str, maxBytes = CHUNK_DATA_MAX_BYTES) {
  const chunks = [];
  let i = 0;
  while (i < str.length) {
    let end = i;
    let bytes = 0;
    while (end < str.length) {
      const code = str.codePointAt(end);
      const charLen = code > 0xffff ? 2 : 1;
      const charBytes =
        code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
      // Reserve extra headroom for JSON escaping (quotes, backslashes, control chars)
      const escapedBytes =
        code === 0x22 || code === 0x5c || code === 0x08 || code === 0x0c || code === 0x0a || code === 0x0d || code === 0x09
          ? charBytes + 1
          : code < 0x20
            ? 6
            : charBytes;
      if (bytes + escapedBytes > maxBytes && end > i) break;
      bytes += escapedBytes;
      end += charLen;
    }
    chunks.push(str.slice(i, end));
    i = end;
  }
  return chunks;
}

function createChunkedReceiver(onMessage) {
  const pending = new Map(); // id -> { parts, received, total, createdAt }

  function pruneExpired(now) {
    for (const [id, entry] of pending.entries()) {
      if (now - entry.createdAt > CHUNK_TTL_MS) {
        pending.delete(id);
      }
    }
  }

  return (msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type !== '__chunk') {
      onMessage(msg);
      return;
    }

    const { id, index, total, data } = msg;
    if (
      typeof id !== 'string' ||
      !Number.isInteger(index) ||
      !Number.isInteger(total) ||
      total <= 0 ||
      index < 0 ||
      index >= total ||
      typeof data !== 'string'
    ) {
      return;
    }

    const now = Date.now();
    if (pending.size > 0) pruneExpired(now);

    let entry = pending.get(id);
    if (!entry) {
      entry = { parts: new Array(total), received: 0, total, createdAt: now };
      pending.set(id, entry);
    }
    if (entry.parts[index] === undefined) {
      entry.parts[index] = data;
      entry.received += 1;
    }
    if (entry.received === entry.total) {
      pending.delete(id);
      try {
        const parsed = JSON.parse(entry.parts.join(''));
        onMessage(parsed);
      } catch (err) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('P2P chunk reassembly failed:', err);
        }
      }
    }
  };
}

let peerJsLoadPromise = null;

function loadScript(src, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    const timer = setTimeout(() => {
      script.remove();
      reject(new Error(`Timed out loading ${src}`));
    }, timeoutMs);
    script.onload = () => {
      clearTimeout(timer);
      if (window.Peer) resolve(window.Peer);
      else reject(new Error(`PeerJS global missing after loading ${src}`));
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error(`Failed to load ${src}`));
    };
    document.head.appendChild(script);
  });
}

export async function loadPeerJS() {
  if (typeof window !== 'undefined' && window.Peer) return window.Peer;
  if (peerJsLoadPromise) return peerJsLoadPromise;
  peerJsLoadPromise = (async () => {
    let lastErr = null;
    for (const url of PEERJS_CDNS) {
      try {
        return await loadScript(url);
      } catch (err) {
        lastErr = err;
      }
    }
    peerJsLoadPromise = null;
    throw lastErr || new Error('Could not load WebRTC PeerJS library.');
  })();
  return peerJsLoadPromise;
}

function safeSend(conn, msg) {
  try {
    if (!conn || !conn.open) return;
    // Round-trip through JSON to strip non-finite numbers (e.g., Infinity) and ensure clean WebRTC payloads
    const json = JSON.stringify(msg);
    if (utf8ByteLength(json) <= MAX_FRAME_BYTES) {
      conn.send(JSON.parse(json));
      return;
    }
    const id = `c${nextChunkId++}-${Date.now().toString(36)}`;
    const parts = splitStringByUtf8Bytes(json, CHUNK_DATA_MAX_BYTES);
    const total = parts.length;
    for (let index = 0; index < total; index++) {
      conn.send({ type: '__chunk', id, index, total, data: parts[index] });
    }
  } catch (err) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('P2P send failed:', err);
    }
  }
}

function sendGuestView(conn, view) {
  if (!view) return;
  if (view.game && view.game.phase === 'round_over' && view.myGameReview) {
    // Stage 1: Send tiny round_over view immediately so the guest sees the finished hand right away
    safeSend(conn, { type: 'view', view: { ...view, myGameReview: null } });
    // Stage 2: Stream the larger Game Review payload (automatically chunked if > MAX_FRAME_BYTES)
    safeSend(conn, {
      type: 'review',
      roundNumber: view.game.roundNumber,
      turnNumber: view.game.turnNumber,
      review: view.myGameReview,
    });
    return;
  }
  safeSend(conn, { type: 'view', view });
}

export async function createP2PHostSession({
  playerName = 'Host',
  tutorLevel = 'full',
  tutorMaxLevel = 'full',
  variant = 'singapore',
  aiSpeedMs = 1650,
  rng = Math.random,
  onUpdate,
  onStatus,
  onError,
  PeerClass = null,
  roomManager: externalRoomManager = null,
} = {}) {
  const PeerCtor = PeerClass || (await loadPeerJS());
  const roomManager = externalRoomManager || new RoomManager({ rng });
  const guestConns = new Map(); // playerId -> { conn, unsub }

  let created = roomManager.createRoom({
    playerName,
    tutorLevel,
    tutorMaxLevel,
    variant,
    aiSpeedMs,
  });

  if (onStatus) onStatus('connecting');

  async function openHostPeer(attempt = 0) {
    const code = created.code;
    return new Promise((resolve, reject) => {
      const peer = new PeerCtor(PEER_PREFIX + code, {
        config: { iceServers: ICE_SERVERS },
      });
      let settled = false;

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { peer.destroy(); } catch { /* ignore */ }
        reject(new Error('Could not reach signaling server to open the room. Please try again.'));
      }, 12000);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve(peer);
      });

      peer.on('error', async (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          try { peer.destroy(); } catch { /* ignore */ }
          if (err && err.type === 'unavailable-id' && attempt < 2) {
            // Code already taken on signaling server — regenerate
            roomManager.dispose();
            created = roomManager.createRoom({
              playerName,
              tutorLevel,
              tutorMaxLevel,
              variant,
              aiSpeedMs,
            });
            try {
              resolve(await openHostPeer(attempt + 1));
            } catch (retryErr) {
              reject(retryErr);
            }
            return;
          }
          reject(new Error(err?.message || 'Unable to create peer-to-peer room.'));
          return;
        }
        if (onError) onError(err?.message || 'Peer connection error.');
      });
    });
  }

  let peer;
  try {
    peer = await openHostPeer(0);
  } catch (err) {
    roomManager.dispose();
    throw err;
  }

  const { code, playerId } = created;
  if (onStatus) onStatus('connected');

  const hostUnsub = roomManager.subscribe(code, playerId, (view) => {
    if (onUpdate) onUpdate(view);
  });

  peer.on('disconnected', () => {
    if (onStatus) onStatus('reconnecting');
    try { peer.reconnect(); } catch { /* ignore */ }
  });

  peer.on('connection', (conn) => {
    let guestPlayerId = null;

    const cleanupGuest = (notifyLeave = true) => {
      if (!guestPlayerId) return;
      const entry = guestConns.get(guestPlayerId);
      if (entry) {
        if (entry.unsub) entry.unsub();
        guestConns.delete(guestPlayerId);
      }
      const leavingId = guestPlayerId;
      guestPlayerId = null;
      if (notifyLeave) {
        roomManager.leaveRoom(code, leavingId);
      }
    };

    conn.on('data', createChunkedReceiver((msg) => {
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'join') {
        if (guestPlayerId) return;
        const res = roomManager.joinRoom(code, {
          playerName: msg.playerName,
          tutorLevel: msg.tutorLevel,
        });
        if (res.error) {
          safeSend(conn, { type: 'join_error', error: res.error });
          return;
        }
        guestPlayerId = res.playerId;
        const unsub = roomManager.subscribe(code, guestPlayerId, (view) => {
          sendGuestView(conn, view);
        });
        guestConns.set(guestPlayerId, { conn, unsub });
        safeSend(conn, {
          type: 'joined',
          code: res.code,
          playerId: res.playerId,
          seat: res.seat,
          view: res.view,
        });
        return;
      }

      if (!guestPlayerId) return;

      if (msg.type === 'settings') {
        const res = roomManager.updateSettings(code, guestPlayerId, msg.patch || {});
        if (res.error) safeSend(conn, { type: 'action_error', error: res.error });
      } else if (msg.type === 'action') {
        const res = roomManager.performAction(code, guestPlayerId, msg.payload || {});
        if (res.error) safeSend(conn, { type: 'action_error', error: res.error });
      } else if (msg.type === 'sync') {
        sendGuestView(conn, roomManager.getViewForPlayer(code, guestPlayerId));
      } else if (msg.type === 'leave') {
        cleanupGuest(true);
      }
    }));

    conn.on('close', () => cleanupGuest(true));
    conn.on('error', () => cleanupGuest(true));
  });

  const initialView = roomManager.getViewForPlayer(code, playerId);

  return {
    mode: 'p2p',
    isHost: true,
    code,
    playerId,
    initialView,
    async updateSettings(patch) {
      const res = roomManager.updateSettings(code, playerId, patch);
      if (res.error) throw new Error(res.error);
      return res.view;
    },
    async startGame() {
      const res = roomManager.startGame(code, playerId);
      if (res.error) throw new Error(res.error);
      return res.view;
    },
    async performAction(payload) {
      const res = roomManager.performAction(code, playerId, payload);
      if (res.error) throw new Error(res.error);
      return res.view;
    },
    leave() {
      for (const { conn, unsub } of guestConns.values()) {
        if (unsub) unsub();
        safeSend(conn, { type: 'host_closed' });
        try { conn.close(); } catch { /* ignore */ }
      }
      guestConns.clear();
      if (hostUnsub) hostUnsub();
      roomManager.dispose();
      try { peer.destroy(); } catch { /* ignore */ }
    },
  };
}

export async function createP2PGuestSession({
  code,
  playerName = 'Guest',
  tutorLevel = 'full',
  onUpdate,
  onStatus,
  onDisconnect,
  onActionError,
  PeerClass = null,
} = {}) {
  const normalizedCode = (code || '').trim().toUpperCase();
  if (normalizedCode.length !== 4) {
    throw new Error('Enter a 4-character room code (e.g., K7MP).');
  }

  const PeerCtor = PeerClass || (await loadPeerJS());
  if (onStatus) onStatus('connecting');

  return new Promise((resolve, reject) => {
    const peer = new PeerCtor(undefined, {
      config: { iceServers: ICE_SERVERS },
    });
    let conn = null;
    let settled = false;
    let leavingManually = false;
    let guestPlayerId = null;
    let latestView = null;

    const fail = (message) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try { if (conn) conn.close(); } catch { /* ignore */ }
      try { peer.destroy(); } catch { /* ignore */ }
      reject(new Error(message));
    };

    const timeout = setTimeout(() => {
      fail(`Could not reach room ${normalizedCode} — double-check the code and make sure the host's tab is open.`);
    }, 12000);

    peer.on('error', (err) => {
      if (!settled) {
        if (err && err.type === 'peer-unavailable') {
          fail(`Room ${normalizedCode} not found — check the 4-character code and make sure the host is online.`);
        } else {
          fail(err?.message || `Could not connect to room ${normalizedCode}.`);
        }
        return;
      }
      if (onActionError) onActionError(err?.message || 'Connection error.');
    });

    peer.on('open', () => {
      conn = peer.connect(PEER_PREFIX + normalizedCode, {
        reliable: true,
        serialization: 'json',
      });

      conn.on('open', () => {
        safeSend(conn, { type: 'join', playerName, tutorLevel });
      });

      conn.on('data', createChunkedReceiver((msg) => {
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'join_error') {
          fail(msg.error || 'Unable to join room.');
          return;
        }

        if (msg.type === 'joined' && !settled) {
          settled = true;
          clearTimeout(timeout);
          guestPlayerId = msg.playerId;
          latestView = msg.view;
          if (onStatus) onStatus('connected');

          resolve({
            mode: 'p2p',
            isHost: false,
            code: msg.code,
            playerId: guestPlayerId,
            initialView: msg.view,
            async updateSettings(patch) {
              safeSend(conn, { type: 'settings', patch });
              return null;
            },
            async startGame() {
              throw new Error('Only the host can start the game.');
            },
            async performAction(payload) {
              safeSend(conn, { type: 'action', payload });
              return null;
            },
            requestSync() {
              safeSend(conn, { type: 'sync' });
            },
            leave() {
              leavingManually = true;
              safeSend(conn, { type: 'leave' });
              try { conn.close(); } catch { /* ignore */ }
              try { peer.destroy(); } catch { /* ignore */ }
            },
          });
          return;
        }

        if (msg.type === 'view') {
          latestView = msg.view;
          if (onUpdate) onUpdate(msg.view);
        } else if (msg.type === 'review') {
          if (
            latestView &&
            latestView.game &&
            latestView.game.phase === 'round_over' &&
            latestView.game.roundNumber === msg.roundNumber &&
            latestView.game.turnNumber === msg.turnNumber
          ) {
            latestView = { ...latestView, myGameReview: msg.review };
            if (onUpdate) onUpdate(latestView);
          }
        } else if (msg.type === 'action_error') {
          if (onActionError) onActionError(msg.error || 'That move is not legal right now.');
        } else if (msg.type === 'host_closed') {
          if (!leavingManually && onDisconnect) {
            onDisconnect('The host closed the room.');
          }
          try { peer.destroy(); } catch { /* ignore */ }
        }
      }));

      conn.on('close', () => {
        if (!settled) {
          fail(`Connection to room ${normalizedCode} closed before joining.`);
          return;
        }
        if (!leavingManually && onDisconnect) {
          onDisconnect('Lost connection to the host.');
        }
      });

      conn.on('error', () => {
        if (!settled) fail(`Could not connect to room ${normalizedCode}.`);
      });
    });
  });
}

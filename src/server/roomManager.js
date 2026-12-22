import { MahjongGame } from '../engine/gameState.js';
import { WIND_NAMES } from '../engine/tiles.js';
import { clampTutorLevel, normalizeTutorLevel } from '../engine/tutorLevels.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomHex(byteCount) {
  const bytes = new Uint8Array(byteCount);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteCount; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitizeName(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned || fallback;
}

function generateId() {
  return randomHex(12);
}

function generateRoomCode(existing) {
  for (let i = 0; i < 100; i++) {
    let code = '';
    for (let j = 0; j < 4; j++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
  return randomHex(3).toUpperCase().slice(0, 4);
}

export class RoomManager {
  constructor(options = {}) {
    this.rooms = new Map();
    this.rng = options.rng || Math.random;
  }

  _getRoom(code) {
    if (typeof code !== 'string') return null;
    return this.rooms.get(code.trim().toUpperCase()) || null;
  }

  _findSeat(room, playerId) {
    return room.seats.findIndex((s) => s && s.playerId === playerId);
  }

  _clearRoomTimer(room) {
    if (room.aiTimer) {
      clearTimeout(room.aiTimer);
      room.aiTimer = null;
    }
  }

  _scheduleAI(room) {
    this._clearRoomTimer(room);
    if (room.status !== 'playing' || !room.game) return;
    const g = room.game;
    if (g.state.phase === 'player_turn' && g.isAISeat(g.state.currentPlayer)) {
      const base = Math.max(120, Math.min(4000, Number(room.aiSpeedMs) || 1650));
      const delay = Math.round(base * (0.82 + Math.random() * 0.36));
      room.aiTimer = setTimeout(() => {
        room.aiTimer = null;
        if (room.status !== 'playing' || !room.game) return;
        const ok = room.game.stepAITurn();
        if (ok) {
          this._broadcast(room);
          this._scheduleAI(room);
        }
      }, delay);
    }
  }

  _broadcast(room) {
    for (const [playerId, callbacks] of room.listeners.entries()) {
      const view = this.getViewForPlayer(room.code, playerId);
      if (!view) continue;
      for (const cb of callbacks) {
        try {
          cb(view);
        } catch {
          // ignore broken listener
        }
      }
    }
  }

  listJoinableRooms() {
    const list = [];
    for (const room of this.rooms.values()) {
      if (room.status !== 'lobby') continue;
      const humanCount = room.seats.filter(Boolean).length;
      if (humanCount >= 4) continue;
      const host = room.seats.find((s) => s && s.playerId === room.hostPlayerId);
      list.push({
        code: room.code,
        hostName: host ? host.name : 'Host',
        humanCount,
        aiFillCount: 4 - humanCount,
        variant: room.variant,
        tutorMaxLevel: room.tutorMaxLevel,
        aiSpeedMs: room.aiSpeedMs,
      });
    }
    return list;
  }

  createRoom({
    playerName = 'Player 1',
    tutorLevel = 'full',
    tutorMaxLevel = 'full',
    variant = 'singapore',
    aiSpeedMs = 1650,
    aiSkill = 0.85,
  } = {}) {
    const code = generateRoomCode(this.rooms);
    const playerId = generateId();
    const maxLevel = normalizeTutorLevel(tutorMaxLevel, 'full');
    const effLevel = clampTutorLevel(tutorLevel, maxLevel);
    const name = sanitizeName(playerName, 'Player 1');

    const room = {
      code,
      status: 'lobby',
      hostPlayerId: playerId,
      variant: variant === 'classic' ? 'classic' : 'singapore',
      tutorMaxLevel: maxLevel,
      aiSpeedMs: Math.max(120, Math.min(4000, Number(aiSpeedMs) || 1650)),
      aiSkill: Math.max(0.4, Math.min(1, Number(aiSkill) || 0.85)),
      seats: [
        { playerId, name, tutorLevel: effLevel, connected: true },
        null,
        null,
        null,
      ],
      game: null,
      aiTimer: null,
      listeners: new Map(),
      createdAt: Date.now(),
    };
    this.rooms.set(code, room);

    return {
      code,
      playerId,
      seat: 0,
      view: this.getViewForPlayer(code, playerId),
    };
  }

  joinRoom(code, { playerName = '', tutorLevel = 'full' } = {}) {
    const room = this._getRoom(code);
    if (!room) return { error: 'Room not found. Double-check the 4-character code.', status: 404 };
    if (room.status !== 'lobby') {
      return { error: 'That game has already started. Ask the host to return to the lobby or create a new room.', status: 409 };
    }
    const openSeat = room.seats.findIndex((s) => s === null);
    if (openSeat === -1) {
      return { error: 'Room is already full (4/4 human players).', status: 409 };
    }

    const playerId = generateId();
    const name = sanitizeName(playerName, `Player ${openSeat + 1}`);
    const effLevel = clampTutorLevel(tutorLevel, room.tutorMaxLevel);
    room.seats[openSeat] = { playerId, name, tutorLevel: effLevel, connected: true };

    this._broadcast(room);
    return {
      code: room.code,
      playerId,
      seat: openSeat,
      view: this.getViewForPlayer(room.code, playerId),
    };
  }

  updateSettings(code, playerId, patch = {}) {
    const room = this._getRoom(code);
    if (!room) return { error: 'Room not found.', status: 404 };
    const seatIdx = this._findSeat(room, playerId);
    if (seatIdx === -1) return { error: 'You are not seated in this room.', status: 403 };

    const isHost = room.hostPlayerId === playerId;

    if (isHost) {
      if (patch.tutorMaxLevel !== undefined) {
        room.tutorMaxLevel = normalizeTutorLevel(patch.tutorMaxLevel, 'full');
        // Clamp every seated player to the new ceiling
        room.seats.forEach((s, idx) => {
          if (s) {
            s.tutorLevel = clampTutorLevel(s.tutorLevel, room.tutorMaxLevel);
            if (room.game) room.game.setSeatTutorLevel(idx, s.tutorLevel);
          }
        });
      }
      if (patch.aiSpeedMs !== undefined) {
        room.aiSpeedMs = Math.max(120, Math.min(4000, Number(patch.aiSpeedMs) || 1650));
      }
      if (patch.aiSkill !== undefined) {
        room.aiSkill = Math.max(0.4, Math.min(1, Number(patch.aiSkill) || 0.85));
        if (room.game) room.game.aiSkill = room.aiSkill;
      }
      if (patch.variant !== undefined && room.status === 'lobby') {
        room.variant = patch.variant === 'classic' ? 'classic' : 'singapore';
      }
    }

    if (patch.tutorLevel !== undefined) {
      const clamped = clampTutorLevel(patch.tutorLevel, room.tutorMaxLevel);
      room.seats[seatIdx].tutorLevel = clamped;
      if (room.game) room.game.setSeatTutorLevel(seatIdx, clamped);
    }

    if (patch.playerName !== undefined) {
      const newName = sanitizeName(patch.playerName, room.seats[seatIdx].name);
      room.seats[seatIdx].name = newName;
      if (room.game && room.game.state.players[seatIdx]) {
        room.game.state.players[seatIdx].name = newName;
      }
    }

    this._broadcast(room);
    return { view: this.getViewForPlayer(room.code, playerId) };
  }

  startGame(code, playerId) {
    const room = this._getRoom(code);
    if (!room) return { error: 'Room not found.', status: 404 };
    if (room.hostPlayerId !== playerId) {
      return { error: 'Only the host can start the game.', status: 403 };
    }
    const humanCount = room.seats.filter(Boolean).length;
    if (humanCount < 1) return { error: 'Need at least 1 human player.', status: 400 };

    const seatConfig = room.seats.map((s) => {
      if (s) {
        return {
          isHuman: true,
          name: s.name,
          tutorLevel: clampTutorLevel(s.tutorLevel, room.tutorMaxLevel),
        };
      }
      return { isHuman: false, name: null, tutorLevel: 'off' };
    });

    room.game = new MahjongGame({
      rng: this.rng,
      variant: room.variant,
      seatConfig,
      aiSkill: room.aiSkill,
    });
    room.status = 'playing';

    this._broadcast(room);
    this._scheduleAI(room);
    return { view: this.getViewForPlayer(room.code, playerId) };
  }

  performAction(code, playerId, body = {}) {
    const room = this._getRoom(code);
    if (!room) return { error: 'Room not found.', status: 404 };
    const seat = this._findSeat(room, playerId);
    if (seat === -1) return { error: 'You are not seated in this room.', status: 403 };
    const isHost = room.hostPlayerId === playerId;
    const type = body.type;

    if (type === 'return_lobby') {
      if (!isHost) return { error: 'Only the host can return to the lobby.', status: 403 };
      this._clearRoomTimer(room);
      room.game = null;
      room.status = 'lobby';
      this._broadcast(room);
      return { view: this.getViewForPlayer(room.code, playerId) };
    }

    if (room.status !== 'playing' || !room.game) {
      return { error: 'Game has not started yet.', status: 409 };
    }

    const g = room.game;
    let ok = false;

    if (type === 'discard') {
      ok = g.discardTile(body.tileId, { byId: true, recordTutor: true, expectedSeat: seat });
    } else if (type === 'claim') {
      ok = g.submitClaimResponse(seat, body.claimAction, body.chowOption || null);
    } else if (type === 'self_win') {
      if (g.state.currentPlayer !== seat) return { error: 'Not your turn.', status: 409 };
      ok = g.declareSelfWin(seat);
    } else if (type === 'concealed_kong') {
      if (g.state.currentPlayer !== seat) return { error: 'Not your turn.', status: 409 };
      ok = g.declareConcealedKong(Number(body.tileType), seat);
    } else if (type === 'added_kong') {
      if (g.state.currentPlayer !== seat) return { error: 'Not your turn.', status: 409 };
      ok = g.declareAddedKong(Number(body.tileType), seat);
    } else if (type === 'next_round') {
      if (g.state.phase !== 'round_over') return { error: 'Current hand is not finished.', status: 409 };
      g.startNewRound({ advanceDealer: true });
      ok = true;
    } else {
      return { error: `Unknown action: ${type}`, status: 400 };
    }

    if (!ok) {
      return { error: 'That move is not currently legal.', status: 409 };
    }

    this._broadcast(room);
    this._scheduleAI(room);
    return { view: this.getViewForPlayer(room.code, playerId) };
  }

  leaveRoom(code, playerId) {
    const room = this._getRoom(code);
    if (!room) return { ok: true };
    const seatIdx = this._findSeat(room, playerId);
    if (seatIdx === -1) return { ok: true };

    // Remove player listeners
    room.listeners.delete(playerId);

    if (room.status === 'lobby') {
      room.seats[seatIdx] = null;
      const remaining = room.seats.filter(Boolean);
      if (remaining.length === 0) {
        this._clearRoomTimer(room);
        this.rooms.delete(room.code);
        return { ok: true, deleted: true };
      }
      if (room.hostPlayerId === playerId) {
        room.hostPlayerId = remaining[0].playerId;
      }
      this._broadcast(room);
      return { ok: true };
    }

    // Active game: convert departing human seat to AI so the match keeps running smoothly!
    room.seats[seatIdx] = null;
    if (room.game) {
      room.game.convertSeatToAI(seatIdx);
    }
    const remaining = room.seats.filter(Boolean);
    if (remaining.length === 0) {
      this._clearRoomTimer(room);
      this.rooms.delete(room.code);
      return { ok: true, deleted: true };
    }
    if (room.hostPlayerId === playerId) {
      room.hostPlayerId = remaining[0].playerId;
    }
    this._broadcast(room);
    this._scheduleAI(room);
    return { ok: true };
  }

  subscribe(code, playerId, callback) {
    const room = this._getRoom(code);
    if (!room) return null;
    if (this._findSeat(room, playerId) === -1) return null;
    if (!room.listeners.has(playerId)) {
      room.listeners.set(playerId, new Set());
    }
    room.listeners.get(playerId).add(callback);
    return () => {
      const set = room.listeners.get(playerId);
      if (set) {
        set.delete(callback);
        if (set.size === 0) room.listeners.delete(playerId);
      }
    };
  }

  getViewForPlayer(code, playerId) {
    const room = this._getRoom(code);
    if (!room) return null;
    const mySeat = this._findSeat(room, playerId);
    if (mySeat === -1) return null;

    const me = room.seats[mySeat];
    const effectiveTutorLevel = clampTutorLevel(me.tutorLevel, room.tutorMaxLevel);

    const lobbySeats = room.seats.map((s, idx) => ({
      seat: idx,
      wind: WIND_NAMES[idx],
      isHuman: Boolean(s),
      isHost: Boolean(s && s.playerId === room.hostPlayerId),
      isMe: idx === mySeat,
      name: s ? s.name : `${WIND_NAMES[idx]} AI`,
      tutorLevel: s ? clampTutorLevel(s.tutorLevel, room.tutorMaxLevel) : 'off',
    }));

    const base = {
      code: room.code,
      status: room.status,
      isHost: room.hostPlayerId === playerId,
      mySeat,
      variant: room.variant,
      tutorMaxLevel: room.tutorMaxLevel,
      myTutorLevel: me.tutorLevel,
      effectiveTutorLevel,
      aiSpeedMs: room.aiSpeedMs,
      aiSkill: room.aiSkill,
      seats: lobbySeats,
      humanCount: room.seats.filter(Boolean).length,
      aiFillCount: room.seats.filter((s) => !s).length,
    };

    if (room.status !== 'playing' || !room.game) {
      return base;
    }

    const g = room.game;
    const s = g.state;
    const revealAll = s.phase === 'round_over';

    // Strict privacy: never leak concealed tiles of other players before round_over
    const sanitizedPlayers = s.players.map((p) => {
      const isMine = p.seat === mySeat;
      const showHand = isMine || revealAll;
      return {
        seat: p.seat,
        name: p.name,
        isHuman: p.isHuman,
        tutorLevel: p.tutorLevel,
        seatWind: p.seatWind,
        hand: showHand ? p.hand : { hiddenCount: p.hand.length },
        openMelds: p.openMelds,
        bonusTiles: p.bonusTiles || [],
        discards: p.discards,
      };
    });

    const myPendingLegal =
      s.phase === 'claim_window' &&
      s.pendingClaims &&
      s.pendingClaims.humanPending[mySeat] &&
      !(mySeat in s.pendingClaims.humanResponses)
        ? s.pendingClaims.humanPending[mySeat]
        : null;

    const waitingOnClaimsFrom =
      s.phase === 'claim_window'
        ? g.getPendingClaimSeats()
            .filter((seatIdx) => seatIdx !== mySeat)
            .map((seatIdx) => s.players[seatIdx].name)
        : [];

    const mySelfActions =
      s.phase === 'player_turn' && s.currentPlayer === mySeat
        ? g.getSelfActions(mySeat)
        : { canWin: false, concealedKongs: [], addedKongs: [] };

    const rawAnalysis =
      effectiveTutorLevel === 'off' || s.phase === 'round_over'
        ? null
        : g.getTutorAnalysisForSeat(mySeat);
    const myTutorAnalysis = rawAnalysis
      ? JSON.parse(JSON.stringify(rawAnalysis))
      : null;

    // Privacy: strip other seats' game reviews from winnerInfo, expose only myGameReview
    let sanitizedWinnerInfo = null;
    if (s.winnerInfo) {
      const { reviewsBySeat, ...rest } = s.winnerInfo;
      sanitizedWinnerInfo = rest;
    }
    const myGameReview =
      s.phase === 'round_over'
        ? JSON.parse(JSON.stringify(g.getGameReviewForSeat(mySeat)))
        : null;

    return {
      ...base,
      game: {
        variant: g.variant,
        wallReserve: g.wallReserve,
        playableWallCount: g.getPlayableWallCount(),
        roundWind: g.roundWind,
        roundNumber: g.roundNumber,
        dealer: g.dealer,
        scores: g.scores.slice(),
        wallCount: s.wall.length,
        currentPlayer: s.currentPlayer,
        drawnTile: s.currentPlayer === mySeat || revealAll ? s.drawnTile : null,
        lastDrawWasReplacement: Boolean(s.lastDrawWasReplacement),
        phase: s.phase,
        lastDiscard: s.lastDiscard,
        eventBanner: s.eventBanner,
        turnNumber: s.turnNumber,
        winnerInfo: sanitizedWinnerInfo,
        players: sanitizedPlayers,
      },
      mySelfActions,
      myPendingClaims: myPendingLegal,
      waitingOnClaimsFrom,
      myTutorAnalysis,
      myGameReview,
    };
  }

  dispose() {
    for (const room of this.rooms.values()) {
      this._clearRoomTimer(room);
      room.listeners.clear();
    }
    this.rooms.clear();
  }
}

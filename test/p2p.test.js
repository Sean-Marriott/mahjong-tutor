import test from 'node:test';
import assert from 'node:assert/strict';
import { createP2PHostSession, createP2PGuestSession } from '../src/net/p2pRoomClient.js';
import { RoomManager } from '../src/server/roomManager.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Lightweight in-memory PeerJS-compatible bus for testing host/guest DataChannels
function createMockPeerClass({ maxFrameBytes = Infinity } = {}) {
  const registry = new Map();
  let maxSeenFrameBytes = 0;

  class MockConn {
    constructor(peerId) {
      this.peer = peerId;
      this.open = false;
      this.handlers = new Map();
      this.remote = null;
    }
    on(event, fn) {
      if (!this.handlers.has(event)) this.handlers.set(event, []);
      this.handlers.get(event).push(fn);
    }
    emit(event, payload) {
      for (const fn of this.handlers.get(event) || []) fn(payload);
    }
    send(msg) {
      if (!this.open || !this.remote) return;
      const raw = JSON.stringify(msg);
      const byteLen = Buffer.byteLength(raw, 'utf8');
      if (byteLen > maxSeenFrameBytes) maxSeenFrameBytes = byteLen;
      if (byteLen > maxFrameBytes) {
        throw new RangeError(`DataChannel frame exceeded ${maxFrameBytes} bytes (got ${byteLen})`);
      }
      const cloned = JSON.parse(raw);
      queueMicrotask(() => {
        if (this.remote && this.remote.open) this.remote.emit('data', cloned);
      });
    }
    close() {
      if (!this.open) return;
      this.open = false;
      const r = this.remote;
      this.remote = null;
      queueMicrotask(() => this.emit('close'));
      if (r && r.open) {
        r.open = false;
        r.remote = null;
        queueMicrotask(() => r.emit('close'));
      }
    }
  }

  class MockPeer {
    constructor(id) {
      this.id = id || `guest-${Math.random().toString(16).slice(2, 8)}`;
      this.handlers = new Map();
      this.destroyed = false;
      queueMicrotask(() => {
        if (this.destroyed) return;
        if (registry.has(this.id)) {
          this.emit('error', { type: 'unavailable-id', message: 'ID already taken' });
          return;
        }
        registry.set(this.id, this);
        this.emit('open', this.id);
      });
    }
    on(event, fn) {
      if (!this.handlers.has(event)) this.handlers.set(event, []);
      this.handlers.get(event).push(fn);
    }
    emit(event, payload) {
      for (const fn of this.handlers.get(event) || []) fn(payload);
    }
    connect(targetId) {
      const clientConn = new MockConn(targetId);
      queueMicrotask(() => {
        const target = registry.get(targetId);
        if (!target) {
          this.emit('error', { type: 'peer-unavailable', message: 'Peer not found' });
          return;
        }
        const serverConn = new MockConn(this.id);
        clientConn.remote = serverConn;
        serverConn.remote = clientConn;
        clientConn.open = true;
        serverConn.open = true;
        target.emit('connection', serverConn);
        clientConn.emit('open');
      });
      return clientConn;
    }
    reconnect() {}
    destroy() {
      this.destroyed = true;
      registry.delete(this.id);
    }
  }
  MockPeer.getMaxSeenFrameBytes = () => maxSeenFrameBytes;
  return MockPeer;
}

const flush = () => new Promise((r) => setTimeout(r, 30));

test('P2P host + guest sync Singapore room, enforce hidden hands & tutor ceiling, discard live, and AI takeover on disconnect', async () => {
  const MockPeer = createMockPeerClass();
  const hostUpdates = [];
  const guestUpdates = [];

  const host = await createP2PHostSession({
    playerName: 'Alice',
    tutorLevel: 'full',
    tutorMaxLevel: 'full',
    variant: 'singapore',
    aiSpeedMs: 2500,
    rng: mulberry32(101),
    PeerClass: MockPeer,
    onUpdate: (v) => hostUpdates.push(v),
  });

  const guest = await createP2PGuestSession({
    code: host.code,
    playerName: 'Bob',
    tutorLevel: 'full',
    PeerClass: MockPeer,
    onUpdate: (v) => guestUpdates.push(v),
  });

  try {
    assert.equal(guest.code, host.code);
    assert.equal(guest.initialView.mySeat, 1);
    await flush();

    // Host sees Bob joined in lobby
    const latestHostLobby = hostUpdates[hostUpdates.length - 1];
    assert.equal(latestHostLobby.humanCount, 2);
    assert.equal(latestHostLobby.aiFillCount, 2);

    // Host lowers tutor ceiling to 'nudge' -> Bob clamps live over P2P
    await host.updateSettings({ tutorMaxLevel: 'nudge' });
    await flush();
    const bobAfterClamp = guestUpdates[guestUpdates.length - 1];
    assert.equal(bobAfterClamp.effectiveTutorLevel, 'nudge');

    // Host starts game -> Singapore 148-tile table synced, concealed hands strictly hidden!
    const started = await host.startGame();
    await flush();
    const bobStarted = guestUpdates[guestUpdates.length - 1];
    assert.equal(bobStarted.status, 'playing');
    assert.equal(bobStarted.game.variant, 'singapore');
    assert.equal(Array.isArray(bobStarted.game.players[1].hand), true);
    assert.equal(Array.isArray(bobStarted.game.players[0].hand), false);
    assert.equal(typeof bobStarted.game.players[0].hand.hiddenCount, 'number');
    assert.ok(Array.isArray(bobStarted.game.players[0].bonusTiles));
    assert.ok(bobStarted.myTutorAnalysis.handDetails);
    assert.notEqual(bobStarted.myTutorAnalysis.shantenInfo.sevenPairsShanten, Infinity);

    // Host discards drawn tile -> Bob receives live turnNumber update
    const drawnId = started.game.drawnTile.id;
    await host.performAction({ type: 'discard', tileId: drawnId });
    await flush();
    const bobAfterDiscard = guestUpdates[guestUpdates.length - 1];
    assert.equal(bobAfterDiscard.game.turnNumber, 2);

    // Guest leaves mid-game -> Host's room converts Bob's seat to AI cleanly
    guest.leave();
    await flush();
    const hostAfterLeave = hostUpdates[hostUpdates.length - 1];
    assert.equal(hostAfterLeave.game.players[1].isHuman, false);
  } finally {
    host.leave();
  }
});

// Helper: valid 14-tile Singapore Flush/Peng Peng Hu winning hand (Red Dragon pong + 1-1-1, 2-2-2, 3-3-3, 4-4-4 Dots + 5-5 Dots)
function buildSingaporeWinningHand(idStart = 9000) {
  let id = idStart;
  const t = (type) => ({ id: id++, type });
  return [
    t(0), t(0), t(0),
    t(1), t(1), t(1),
    t(2), t(2), t(2),
    t(31), t(31), t(31), // Red Dragon pong -> 1 Tai + Full/Half Flush/All Pongs -> plenty of Tai
    t(4), t(4),
  ];
}

test('P2P round_over syncs both Host and Guest under strict 16KB WebRTC frame cap (both Host win and Guest win)', async () => {
  const MAX_WEBRTC_FRAME = 16384;
  const MockPeer = createMockPeerClass({ maxFrameBytes: MAX_WEBRTC_FRAME });
  const rm = new RoomManager({ rng: mulberry32(2026) });
  const hostUpdates = [];
  const guestUpdates = [];

  const host = await createP2PHostSession({
    playerName: 'Alice',
    tutorLevel: 'full',
    tutorMaxLevel: 'full',
    variant: 'singapore',
    aiSpeedMs: 60000, // Keep AI paused so test deterministically controls turn flow
    roomManager: rm,
    PeerClass: MockPeer,
    onUpdate: (v) => hostUpdates.push(v),
  });

  const guest = await createP2PGuestSession({
    code: host.code,
    playerName: 'Bob',
    tutorLevel: 'full',
    PeerClass: MockPeer,
    onUpdate: (v) => guestUpdates.push(v),
  });

  try {
    await flush();
    await host.startGame();
    await flush();

    const room = rm.rooms.get(host.code);
    const g = room.game;

    // Play 18 human moves on Host/Guest seats so myGameReview exceeds 16 KB
    for (let i = 0; i < 18; i++) {
      const seat = i % 2;
      const p = g.state.players[seat];
      const savedHands = g.state.players.map((pl) => pl.hand.slice());
      const savedMelds = g.state.players.map((pl) => pl.openMelds.slice());
      const savedDiscards = g.state.players.map((pl) => pl.discards.slice());
      g.state.phase = 'player_turn';
      g.state.currentPlayer = seat;
      g.state.pendingClaims = null;
      g.state.drawnTile = p.hand[p.hand.length - 1];
      const tileId = p.hand[0].id;
      g.discardTile(tileId, { byId: true, recordTutor: true, expectedSeat: seat });
      // Restore hands/melds/discards so we can accumulate realistic review entries without exhausting wall
      g.state.phase = 'player_turn';
      g.state.pendingClaims = null;
      g.state.players.forEach((pl, idx) => {
        pl.hand = savedHands[idx];
        pl.openMelds = savedMelds[idx];
        pl.discards = savedDiscards[idx];
      });
    }

    // 1. Host declares self-draw victory
    const winHandHost = buildSingaporeWinningHand(9100);
    g.state.players[0].hand = winHandHost;
    g.state.players[0].openMelds = [];
    g.state.currentPlayer = 0;
    g.state.phase = 'player_turn';
    g.state.drawnTile = winHandHost[winHandHost.length - 1];

    const hostFullReviewBytes = Buffer.byteLength(
      JSON.stringify(g.getGameReviewForSeat(0)),
      'utf8'
    );
    assert.ok(
      hostFullReviewBytes > 12000,
      `Expected large review payload for regression test, got ${hostFullReviewBytes} bytes`
    );

    await host.performAction({ type: 'self_win' });
    await flush();

    const hostAfterWin = hostUpdates[hostUpdates.length - 1];
    const guestAfterHostWin = guestUpdates[guestUpdates.length - 1];
    assert.equal(hostAfterWin.game.phase, 'round_over');
    assert.equal(hostAfterWin.myTutorAnalysis, null);
    assert.equal(guestAfterHostWin.game.phase, 'round_over');
    assert.equal(guestAfterHostWin.game.winnerInfo.isDraw, false);
    assert.equal(guestAfterHostWin.game.winnerInfo.seat, 0);
    assert.equal(guestAfterHostWin.myTutorAnalysis, null);
    assert.ok(guestAfterHostWin.myGameReview, 'Guest should receive hydrated myGameReview');
    assert.ok(guestAfterHostWin.myGameReview.moves.length >= 9);

    // 2. Guest requests sync while at round_over -> receives round_over + hydrated review cleanly
    const updatesBeforeSync = guestUpdates.length;
    guest.requestSync();
    await flush();
    assert.ok(guestUpdates.length >= updatesBeforeSync + 2, 'Sync should send view then review');
    const guestAfterSync = guestUpdates[guestUpdates.length - 1];
    assert.equal(guestAfterSync.game.phase, 'round_over');
    assert.ok(guestAfterSync.myGameReview);
    assert.equal(guestAfterSync.myGameReview.moves.length, guestAfterHostWin.myGameReview.moves.length);

    // 3. Start next round, then Guest claims victory on Host's discard
    await host.performAction({ type: 'next_round' });
    await flush();

    const g2 = room.game;
    const winTile = { id: 9500, type: 4 }; // 5 Dots completes Guest's hand
    const hostDiscardHand = [{ ...winTile }, ...buildSingaporeWinningHand(9600).slice(0, 13)];
    const guestWaitHand = buildSingaporeWinningHand(9700).slice(0, 13); // Missing one 5 Dots (type 4)
    g2.state.players[0].hand = hostDiscardHand;
    g2.state.players[0].openMelds = [];
    g2.state.players[1].hand = guestWaitHand;
    g2.state.players[1].openMelds = [];
    g2.state.currentPlayer = 0;
    g2.state.phase = 'player_turn';
    g2.state.drawnTile = winTile;

    await host.performAction({ type: 'discard', tileId: winTile.id });
    await flush();

    const guestClaimView = guestUpdates[guestUpdates.length - 1];
    assert.equal(guestClaimView.game.phase, 'claim_window');
    assert.equal(guestClaimView.myPendingClaims.win, true);

    await guest.performAction({ type: 'claim', claimAction: 'win' });
    await flush();

    const hostAfterGuestWin = hostUpdates[hostUpdates.length - 1];
    const guestAfterGuestWin = guestUpdates[guestUpdates.length - 1];
    assert.equal(hostAfterGuestWin.game.phase, 'round_over');
    assert.equal(hostAfterGuestWin.game.winnerInfo.seat, 1);
    assert.equal(guestAfterGuestWin.game.phase, 'round_over');
    assert.equal(guestAfterGuestWin.game.winnerInfo.seat, 1);
    assert.equal(guestAfterGuestWin.myTutorAnalysis, null);
    assert.ok(guestAfterGuestWin.myGameReview);

    // Ensure no single WebRTC frame ever exceeded 16 KB
    assert.ok(
      MockPeer.getMaxSeenFrameBytes() <= MAX_WEBRTC_FRAME,
      `Expected every WebRTC frame <= ${MAX_WEBRTC_FRAME} bytes, got ${MockPeer.getMaxSeenFrameBytes()}`
    );
  } finally {
    guest.leave();
    host.leave();
  }
});

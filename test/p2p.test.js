import test from 'node:test';
import assert from 'node:assert/strict';
import { createP2PHostSession, createP2PGuestSession } from '../src/net/p2pRoomClient.js';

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
function createMockPeerClass() {
  const registry = new Map();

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
      const cloned = JSON.parse(JSON.stringify(msg));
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

  return class MockPeer {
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
  };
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

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  TUTOR_LEVELS,
  clampTutorLevel,
  getAllowedTutorLevels,
  getTutorCapabilities,
} from '../src/engine/tutorLevels.js';
import { MahjongGame } from '../src/engine/gameState.js';
import { RoomManager } from '../src/server/roomManager.js';
import { createAppServer } from '../server.js';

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

test('tutorLevels supports all 5 levels, clamping, and capability flags', () => {
  assert.deepEqual(
    TUTOR_LEVELS.map((l) => l.id),
    ['full', 'nudge', 'ondemand', 'minimal', 'off']
  );

  assert.equal(clampTutorLevel('full', 'nudge'), 'nudge');
  assert.equal(clampTutorLevel('full', 'minimal'), 'minimal');
  assert.equal(clampTutorLevel('minimal', 'nudge'), 'minimal');
  assert.equal(clampTutorLevel('ondemand', 'off'), 'off');

  assert.deepEqual(
    getAllowedTutorLevels('ondemand').map((l) => l.id),
    ['ondemand', 'minimal', 'off']
  );

  const full = getTutorCapabilities('full');
  assert.equal(full.showBestStar, true);
  assert.equal(full.showAutoAdvice, true);
  assert.equal(full.showHandBreakdown, true);

  const nudge = getTutorCapabilities('nudge', { revealedOnDemand: false });
  assert.equal(nudge.showBestStar, false);
  assert.equal(nudge.showHoverCompare, true);
  assert.equal(nudge.showNudgeFeedback, true);
  assert.equal(nudge.canAskOnDemand, true);

  const ondemandHidden = getTutorCapabilities('ondemand', { revealedOnDemand: false });
  assert.equal(ondemandHidden.showShanten, true);
  assert.equal(ondemandHidden.showAutoAdvice, false);
  assert.equal(ondemandHidden.showHandBreakdown, false);

  const ondemandShown = getTutorCapabilities('ondemand', { revealedOnDemand: true });
  assert.equal(ondemandShown.showAutoAdvice, true);
  assert.equal(ondemandShown.showBestStar, true);

  const minimal = getTutorCapabilities('minimal');
  assert.equal(minimal.showShanten, true);
  assert.equal(minimal.showWaits, true);
  assert.equal(minimal.showHoverCompare, false);
  assert.equal(minimal.showAutoAdvice, false);

  const off = getTutorCapabilities('off');
  assert.equal(off.showShanten, false);
  assert.equal(off.showAutoAdvice, false);
});

test('multi-human claim window resolves priority (Pong beats Chow) and waits when needed', () => {
  const game = new MahjongGame({
    rng: mulberry32(42),
    seatConfig: [
      { isHuman: true, name: 'Alice', tutorLevel: 'full' },
      { isHuman: true, name: 'Bob', tutorLevel: 'nudge' },
      { isHuman: true, name: 'Carol', tutorLevel: 'minimal' },
      { isHuman: false, name: null, tutorLevel: 'off' },
    ],
  });

  // Set up: Alice (seat 0) discards 4 Dots (type 3).
  // Bob (seat 1, left of Alice) can CHOW (2-3-4 Dots).
  // Carol (seat 2, across from Alice) can PONG (three 4 Dots).
  game.state.players[0].hand = [
    { id: 1, type: 3 },
    { id: 2, type: 9 }, { id: 3, type: 10 }, { id: 4, type: 11 },
    { id: 5, type: 18 }, { id: 6, type: 19 }, { id: 7, type: 20 },
    { id: 8, type: 27 }, { id: 9, type: 27 }, { id: 10, type: 28 },
    { id: 11, type: 29 }, { id: 12, type: 30 }, { id: 13, type: 31 },
    { id: 14, type: 32 },
  ];
  game.state.players[1].hand = [
    { id: 21, type: 1 }, { id: 22, type: 2 },
    { id: 23, type: 9 }, { id: 24, type: 10 }, { id: 25, type: 11 },
    { id: 26, type: 18 }, { id: 27, type: 19 }, { id: 28, type: 20 },
    { id: 29, type: 27 }, { id: 30, type: 28 }, { id: 31, type: 29 },
    { id: 32, type: 31 }, { id: 33, type: 32 },
  ];
  game.state.players[2].hand = [
    { id: 41, type: 3 }, { id: 42, type: 3 },
    { id: 43, type: 9 }, { id: 44, type: 10 }, { id: 45, type: 11 },
    { id: 46, type: 18 }, { id: 47, type: 19 }, { id: 48, type: 20 },
    { id: 49, type: 27 }, { id: 50, type: 28 }, { id: 51, type: 29 },
    { id: 52, type: 31 }, { id: 53, type: 32 },
  ];
  game.state.players[3].hand = [
    { id: 61, type: 5 }, { id: 62, type: 6 },
    { id: 63, type: 12 }, { id: 64, type: 13 }, { id: 65, type: 14 },
    { id: 66, type: 21 }, { id: 67, type: 22 }, { id: 68, type: 23 },
    { id: 69, type: 28 }, { id: 70, type: 29 }, { id: 71, type: 30 },
    { id: 72, type: 33 }, { id: 73, type: 33 },
  ];
  game.state.currentPlayer = 0;
  game.state.phase = 'player_turn';

  assert.equal(game.discardTile(1, { byId: true, expectedSeat: 0 }), true);
  assert.equal(game.state.phase, 'claim_window');
  assert.deepEqual(game.getPendingClaimSeats(), [1, 2]);

  // Bob responds first with CHOW — must WAIT for Carol because her PONG outranks CHOW!
  assert.equal(game.submitClaimResponse(1, 'chow', [1, 2, 3]), true);
  assert.equal(game.state.phase, 'claim_window');
  assert.deepEqual(game.getPendingClaimSeats(), [2]);

  // Carol responds with PONG — Carol wins the claim!
  assert.equal(game.submitClaimResponse(2, 'pong'), true);
  assert.equal(game.state.phase, 'player_turn');
  assert.equal(game.state.currentPlayer, 2);
  assert.equal(game.state.players[2].openMelds.length, 1);
  assert.equal(game.state.players[2].openMelds[0].type, 'pong');
});

test('simulated 2-human+2-AI and 4-human games terminate cleanly conserving 136 tiles', () => {
  const configs = [
    [
      { isHuman: true, name: 'A', tutorLevel: 'full' },
      { isHuman: true, name: 'B', tutorLevel: 'off' },
      { isHuman: false, name: null, tutorLevel: 'off' },
      { isHuman: false, name: null, tutorLevel: 'off' },
    ],
    [
      { isHuman: true, name: 'P1', tutorLevel: 'full' },
      { isHuman: true, name: 'P2', tutorLevel: 'nudge' },
      { isHuman: true, name: 'P3', tutorLevel: 'ondemand' },
      { isHuman: true, name: 'P4', tutorLevel: 'minimal' },
    ],
  ];

  for (let cIdx = 0; cIdx < configs.length; cIdx++) {
    for (let seed = 1; seed <= 5; seed++) {
      const game = new MahjongGame({
        rng: mulberry32((cIdx + 1) * 1000 + seed * 31),
        seatConfig: configs[cIdx],
      });
      let guard = 0;
      while (game.state.phase !== 'round_over' && guard < 400) {
        guard++;
        assert.equal(game.countAllTiles(), 136);
        if (game.state.phase === 'claim_window') {
          const pending = game.getPendingClaimSeats();
          const seat = pending[0];
          const legal = game.state.pendingClaims.humanPending[seat];
          if (legal.win) game.submitClaimResponse(seat, 'win');
          else if (legal.pong) game.submitClaimResponse(seat, 'pong');
          else game.submitClaimResponse(seat, 'pass');
        } else if (game.isAISeat(game.state.currentPlayer)) {
          game.stepAITurn();
        } else {
          const seat = game.state.currentPlayer;
          const self = game.getSelfActions(seat);
          if (self.canWin) {
            game.declareSelfWin(seat);
          } else {
            const evalRes = game.getTutorAnalysisForSeat(seat).discardEval;
            const tile =
              game.state.players[seat].hand.find((t) => t.type === evalRes.bestDiscardType) ||
              game.state.players[seat].hand[0];
            game.discardTile(tile.id, { byId: true, recordTutor: true, expectedSeat: seat });
          }
        }
      }
      assert.equal(game.state.phase, 'round_over');
      assert.equal(game.countAllTiles(), 136);
    }
  }
});

test('RoomManager handles create, join up to 4, AI fill, privacy sanitization, tutor ceiling, and disconnect AI takeover', () => {
  const rm = new RoomManager({ rng: mulberry32(77) });
  try {
    const p1 = rm.createRoom({
      playerName: 'Alice',
      tutorLevel: 'full',
      tutorMaxLevel: 'nudge',
      aiSpeedMs: 1200,
    });
    assert.equal(p1.view.effectiveTutorLevel, 'nudge', 'Host tutor clamped to room ceiling');
    assert.equal(p1.view.aiFillCount, 3);

    const p2 = rm.joinRoom(p1.code, { playerName: 'Bob', tutorLevel: 'full' });
    assert.equal(p2.seat, 1);
    assert.equal(p2.view.effectiveTutorLevel, 'nudge', 'Guest tutor clamped to room ceiling');

    const p3 = rm.joinRoom(p1.code, { playerName: 'Carol', tutorLevel: 'minimal' });
    const p4 = rm.joinRoom(p1.code, { playerName: 'Dan', tutorLevel: 'off' });
    assert.equal(p3.seat, 2);
    assert.equal(p4.seat, 3);

    // 5th player rejected
    const p5 = rm.joinRoom(p1.code, { playerName: 'Eve', tutorLevel: 'full' });
    assert.equal(p5.status, 409);

    // Lower room ceiling to 'ondemand' -> clamps everyone above it
    rm.updateSettings(p1.code, p1.playerId, { tutorMaxLevel: 'ondemand' });
    assert.equal(rm.getViewForPlayer(p1.code, p2.playerId).effectiveTutorLevel, 'ondemand');
    assert.equal(rm.getViewForPlayer(p1.code, p3.playerId).effectiveTutorLevel, 'minimal');

    // Non-host cannot start
    const badStart = rm.startGame(p1.code, p2.playerId);
    assert.equal(badStart.status, 403);

    // Host starts
    const started = rm.startGame(p1.code, p1.playerId);
    assert.equal(started.view.status, 'playing');

    // Verify hidden-hand privacy: Alice sees her own array, Bob/Carol/Dan are { hiddenCount }
    const aliceView = rm.getViewForPlayer(p1.code, p1.playerId);
    assert.ok(Array.isArray(aliceView.game.players[0].hand));
    assert.equal(Array.isArray(aliceView.game.players[1].hand), false);
    assert.equal(typeof aliceView.game.players[1].hand.hiddenCount, 'number');

    // Dan has tutor 'off' -> myTutorAnalysis must be null
    const danView = rm.getViewForPlayer(p1.code, p4.playerId);
    assert.equal(danView.myTutorAnalysis, null);

    // Bob leaves mid-game -> converted to AI seat cleanly
    rm.leaveRoom(p1.code, p2.playerId);
    const afterLeave = rm.getViewForPlayer(p1.code, p1.playerId);
    assert.equal(afterLeave.game.players[1].isHuman, false);
  } finally {
    rm.dispose();
  }
});

test('HTTP + SSE API syncs room creation, join, start, and discard between 2 players', async () => {
  const rm = new RoomManager({ rng: mulberry32(99) });
  const server = createAppServer({ roomManager: rm });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const post = async (urlPath, payload) => {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { status: res.status, data: await res.json() };
  };

  let sseReq = null;
  try {
    const created = await post('/api/rooms', {
      playerName: 'Alice',
      tutorLevel: 'full',
      tutorMaxLevel: 'full',
      aiSpeedMs: 1500,
    });
    assert.equal(created.status, 201);
    const code = created.data.code;
    const aliceId = created.data.playerId;

    const joined = await post(`/api/rooms/${code}/join`, {
      playerName: 'Bob',
      tutorLevel: 'minimal',
    });
    assert.equal(joined.status, 200);
    const bobId = joined.data.playerId;

    // Open SSE stream for Bob and collect update events
    const bobEvents = [];
    await new Promise((resolve, reject) => {
      sseReq = http.get(`${baseUrl}/api/rooms/${code}/events?playerId=${bobId}`, (res) => {
        res.setEncoding('utf8');
        let buf = '';
        res.on('data', (chunk) => {
          buf += chunk;
          const parts = buf.split('\n\n');
          buf = parts.pop() || '';
          for (const part of parts) {
            const line = part.split('\n').find((l) => l.startsWith('data: '));
            if (line) {
              bobEvents.push(JSON.parse(line.slice(6)));
              if (bobEvents.length === 1) resolve();
            }
          }
        });
      });
      sseReq.on('error', reject);
    });

    assert.equal(bobEvents.length, 1);
    assert.equal(bobEvents[0].status, 'lobby');

    // Host starts game -> Bob should receive SSE 'playing' update automatically
    const started = await post(`/api/rooms/${code}/start`, { playerId: aliceId });
    assert.equal(started.status, 200);

    await new Promise((r) => setTimeout(r, 80));
    const latestBob = bobEvents[bobEvents.length - 1];
    assert.equal(latestBob.status, 'playing');
    assert.equal(Array.isArray(latestBob.game.players[1].hand), true);
    assert.equal(Array.isArray(latestBob.game.players[0].hand), false);
    assert.equal(latestBob.effectiveTutorLevel, 'minimal');

    // Alice discards her drawn tile -> turn advances and Bob gets SSE event
    const drawnId = started.data.view.game.drawnTile.id;
    const disc = await post(`/api/rooms/${code}/action`, {
      playerId: aliceId,
      type: 'discard',
      tileId: drawnId,
    });
    assert.equal(disc.status, 200);
    await new Promise((r) => setTimeout(r, 80));
    const afterDisc = bobEvents[bobEvents.length - 1];
    assert.equal(afterDisc.game.turnNumber, 2);

    // Round-over omits unnecessary myTutorAnalysis while preserving winnerInfo and myGameReview for both players
    const room = rm.rooms.get(code);
    let id = 9900;
    const tile = (type) => ({ id: id++, type });
    const winHand = [
      tile(0), tile(0), tile(0),
      tile(1), tile(1), tile(1),
      tile(2), tile(2), tile(2),
      tile(31), tile(31), tile(31),
      tile(4), tile(4),
    ];
    room.game.state.players[0].hand = winHand;
    room.game.state.players[0].openMelds = [];
    room.game.state.currentPlayer = 0;
    room.game.state.phase = 'player_turn';
    room.game.state.drawnTile = winHand[winHand.length - 1];

    const winRes = await post(`/api/rooms/${code}/action`, {
      playerId: aliceId,
      type: 'self_win',
    });
    assert.equal(winRes.status, 200);
    assert.equal(winRes.data.view.game.phase, 'round_over');
    assert.equal(winRes.data.view.myTutorAnalysis, null);
    assert.ok(winRes.data.view.game.winnerInfo);
    assert.ok(winRes.data.view.myGameReview);

    await new Promise((r) => setTimeout(r, 80));
    const bobRoundOver = bobEvents[bobEvents.length - 1];
    assert.equal(bobRoundOver.game.phase, 'round_over');
    assert.equal(bobRoundOver.myTutorAnalysis, null);
    assert.equal(bobRoundOver.game.winnerInfo.seat, 0);
    assert.ok(bobRoundOver.myGameReview);
  } finally {
    if (sseReq) sseReq.destroy();
    rm.dispose();
    await new Promise((resolve) => server.close(resolve));
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { MahjongGame } from '../src/engine/gameState.js';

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

test('initial deal conserves 136 tiles and dealer starts with 14', () => {
  const game = new MahjongGame({ rng: mulberry32(1) });
  assert.equal(game.countAllTiles(), 136);
  assert.equal(game.state.currentPlayer, 0);
  assert.equal(game.state.players[0].hand.length, 14);
  assert.equal(game.state.players[1].hand.length, 13);
  assert.equal(game.state.players[2].hand.length, 13);
  assert.equal(game.state.players[3].hand.length, 13);
  assert.equal(game.state.wall.length, 83);
});

test('Chow is strictly restricted to the player to the left of the discarder', () => {
  const game = new MahjongGame({ rng: mulberry32(2) });
  // Set human (seat 0) hand with 2-3 Dots (types 1, 2)
  game.state.players[0].hand = [
    { id: 1001, type: 1 },
    { id: 1002, type: 2 },
    { id: 1003, type: 9 },
    { id: 1004, type: 10 },
    { id: 1005, type: 11 },
    { id: 1006, type: 18 },
    { id: 1007, type: 19 },
    { id: 1008, type: 20 },
    { id: 1009, type: 27 },
    { id: 1010, type: 27 },
    { id: 1011, type: 31 },
    { id: 1012, type: 31 },
    { id: 1013, type: 32 },
  ];
  const discard4D = { id: 1099, type: 3 };
  // From seat 3 (Left of seat 0): (3+1)%4 === 0 -> Chow IS allowed!
  const fromLeft = game.getLegalClaimsForSeat(0, discard4D, 3);
  assert.equal(fromLeft.chows.length, 1);
  assert.deepEqual(fromLeft.chows[0], [1, 2, 3]);

  // From seat 2 (Across) or seat 1 (Right): Chow NOT allowed!
  assert.equal(game.getLegalClaimsForSeat(0, discard4D, 2).chows.length, 0);
  assert.equal(game.getLegalClaimsForSeat(0, discard4D, 1).chows.length, 0);
});

test('Undo restores exact previous human state in a single click even after AI turns', () => {
  const game = new MahjongGame({ rng: mulberry32(7) });
  const beforeHandIds = game.state.players[0].hand.map((t) => t.id).sort((a, b) => a - b);
  const wallBefore = game.state.wall.length;
  const discardId = game.state.players[0].hand[0].id;
  game.discardTile(discardId, { byId: true, recordTutor: true });
  // Step AI turns until it is the human's turn again (or claim window)
  let guard = 0;
  while (
    game.state.phase === 'player_turn' &&
    game.state.currentPlayer !== 0 &&
    guard < 10
  ) {
    game.stepAITurn();
    guard++;
  }
  assert.equal(game.canUndo(), true);
  assert.equal(game.undo(), true);
  const afterHandIds = game.state.players[0].hand.map((t) => t.id).sort((a, b) => a - b);
  assert.deepEqual(afterHandIds, beforeHandIds);
  assert.equal(game.state.wall.length, wallBefore);
  assert.equal(game.countAllTiles(), 136);
});

test('concealed Kong draws replacement tile and conserves 136 tiles', () => {
  const game = new MahjongGame({ rng: mulberry32(10) });
  const wallBefore = game.state.wall.length;
  // Give seat 0 four copies of tile 5 (type 5) + 10 other tiles
  const p0 = game.state.players[0];
  p0.hand = [
    { id: 201, type: 5 },
    { id: 202, type: 5 },
    { id: 203, type: 5 },
    { id: 204, type: 5 },
    { id: 205, type: 9 },
    { id: 206, type: 10 },
    { id: 207, type: 11 },
    { id: 208, type: 18 },
    { id: 209, type: 19 },
    { id: 210, type: 20 },
    { id: 211, type: 27 },
    { id: 212, type: 27 },
    { id: 213, type: 31 },
    { id: 214, type: 32 },
  ];
  const ok = game.declareConcealedKong(5, 0);
  assert.equal(ok, true);
  assert.equal(p0.openMelds.length, 1);
  assert.equal(p0.openMelds[0].type, 'kong');
  assert.equal(p0.hand.length, 11); // 14 - 4 + 1 replacement
  assert.equal(game.state.wall.length, wallBefore - 1);
});

test('20 full AI-vs-AI games terminate cleanly with 136-tile conservation', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const game = new MahjongGame({ rng: mulberry32(seed * 97) });
    let guard = 0;
    while (game.state.phase !== 'round_over' && guard < 400) {
      guard++;
      assert.equal(game.countAllTiles(), 136, `Tile conservation failed on seed ${seed}, step ${guard}`);

      if (game.state.phase === 'claim_window') {
        const opts = game.state.pendingClaims.humanOptions;
        if (opts.win) game.resolveHumanClaim('win');
        else if (opts.pong) game.resolveHumanClaim('pong');
        else game.resolveHumanClaim('pass');
      } else if (game.state.phase === 'player_turn') {
        if (game.state.currentPlayer === 0) {
          const self = game.getSelfActions(0);
          if (self.canWin) {
            game.declareSelfWin(0);
          } else {
            const evalRes = game.getHumanTutorAnalysis().discardEval;
            const tile = game.state.players[0].hand.find((t) => t.type === evalRes.bestDiscardType)
              || game.state.players[0].hand[0];
            game.discardTile(tile.id, { byId: true, recordTutor: true });
          }
        } else {
          game.stepAITurn();
        }
      }
    }
    assert.equal(game.state.phase, 'round_over', `Game seed ${seed} did not terminate`);
    assert.equal(game.countAllTiles(), 136, `Tile conservation failed at end of seed ${seed}`);
  }
});

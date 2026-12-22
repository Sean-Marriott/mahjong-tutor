import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWall,
  BONUS_TILE_TYPES,
  ALL_TILE_TYPES,
  isBonusTile,
} from '../src/engine/tiles.js';
import {
  evaluateSingaporeBonusTai,
  scoreSingaporeHand,
  getSingaporeLiveTai,
  isWinningHand,
} from '../src/engine/handEval.js';
import { generateTileFlashcard } from '../src/engine/tutor.js';
import { MahjongGame } from '../src/engine/gameState.js';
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

test('Singapore deck contains 148 tiles (136 core + 12 unique bonus tiles)', () => {
  assert.equal(BONUS_TILE_TYPES.length, 12);
  assert.equal(ALL_TILE_TYPES.length, 46);
  const wall = createWall(mulberry32(1), { includeSingaporeBonus: true });
  assert.equal(wall.length, 148);
  const bonus = wall.filter((t) => isBonusTile(t.type));
  assert.equal(bonus.length, 12);
  const uniqueBonus = new Set(bonus.map((t) => t.type));
  assert.equal(uniqueBonus.size, 12);
});

test('Singapore bonus evaluation computes animals, seat matches, complete sets, 8 Immortals & instant bites', () => {
  // Cat (42) + Mouse (43) + East Season (34) + South Flower (39) for East seat (0)
  const e1 = evaluateSingaporeBonusTai([42, 43, 34, 39], 0);
  assert.equal(e1.tai, 3, 'Cat(+1) + Mouse(+1) + Seat Season 1(+1); South Flower 2 does not match East');
  assert.ok(e1.instantBites.some((b) => b.id === 'bite_cat_mouse'));

  // Complete 4 Seasons (34..37) = +2 Tai (does NOT double-count seat season)
  const e2 = evaluateSingaporeBonusTai([34, 35, 36, 37], 0);
  assert.equal(e2.tai, 2);

  // Rooster (44) + Centipede (45) + Seat Pair (34, 38 for East)
  const e3 = evaluateSingaporeBonusTai([44, 45, 34, 38], 0);
  assert.equal(e3.tai, 4);
  assert.ok(e3.instantBites.some((b) => b.id === 'bite_rooster_centipede'));
  assert.ok(e3.instantBites.some((b) => b.id === 'bite_seat_pair_0'));

  // All 8 Flowers & Seasons = 5-Tai limit
  const e8 = evaluateSingaporeBonusTai([34, 35, 36, 37, 38, 39, 40, 41], 2);
  assert.equal(e8.tai, 5);
});

test('scoreSingaporeHand handles Pure Ping Hu (4 Tai), Flower Ping Hu (1 Tai), Wu Hua, Full Flush, and 5-Tai cap', () => {
  // 4 Chows + non-value pair (5-5 Bamboo = 13,13), mixed suits
  const pingHu = [0, 1, 2, 11, 12, 13, 21, 22, 23, 3, 4, 5, 14, 14];

  // With NO bonus tiles -> Pure Ping Hu = 4 Tai (NO double-counted Wu Hua!)
  const pure = scoreSingaporeHand({
    concealedTiles: pingHu,
    openMelds: [],
    bonusTiles: [],
    isSelfDraw: false,
    seatWind: 0,
    roundWind: 0,
  });
  assert.equal(pure.rawTai, 4);
  assert.equal(pure.totalTai, 4);
  assert.equal(pure.points, 320);
  assert.ok(pure.patterns.some((p) => p.name.includes('Pure Ping Hu')));
  assert.equal(pure.patterns.some((p) => p.name.includes('Wu Hua')), false);

  // With a non-matching Flower (39 for East) -> Flower Ping Hu = 1 Tai
  const flowerPingHu = scoreSingaporeHand({
    concealedTiles: pingHu,
    openMelds: [],
    bonusTiles: [39],
    isSelfDraw: false,
    seatWind: 0,
    roundWind: 0,
  });
  assert.equal(flowerPingHu.rawTai, 1);
  assert.equal(flowerPingHu.totalTai, 1);
  assert.equal(flowerPingHu.points, 40);

  // 0-Tai hand check: open chow + mixed suits + non-matching flower -> rawTai = 0 (ineligible!)
  const zeroTai = scoreSingaporeHand({
    concealedTiles: [0, 1, 2, 11, 12, 13, 22, 22, 22, 14, 14],
    openMelds: [{ type: 'chow', tiles: [18, 19, 20] }],
    bonusTiles: [39], // South flower, seat East
    isSelfDraw: false,
    seatWind: 0,
    roundWind: 0,
  });
  assert.equal(zeroTai.rawTai, 0);
  assert.equal(zeroTai.meetsMinTai, false);

  // Full Flush + All Pongs + Dragon Pong + Cat + Concealed Zimo -> capped at 5 Tai Limit!
  const huge = [0, 0, 0, 2, 2, 2, 4, 4, 4, 6, 6, 6, 8, 8];
  const scoredHuge = scoreSingaporeHand({
    concealedTiles: huge,
    openMelds: [],
    bonusTiles: [42, 43],
    isSelfDraw: true,
    seatWind: 0,
    roundWind: 0,
  });
  assert.ok(scoredHuge.rawTai > 5);
  assert.equal(scoredHuge.totalTai, 5);
  assert.equal(scoredHuge.capped, true);
  assert.equal(scoredHuge.points, 640);

  // Seven Pairs is NOT a valid standard Singapore win
  const sevenPairs = [0, 0, 2, 2, 10, 10, 14, 14, 20, 20, 27, 27, 31, 31];
  assert.equal(isWinningHand(sevenPairs, [], { allowSevenPairs: false }), false);
  assert.equal(scoreSingaporeHand({ concealedTiles: sevenPairs, openMelds: [] }), null);
});

test('Singapore MahjongGame auto-replaces bonus tiles, enforces 1-Tai min, and conserves 148 tiles across 10 games', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const game = new MahjongGame({ variant: 'singapore', rng: mulberry32(seed * 131) });
    assert.equal(game.countAllTiles(), 148);
    // Zero bonus tiles should ever remain inside any player's concealed hand!
    for (const p of game.state.players) {
      assert.equal(p.hand.some((t) => isBonusTile(t.type)), false);
    }

    let guard = 0;
    while (game.state.phase !== 'round_over' && guard < 450) {
      guard++;
      assert.equal(game.countAllTiles(), 148, `Tile conservation failed seed=${seed} step=${guard}`);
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
    assert.equal(game.state.phase, 'round_over', `Singapore game seed ${seed} did not end`);
    assert.equal(game.countAllTiles(), 148);
  }
});

test('Singapore live Tai tracker and RoomManager Singapore default work end-to-end', () => {
  const live = getSingaporeLiveTai({
    openMelds: [{ type: 'pong', tiles: [31, 31, 31] }],
    bonusTiles: [42], // Cat
    concealedTiles: [0, 1, 2],
    seatWind: 0,
    roundWind: 0,
  });
  assert.equal(live.guaranteedTai, 2); // Cat (+1) + Red Dragon Pong (+1)
  assert.equal(live.flowerFree, false);
  assert.equal(live.meetsMinTai, true);

  // Flashcards with Singapore bonus tiles include types 34..45
  const rng = mulberry32(12);
  let sawBonus = false;
  for (let i = 0; i < 40; i++) {
    const f = generateTileFlashcard(rng, { includeSingaporeBonus: true });
    assert.equal(f.choices.length, 4);
    if (isBonusTile(f.tileType)) sawBonus = true;
  }
  assert.equal(sawBonus, true);

  const rm = new RoomManager({ rng: mulberry32(55) });
  try {
    const p1 = rm.createRoom({ playerName: 'Alice' });
    assert.equal(p1.view.variant, 'singapore');
    const started = rm.startGame(p1.code, p1.playerId);
    assert.equal(started.view.game.variant, 'singapore');
    assert.equal(started.view.game.wallReserve, 15);
    assert.ok(Array.isArray(started.view.game.players[0].bonusTiles));
    assert.ok(Array.isArray(started.view.game.players[1].bonusTiles), 'Bonus tiles are public!');
    assert.equal(Array.isArray(started.view.game.players[1].hand), false, 'Concealed hands stay private!');
  } finally {
    rm.dispose();
  }
});

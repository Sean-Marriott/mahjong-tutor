import test from 'node:test';
import assert from 'node:assert/strict';
import { createWall, tilesToCounts, TILE_TYPES } from '../src/engine/tiles.js';
import {
  calculateShanten,
  calculateStandardShanten,
  calculateSevenPairsShanten,
  isWinningHand,
  getTenpaiWaits,
  decomposeWinningHand,
  scoreWinningHand,
} from '../src/engine/handEval.js';

test('deck has 136 tiles with 4 copies of each of the 34 types', () => {
  assert.equal(TILE_TYPES.length, 34);
  const wall = createWall();
  assert.equal(wall.length, 136);
  const counts = tilesToCounts(wall);
  for (let t = 0; t < 34; t++) {
    assert.equal(counts[t], 4, `Expected 4 copies of tile ${t}`);
  }
});

test('winning hand (standard 4 melds + pair) returns shanten -1', () => {
  // 1-2-3 Dots, 3-4-5 Bamboo, 5-6-7 Char, Red Dragon Pong, East pair
  const hand = [0, 1, 2, 11, 12, 13, 22, 23, 24, 31, 31, 31, 27, 27];
  assert.equal(calculateShanten(hand, 0).shanten, -1);
  assert.equal(isWinningHand(hand, []), true);

  const decomp = decomposeWinningHand(hand, []);
  assert.equal(decomp.type, 'standard');
  assert.equal(decomp.melds.length, 4);
  assert.deepEqual(decomp.pair, [27, 27]);
});

test('open melds correctly reduce neededMelds in shanten calculation', () => {
  // 2 open melds + 8 concealed tiles (2 melds + pair) -> winning hand
  const concealed = [0, 1, 2, 22, 23, 24, 27, 27];
  const openMelds = [
    { type: 'pong', tiles: [31, 31, 31] },
    { type: 'chow', tiles: [11, 12, 13] },
  ];
  assert.equal(calculateShanten(concealed, openMelds.length).shanten, -1);
  assert.equal(isWinningHand(concealed, openMelds), true);

  // 7 concealed tiles (tenpai with 2 open melds)
  const tenpai = [0, 1, 2, 22, 23, 27, 27];
  assert.equal(calculateShanten(tenpai, 2).shanten, 0);
  assert.deepEqual(getTenpaiWaits(tenpai, openMelds), [21, 24]);
});

test('Seven Pairs shanten handles valid pairs, 4-of-a-kind edge case, and open melds', () => {
  const sevenPairs = [0, 0, 2, 2, 10, 10, 14, 14, 20, 20, 27, 27, 31, 31];
  assert.equal(calculateSevenPairsShanten(tilesToCounts(sevenPairs), 0), -1);
  assert.equal(isWinningHand(sevenPairs, []), true);

  // 4 copies of 1-Dot only counts as 1 unique pair (cannot form 7 distinct pairs without replacing 2)
  const fourOfKind = [0, 0, 0, 0, 2, 2, 10, 10, 14, 14, 20, 20, 27, 27];
  assert.ok(calculateSevenPairsShanten(tilesToCounts(fourOfKind), 0) >= 1);
  assert.equal(isWinningHand(fourOfKind, []), false);

  // Disallowed with open melds
  assert.equal(calculateSevenPairsShanten(tilesToCounts(sevenPairs), 1), Infinity);
});

test('getTenpaiWaits handles ryanmen, kanchan, penchan, shanpon, and excludes 5th copy', () => {
  // Two-sided (4-5 Dots -> 3, 6 Dots)
  const ryanmen = [9, 10, 11, 18, 19, 20, 31, 31, 31, 27, 27, 3, 4];
  assert.deepEqual(getTenpaiWaits(ryanmen, []), [2, 5]);

  // Middle/gap (3-5 Dots -> 4 Dots)
  const kanchan = [9, 10, 11, 18, 19, 20, 31, 31, 31, 27, 27, 2, 4];
  assert.deepEqual(getTenpaiWaits(kanchan, []), [3]);

  // Edge (1-2 Dots -> 3 Dots)
  const penchan = [9, 10, 11, 18, 19, 20, 31, 31, 31, 27, 27, 0, 1];
  assert.deepEqual(getTenpaiWaits(penchan, []), [2]);

  // Dual-pair (Shanpon: 5 Bamboo & East Wind)
  const shanpon = [0, 1, 2, 18, 19, 20, 31, 31, 31, 13, 13, 27, 27];
  assert.deepEqual(getTenpaiWaits(shanpon, []), [13, 27]);

  // Exclude 5th copy: holding 4 of tile 0 (1 Dot) -> cannot wait on tile 0!
  const noFifth = [0, 0, 0, 0, 1, 2, 9, 10, 11, 18, 19, 20, 27];
  const waits = getTenpaiWaits(noFifth, []);
  assert.equal(waits.includes(0), false, 'Should never include a 5th copy of 1 Dot');
  assert.equal(waits.includes(27), true);
});

test('calculateStandardShanten gives exact values for 1-shanten and 2-shanten', () => {
  // 1-shanten: 3 melds + 2 pairs + 2 isolated? No, 3 melds + pair + 1-2 + isolated = 0? Wait 3 melds + pair + 1-2 is 13 tiles tenpai.
  // 3 melds + 1-2 + 5-6 (13 tiles, missing pair) -> needs 1 tile to reach tenpai? Actually 3 melds + 2 protos = shanten 1!
  const oneShanten = [0, 1, 2, 9, 10, 11, 18, 19, 20, 3, 4, 14, 15];
  assert.equal(calculateStandardShanten(tilesToCounts(oneShanten), 0), 1);

  // 2-shanten
  const twoShanten = [0, 1, 2, 9, 10, 11, 3, 4, 14, 15, 22, 27, 30];
  assert.equal(calculateStandardShanten(tilesToCounts(twoShanten), 0), 2);
});

test('scoreWinningHand identifies Dragon Pong, Concealed, Self-Draw, Flush, All Simples, Seven Pairs', () => {
  // Full Flush in Dots + All Simples + Concealed + Self-Draw + All Sequences
  const flushSimples = [1, 2, 3, 2, 3, 4, 4, 5, 6, 5, 6, 7, 3, 3];
  const s1 = scoreWinningHand({
    concealedTiles: flushSimples,
    openMelds: [],
    winTile: 3,
    isSelfDraw: true,
    seatWind: 0,
    roundWind: 0,
  });
  const names1 = s1.patterns.map((p) => p.name);
  assert.ok(names1.includes('Full Flush (Chinitsu)'));
  assert.ok(names1.includes('All Simples (Tanyao)'));
  assert.ok(names1.includes('Self-Draw (Tsumo)'));
  assert.ok(names1.includes('Concealed Hand'));
  assert.ok(s1.totalFan >= 9);

  // Dragon Pong + Seat/Round Wind Pong
  const honors = [0, 1, 2, 9, 10, 11, 31, 31, 31, 27, 27, 27, 4, 4];
  const s2 = scoreWinningHand({
    concealedTiles: honors,
    openMelds: [],
    winTile: 4,
    isSelfDraw: false,
    seatWind: 0,
    roundWind: 0,
  });
  const names2 = s2.patterns.map((p) => p.name);
  assert.ok(names2.includes('Red Dragon Pong'));
  assert.ok(names2.includes('Seat Wind (East)'));
  assert.ok(names2.includes('Round Wind (East)'));

  // Seven Pairs
  const sevenPairs = [0, 0, 2, 2, 10, 10, 14, 14, 20, 20, 27, 27, 31, 31];
  const s3 = scoreWinningHand({ concealedTiles: sevenPairs, openMelds: [], isSelfDraw: false });
  assert.ok(s3.patterns.some((p) => p.name === 'Seven Pairs'));
});

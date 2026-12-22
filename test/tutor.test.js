import test from 'node:test';
import assert from 'node:assert/strict';
import { tilesToCounts } from '../src/engine/tiles.js';
import {
  evaluateDiscards,
  evaluateClaim,
  summarizeHandDetails,
  generateTileFlashcard,
  generateWaitQuiz,
  generateDiscardQuiz,
} from '../src/engine/tutor.js';
import { calculateShanten, analyzeHandGroups } from '../src/engine/handEval.js';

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

test('evaluateDiscards prefers dropping isolated wind to reach Tenpai', () => {
  // 3 complete melds + pair 5B + 3-4D + lone North Wind (30)
  const hand = [1, 2, 3, 9, 10, 11, 18, 19, 20, 13, 13, 2, 3, 30];
  const res = evaluateDiscards(hand, [], tilesToCounts(hand));
  assert.equal(res.bestDiscardType, 30, 'Should discard isolated North Wind');
  assert.equal(res.bestOption.shanten, 0);
  // Waits on 1D (0) and 4D (3): 4-1? Wait 2,3 are ranks 3D and 4D -> waits on 2D (1) and 5D (4)
  // Tile 1 appears once in hand, tile 4 appears 0 times -> 3 + 4 = 7 live copies
  assert.equal(res.bestOption.ukeire, 7);
});

test('evaluateDiscards deducts visible tiles accurately from ukeire', () => {
  const hand = [9, 10, 11, 18, 19, 20, 31, 31, 31, 27, 27, 3, 4, 30];
  const visNoDiscards = tilesToCounts(hand);
  const res1 = evaluateDiscards(hand, [], visNoDiscards);
  assert.equal(res1.bestDiscardType, 30);
  // 4-5D waits on 3D (2) and 6D (5) -> 4 + 4 = 8 copies
  assert.equal(res1.bestOption.ukeire, 8);

  const visWithUsed = tilesToCounts(hand);
  visWithUsed[2] = 4; // All 4 copies of 3D visible
  visWithUsed[5] = 2; // 2 copies of 6D visible
  const res2 = evaluateDiscards(hand, [], visWithUsed);
  assert.equal(res2.bestOption.ukeire, 2);
});

test('evaluateClaim always recommends Win when available', () => {
  const hand = [0, 1, 2, 9, 10, 11, 18, 19, 20, 31, 31, 31, 27];
  const advice = evaluateClaim({
    concealedTiles: hand,
    openMelds: [],
    discardTile: 27,
    claimOptions: { win: true, pong: false, kong: false, chows: [] },
    visibleCounts: tilesToCounts(hand),
  });
  assert.equal(advice.recommendedAction, 'win');
});

test('evaluateClaim recommends Dragon Pong for bonus fan', () => {
  const hand = [0, 1, 2, 9, 10, 11, 22, 23, 27, 27, 31, 31, 14];
  const advice = evaluateClaim({
    concealedTiles: hand,
    openMelds: [],
    discardTile: 31,
    claimOptions: { win: false, pong: true, kong: false, chows: [] },
    visibleCounts: tilesToCounts(hand),
  });
  assert.equal(advice.recommendedAction, 'pong');
});

test('drill generators produce valid solvable exercises', () => {
  const rng = mulberry32(42);
  for (let i = 0; i < 10; i++) {
    const f = generateTileFlashcard(rng);
    assert.equal(f.choices.length, 4);
    assert.ok(f.choices.some((c) => c.type === f.answer.type));

    const w = generateWaitQuiz(rng);
    assert.equal(w.hand.length, 13);
    assert.ok(w.waits.length >= 1 && w.waits.length <= 4);

    const d = generateDiscardQuiz(rng);
    assert.equal(d.hand.length, 14);
    assert.ok(d.bestTypes.length >= 1);
  }
});

test('summarizeHandDetails returns structure counts, suit mix, paths, and helpful tiles', () => {
  // Heavy Dots + Red Dragon pair + East pair, no open melds, no bonus tiles (Singapore)
  const hand = [0, 1, 2, 3, 4, 5, 6, 7, 31, 31, 27, 27, 13];
  const shantenInfo = calculateShanten(hand, 0, { allowSevenPairs: false });
  const handGroups = analyzeHandGroups(hand, []);
  const details = summarizeHandDetails({
    concealedTiles: hand,
    openMelds: [],
    bonusTiles: [],
    seatWind: 0,
    roundWind: 0,
    variant: 'singapore',
    shantenInfo,
    handGroups,
    visibleCounts: tilesToCounts(hand),
  });

  assert.equal(details.suitCounts.dots, 8);
  assert.equal(details.suitCounts.honors, 4);
  assert.equal(details.suitCounts.bamboo, 1);
  assert.ok(details.progressSummary.includes('4 melds'));
  assert.ok(details.patterns.some((p) => p.name.includes('Flower-Free')));
  assert.ok(details.patterns.some((p) => p.name.includes('Red Dragon Pair') && p.status === 'close'));
  assert.ok(details.patterns.some((p) => p.name.includes('Full Flush (Dots)')));
});

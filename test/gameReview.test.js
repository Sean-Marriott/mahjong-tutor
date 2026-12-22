import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDiscardMove,
  classifyClaimMove,
  buildGameReview,
} from '../src/engine/gameReview.js';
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

test('classifyDiscardMove grades best, excellent, good, inaccuracy, mistake, and blunder accurately', () => {
  assert.equal(
    classifyDiscardMove({ chosenType: 30, chosenShanten: 1, chosenUkeire: 20, bestType: 30, bestShanten: 1, bestUkeire: 20 }).grade,
    'best'
  );
  assert.equal(
    classifyDiscardMove({ chosenType: 0, chosenShanten: 1, chosenUkeire: 19, bestType: 30, bestShanten: 1, bestUkeire: 20 }).grade,
    'excellent'
  );
  assert.equal(
    classifyDiscardMove({ chosenType: 0, chosenShanten: 1, chosenUkeire: 16, bestType: 30, bestShanten: 1, bestUkeire: 20 }).grade,
    'good'
  );
  assert.equal(
    classifyDiscardMove({ chosenType: 0, chosenShanten: 1, chosenUkeire: 13, bestType: 30, bestShanten: 1, bestUkeire: 20 }).grade,
    'inaccuracy'
  );
  assert.equal(
    classifyDiscardMove({ chosenType: 0, chosenShanten: 2, chosenUkeire: 20, bestType: 30, bestShanten: 1, bestUkeire: 20 }).grade,
    'mistake'
  );
  assert.equal(
    classifyDiscardMove({ chosenType: 0, chosenShanten: 1, chosenUkeire: 12, bestType: 30, bestShanten: 0, bestUkeire: 8 }).grade,
    'blunder'
  );
});

test('classifyClaimMove marks missed winning tile as blunder and matching tutor as best', () => {
  const missedWin = classifyClaimMove({
    chosenAction: 'pass',
    legal: { win: true, pong: false, kong: false, chows: [] },
    advice: { recommendedAction: 'win', confidence: 'must', reason: 'Wins now!' },
    discardType: 27,
  });
  assert.equal(missedWin.grade, 'blunder');
  assert.equal(missedWin.accuracy, 0);

  const matched = classifyClaimMove({
    chosenAction: 'pong',
    legal: { win: false, pong: true, kong: false, chows: [] },
    advice: { recommendedAction: 'pong', confidence: 'strong', reason: 'Dragon pong!' },
    discardType: 31,
  });
  assert.equal(matched.grade, 'best');
  assert.equal(matched.accuracy, 100);
});

test('MahjongGame records review moves, cleanly pops on Undo, and builds full Game Review summary', () => {
  const game = new MahjongGame({ variant: 'singapore', rng: mulberry32(44) });
  const firstTile = game.state.players[0].hand[0];
  game.discardTile(firstTile.id, { byId: true, recordTutor: true });
  assert.equal(game.getGameReviewForSeat(0).totalMoves, 1);

  // Undo must remove the undone move from the review log
  assert.equal(game.undo(), true);
  assert.equal(game.getGameReviewForSeat(0).totalMoves, 0);

  // Play the optimal move, step AI turns, verify accuracy & chart points
  const bestType = game.getHumanTutorAnalysis().discardEval.bestDiscardType;
  const bestTile = game.state.players[0].hand.find((t) => t.type === bestType);
  game.discardTile(bestTile.id, { byId: true, recordTutor: true });

  const rev = game.getGameReviewForSeat(0);
  assert.equal(rev.totalMoves, 1);
  assert.equal(rev.accuracy, 100);
  assert.equal(rev.counts.best, 1);
  assert.equal(rev.chartPoints.length, 1);
  assert.equal(rev.keyMoments.length, 0);

  // Direct buildGameReview check with mixed moves
  const mixed = buildGameReview({
    moves: [
      { grade: 'best', accuracy: 100, shantenAfter: 2, shortLabel: 'Discard N', headline: 'Best' },
      { grade: 'mistake', accuracy: 30, shantenAfter: 3, ukeireDiff: 12, shortLabel: 'Discard 4D', headline: 'Stepped back' },
    ],
  });
  assert.equal(mixed.accuracy, 65);
  assert.deepEqual(mixed.keyMoments, [1]);
  assert.equal(mixed.biggestMiss.moveIndex, 1);
});

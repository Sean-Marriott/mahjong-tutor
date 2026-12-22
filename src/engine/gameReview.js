import { formatTileName, formatShortName, WIND_NAMES } from './tiles.js';

export const MOVE_GRADES = {
  best: { id: 'best', label: 'Best', symbol: '★', color: '#2ecc71', bg: 'rgba(46, 204, 113, 0.18)', score: 100 },
  excellent: { id: 'excellent', label: 'Excellent', symbol: '✓', color: '#58d68d', bg: 'rgba(88, 214, 141, 0.15)', score: 92 },
  good: { id: 'good', label: 'Good', symbol: '•', color: '#7db4ea', bg: 'rgba(125, 180, 234, 0.15)', score: 80 },
  inaccuracy: { id: 'inaccuracy', label: 'Inaccuracy', symbol: '?!', color: '#f4c542', bg: 'rgba(244, 197, 66, 0.18)', score: 60 },
  mistake: { id: 'mistake', label: 'Mistake', symbol: '?', color: '#f39c12', bg: 'rgba(243, 156, 18, 0.2)', score: 30 },
  blunder: { id: 'blunder', label: 'Blunder', symbol: '??', color: '#e74c3c', bg: 'rgba(231, 76, 60, 0.2)', score: 0 },
};

export const GRADE_ORDER = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

function describeShantenSimple(s) {
  if (s <= -1) return 'Winning';
  if (s === 0) return 'Ready (Tenpai)';
  return `${s} away`;
}

export function classifyDiscardMove({
  chosenType,
  chosenShanten,
  chosenUkeire,
  bestType,
  bestShanten,
  bestUkeire,
  bestReason = '',
}) {
  const shantenLoss = Math.max(0, chosenShanten - bestShanten);
  const ukeireDiff = Math.max(0, bestUkeire - chosenUkeire);
  const chosenName = formatTileName(chosenType);
  const bestName = formatTileName(bestType);

  let grade = 'best';
  let headline = '';
  let coachNote = '';

  if (shantenLoss === 0 && ukeireDiff === 0) {
    grade = 'best';
    headline = `Best discard: ${chosenName}`;
    coachNote = bestReason || `Matched the top engine choice (${chosenUkeire} live improving draws, ${describeShantenSimple(chosenShanten)}).`;
  } else if ((bestShanten === 0 && chosenShanten > 0) || shantenLoss >= 2) {
    grade = 'blunder';
    headline =
      bestShanten === 0 && chosenShanten > 0
        ? `Broke Ready (Tenpai)!`
        : `Dropped ${shantenLoss} steps back!`;
    coachNote = `Discarding ${chosenName} moved you to ${describeShantenSimple(chosenShanten)} instead of ${describeShantenSimple(bestShanten)}. Playing ${bestName} kept ${bestUkeire} live draws.`;
  } else if (shantenLoss === 1 || ukeireDiff >= 11) {
    grade = 'mistake';
    headline =
      shantenLoss === 1
        ? `Stepped backward to ${describeShantenSimple(chosenShanten)}`
        : `Lost ${ukeireDiff} live draws`;
    coachNote =
      shantenLoss === 1
        ? `Discarding ${chosenName} pushed your hand 1 tile farther away. ${bestName} kept you at ${describeShantenSimple(bestShanten)} with ${bestUkeire} live draws.`
        : `${bestName} (${bestUkeire} live draws) kept much wider winning chances than ${chosenName} (${chosenUkeire} live draws).`;
  } else if (ukeireDiff >= 6) {
    grade = 'inaccuracy';
    headline = `Narrowed your hand (-${ukeireDiff} draws)`;
    coachNote = `${chosenName} kept ${chosenUkeire} live draws, while ${bestName} kept ${bestUkeire}. Still playable, just less flexible.`;
  } else if (ukeireDiff >= 3) {
    grade = 'good';
    headline = `Solid discard (-${ukeireDiff} draws)`;
    coachNote = `${chosenName} (${chosenUkeire} draws) is very reasonable — ${bestName} (${bestUkeire} draws) was only slightly wider.`;
  } else {
    grade = 'excellent';
    headline = `Nearly optimal (-${ukeireDiff} draw${ukeireDiff === 1 ? '' : 's'})`;
    coachNote = `${chosenName} (${chosenUkeire} draws) is practically tied with ${bestName} (${bestUkeire} draws).`;
  }

  return {
    grade,
    accuracy: MOVE_GRADES[grade].score,
    shantenLoss,
    ukeireDiff,
    headline,
    coachNote,
  };
}

function formatClaimLabel(action, option) {
  if (action === 'win') return 'WIN (Hu)';
  if (action === 'kong') return 'Kong';
  if (action === 'pong') return 'Pong';
  if (action === 'chow' && Array.isArray(option)) {
    return `Chow ${option.map(formatShortName).join('-')}`;
  }
  return 'Pass';
}

export function classifyClaimMove({
  chosenAction,
  chosenOption = null,
  legal = {},
  advice,
  discardType,
}) {
  const recAction = advice.recommendedAction;
  const recOption = advice.recommendedOption || null;
  const tileName = formatTileName(discardType);
  const chosenLabel = formatClaimLabel(chosenAction, chosenOption);
  const recLabel = formatClaimLabel(recAction, recOption);

  let grade = 'best';
  let headline = '';
  let coachNote = '';

  if (legal.win && chosenAction !== 'win') {
    grade = 'blunder';
    headline = `Missed Winning Tile (${tileName})!`;
    coachNote = `Claiming ${tileName} would have won the hand right away! Passing also triggers Sacred Discard (Guo Shui) until your next draw.`;
  } else if (chosenAction === recAction) {
    grade = 'best';
    headline = `Best call: ${chosenLabel}`;
    coachNote = advice.reason;
  } else if (advice.confidence === 'strong') {
    grade = 'mistake';
    headline = `Missed strong ${recLabel}`;
    coachNote = `You chose ${chosenLabel}, but ${recLabel} was strongly favored. ${advice.reason}`;
  } else if (advice.confidence === 'suggest' && (chosenAction === 'pass' || recAction === 'pass')) {
    grade = 'inaccuracy';
    headline = `${recLabel} slightly preferred over ${chosenLabel}`;
    coachNote = advice.reason;
  } else {
    grade = 'good';
    headline = `Playable call: ${chosenLabel}`;
    coachNote = `Tutor leaned slightly toward ${recLabel}. ${advice.reason}`;
  }

  return {
    grade,
    accuracy: MOVE_GRADES[grade].score,
    headline,
    coachNote,
  };
}

function getRatingLabel(accuracy) {
  if (accuracy === null) return 'In Progress';
  if (accuracy >= 92) return 'Masterful!';
  if (accuracy >= 82) return 'Sharp Play';
  if (accuracy >= 70) return 'Solid Hand';
  if (accuracy >= 55) return 'Room to Grow';
  return 'Great Learning Hand';
}

export function buildGameReview({
  id = `rev-${Date.now()}`,
  moves = [],
  outcome = null,
  variant = 'singapore',
  roundWind = 0,
  roundNumber = 1,
  seatWind = 0,
  playerName = 'You',
  scoreDelta = 0,
  timestamp = Date.now(),
}) {
  const counts = {
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };

  let accuracySum = 0;
  const keyMoments = [];
  const chartPoints = [];
  let biggestMiss = null;

  moves.forEach((m, idx) => {
    const g = MOVE_GRADES[m.grade] ? m.grade : 'good';
    counts[g]++;
    accuracySum += typeof m.accuracy === 'number' ? m.accuracy : MOVE_GRADES[g].score;

    if (g === 'blunder' || g === 'mistake' || g === 'inaccuracy') {
      keyMoments.push(idx);
      if (
        !biggestMiss ||
        (m.accuracy ?? 100) < (biggestMiss.accuracy ?? 100) ||
        ((m.accuracy ?? 100) === (biggestMiss.accuracy ?? 100) && (m.ukeireDiff || 0) > (biggestMiss.ukeireDiff || 0))
      ) {
        biggestMiss = { ...m, moveIndex: idx };
      }
    }

    chartPoints.push({
      moveIndex: idx,
      moveNumber: idx + 1,
      shanten: typeof m.shantenAfter === 'number' ? m.shantenAfter : 3,
      grade: g,
      label: m.shortLabel || `Move ${idx + 1}`,
    });
  });

  const accuracy = moves.length > 0 ? Math.round(accuracySum / moves.length) : null;
  const ratingLabel = getRatingLabel(accuracy);

  let coachSummary = '';
  if (moves.length === 0) {
    coachSummary = 'Make a few moves to generate your move-by-move accuracy review.';
  } else if (keyMoments.length === 0) {
    coachSummary = `Incredible hand — zero inaccuracies across all ${moves.length} decisions!`;
  } else if (biggestMiss) {
    coachSummary = `${counts.best + counts.excellent} strong move${counts.best + counts.excellent === 1 ? '' : 's'} and ${keyMoments.length} key moment${keyMoments.length === 1 ? '' : 's'}. Review Move #${biggestMiss.moveIndex + 1} (${biggestMiss.headline}) first.`;
  }

  return {
    id,
    timestamp,
    variant,
    roundWind,
    roundWindName: WIND_NAMES[roundWind] || 'East',
    roundNumber,
    seatWind,
    seatWindName: WIND_NAMES[seatWind] || 'East',
    playerName,
    scoreDelta,
    outcome: outcome || { status: 'in_progress', label: 'Current Hand' },
    accuracy,
    ratingLabel,
    totalMoves: moves.length,
    counts,
    keyMoments,
    chartPoints,
    biggestMiss,
    coachSummary,
    moves,
  };
}

import {
  TILE_TYPES,
  ALL_TILE_TYPES,
  isHonorTile,
  isSimpleTile,
  isSuitTile,
  isTerminalTile,
  tileRank,
  tileSuitIndex,
  tilesToCounts,
  formatShortName,
  formatTileName,
} from './tiles.js';
import {
  calculateShanten,
  getTenpaiWaits,
} from './handEval.js';

export function getVisibleCounts(visibleTiles) {
  const counts = new Array(34).fill(0);
  for (const item of visibleTiles) {
    const t = typeof item === 'number' ? item : item.type;
    if (t >= 0 && t < 34) counts[t]++;
  }
  return counts;
}

export function describeShanten(shanten) {
  if (shanten <= -1) return 'Winning Hand!';
  if (shanten === 0) return 'Ready (Tenpai)';
  if (shanten === 1) return '1 tile away';
  return `${shanten} tiles away`;
}

// Strategic tie-break heuristic for equal-shanten, equal-ukeire discards
function tileKeepValue(type, counts) {
  const c = counts[type];
  let value = 0;
  if (isHonorTile(type)) {
    // Isolated honor is easiest to let go; pairs/triplets are very valuable
    if (c === 1) value -= 25;
    else if (c === 2) value += 12;
    else value += 35;
    if (type >= 31) value += 4; // Dragons always worth 1 fan
  } else {
    const r = tileRank(type);
    // Middle tiles connect in more directions
    if (r >= 3 && r <= 7) value += 10;
    else if (r === 2 || r === 8) value += 5;
    else value -= 5; // Terminals 1, 9

    // Check local connectivity
    const suitStart = Math.floor(type / 9) * 9;
    const prev1 = type - 1 >= suitStart ? counts[type - 1] : 0;
    const prev2 = type - 2 >= suitStart ? counts[type - 2] : 0;
    const next1 = type + 1 < suitStart + 9 ? counts[type + 1] : 0;
    const next2 = type + 2 < suitStart + 9 ? counts[type + 2] : 0;

    if (prev1 > 0) value += 8;
    if (next1 > 0) value += 8;
    if (prev2 > 0) value += 4;
    if (next2 > 0) value += 4;
    if (c >= 2) value += 10;
    if (c >= 3) value += 20;
  }

  // Subtle flush bonus if the hand leans heavily toward one suit
  if (isSuitTile(type)) {
    const suit = tileSuitIndex(type);
    const suitTotals = [0, 0, 0];
    for (let t = 0; t < 27; t++) {
      suitTotals[tileSuitIndex(t)] += counts[t];
    }
    const maxSuit = Math.max(...suitTotals);
    if (maxSuit >= 7 && suitTotals[suit] === maxSuit) {
      value += 4;
    }
  }
  return value;
}

function formatWaitList(improvingTiles, limit = 6) {
  if (improvingTiles.length === 0) return 'none';
  const shown = improvingTiles.slice(0, limit).map((x) => formatShortName(x.type));
  const extra = improvingTiles.length > limit ? ` +${improvingTiles.length - limit} more` : '';
  return `${shown.join(', ')}${extra}`;
}

function explainDiscard(discardType, result, best, countsBefore) {
  const name = formatTileName(discardType);
  const c = countsBefore[discardType];
  const isIsolatedHonor = isHonorTile(discardType) && c === 1;
  const isIsolatedTerm = isTerminalTile(discardType) && tileKeepValue(discardType, countsBefore) <= 0 && c === 1;

  if (result.shanten > best.shanten) {
    const diff = result.shanten - best.shanten;
    return `Discarding ${name} steps your hand backward (${diff} extra tile${diff > 1 ? 's' : ''} needed to reach Ready).`;
  }

  if (result.shanten === 0) {
    if (result.ukeire === 0) {
      return `Puts you Ready on ${formatWaitList(result.improvingTiles)}, but all winning copies are already visible!`;
    }
    const plural = result.ukeire === 1 ? 'copy' : 'copies';
    return `Ready (Tenpai)! Wait on ${formatWaitList(result.improvingTiles)} (${result.ukeire} live ${plural} left).`;
  }

  if (result.type === best.type) {
    if (isIsolatedHonor) {
      return `Best discard: ${name} is a lone honor tile with no sequence neighbors. Keeps ${result.ukeire} live improving draws (${formatWaitList(result.improvingTiles)}).`;
    }
    if (isIsolatedTerm) {
      return `Best discard: ${name} is an isolated edge tile (1 or 9) with fewer combinations. Leaves ${result.ukeire} live draws (${formatWaitList(result.improvingTiles)}).`;
    }
    if (result.ukeire > 0) {
      return `Strongest efficiency: keeps ${result.ukeire} live draws that improve your hand (${formatWaitList(result.improvingTiles)}).`;
    }
    return `Keeps the cleanest flexible shapes in your hand.`;
  }

  const gap = best.ukeire - result.ukeire;
  if (gap >= 4) {
    return `Keeps ${result.ukeire} useful draws — ${gap} fewer than discarding ${formatShortName(best.type)} (${best.ukeire}).`;
  }
  if (isHonorTile(discardType) && c >= 2) {
    return `Breaks a ${name} pair, cutting your chances by ${gap} live draw${gap === 1 ? '' : 's'}.`;
  }
  return `Solid alternative with ${result.ukeire} live draws (${formatWaitList(result.improvingTiles)}), slightly narrower than ${formatShortName(best.type)}.`;
}

export function evaluateDiscards(concealedTiles, openMelds = [], visibleCounts = null, { allowSevenPairs = true } = {}) {
  const counts = tilesToCounts(concealedTiles);
  const vis = visibleCounts ? visibleCounts.slice() : counts.slice();
  const openCount = openMelds.length;
  const shantenOpts = { allowSevenPairs };

  const uniqueTypes = [];
  for (let t = 0; t < 34; t++) {
    if (counts[t] > 0) uniqueTypes.push(t);
  }

  const options = [];
  for (const discardType of uniqueTypes) {
    counts[discardType]--;
    const shantenInfo = calculateShanten(counts, openCount, shantenOpts);
    const resultingShanten = shantenInfo.shanten;

    const improvingTiles = [];
    let ukeire = 0;
    for (let t = 0; t < 34; t++) {
      if (counts[t] >= 4) continue;
      counts[t]++;
      const next = calculateShanten(counts, openCount, shantenOpts).shanten;
      counts[t]--;
      if (next < resultingShanten) {
        const remaining = Math.max(0, 4 - vis[t]);
        improvingTiles.push({ type: t, remaining });
        ukeire += remaining;
      }
    }

    const keepVal = tileKeepValue(discardType, counts);
    counts[discardType]++;

    // Lower keepVal means better to discard
    options.push({
      type: discardType,
      name: formatTileName(discardType),
      shortName: formatShortName(discardType),
      shanten: resultingShanten,
      mode: shantenInfo.mode,
      ukeire,
      improvingTiles,
      discardPenalty: keepVal,
    });
  }

  options.sort((a, b) => {
    if (a.shanten !== b.shanten) return a.shanten - b.shanten;
    if (a.ukeire !== b.ukeire) return b.ukeire - a.ukeire;
    if (a.discardPenalty !== b.discardPenalty) return a.discardPenalty - b.discardPenalty;
    return b.type - a.type;
  });

  const best = options[0];
  for (const opt of options) {
    opt.isBest = best && opt.shanten === best.shanten && opt.ukeire === best.ukeire;
    opt.reason = explainDiscard(opt.type, opt, best, counts);
  }

  // Current shanten of the 14-tile hand
  const currentInfo = calculateShanten(counts, openCount, shantenOpts);
  let summaryHeadline = '';
  if (currentInfo.shanten === -1) {
    summaryHeadline = 'You have a WINNING hand! Declare Self-Draw Win (Hu)!';
  } else if (best.shanten === 0) {
    summaryHeadline = `Discard ${best.name} to reach Ready (Tenpai)!`;
  } else {
    summaryHeadline = `Best move: discard ${best.name} (${best.ukeire} live improving draws).`;
  }

  return {
    currentShanten: currentInfo.shanten,
    bestDiscardType: best ? best.type : null,
    bestOption: best || null,
    recommendations: options,
    summaryHeadline,
  };
}

export function evaluateClaim({
  concealedTiles,
  openMelds = [],
  discardTile,
  claimOptions = {},
  visibleCounts = null,
  seatWind = 0,
  roundWind = 0,
  allowSevenPairs = true,
  unitLabel = 'Fan',
}) {
  const discardType = typeof discardTile === 'number' ? discardTile : discardTile.type;
  const counts = tilesToCounts(concealedTiles);
  const vis = visibleCounts ? visibleCounts.slice() : counts.slice();
  const openCount = openMelds.length;
  const shantenOpts = { allowSevenPairs };

  // 1. Always Win if legal
  if (claimOptions.win) {
    return {
      recommendedAction: 'win',
      recommendedOption: null,
      confidence: 'must',
      reason: `Claiming ${formatTileName(discardType)} completes your winning hand right now! Always take the win.`,
    };
  }

  // Baseline: Pass (keep hand concealed)
  const baseShanten = calculateShanten(counts, openCount, shantenOpts).shanten;
  let baseUkeire = 0;
  for (let t = 0; t < 34; t++) {
    if (counts[t] >= 4) continue;
    counts[t]++;
    if (calculateShanten(counts, openCount, shantenOpts).shanten < baseShanten) {
      baseUkeire += Math.max(0, 4 - vis[t]);
    }
    counts[t]--;
  }

  const isValueHonor =
    discardType >= 31 || discardType === 27 + seatWind || discardType === 27 + roundWind;

  const candidates = [];

  // 2. Evaluate Kong
  if (claimOptions.kong) {
    const temp = concealedTiles.filter((tile) => {
      const t = typeof tile === 'number' ? tile : tile.type;
      return t !== discardType;
    });
    const nextShanten = calculateShanten(temp, openCount + 1, shantenOpts).shanten;
    const score = (baseShanten - nextShanten) * 100 + (isValueHonor ? 30 : 12);
    candidates.push({
      action: 'kong',
      option: null,
      shanten: nextShanten,
      ukeire: baseUkeire,
      score,
      reason: isValueHonor
        ? `Calling Kong on ${formatTileName(discardType)} locks in a valuable bonus ${unitLabel} quad and draws an extra tile!`
        : `Calling Kong on ${formatTileName(discardType)} locks a completed quad and gives you a bonus draw.`,
    });
  }

  // 3. Evaluate Pong
  if (claimOptions.pong) {
    let removed = 0;
    const afterPong = [];
    for (const tile of concealedTiles) {
      const t = typeof tile === 'number' ? tile : tile.type;
      if (t === discardType && removed < 2) {
        removed++;
      } else {
        afterPong.push(t);
      }
    }
    const evalAfter = evaluateDiscards(afterPong, [...openMelds, { type: 'pong', tiles: [discardType, discardType, discardType] }], vis, shantenOpts);
    const shantenDrop = baseShanten - evalAfter.bestOption.shanten;
    const score =
      shantenDrop * 100 +
      (evalAfter.bestOption.ukeire - baseUkeire) * 2 +
      (isValueHonor ? 40 : 0) -
      (isValueHonor ? 0 : 12);
    candidates.push({
      action: 'pong',
      option: null,
      shanten: evalAfter.bestOption.shanten,
      ukeire: evalAfter.bestOption.ukeire,
      score,
      reason: isValueHonor
        ? `Call Pong on ${formatTileName(discardType)}! It locks in a guaranteed +1 ${unitLabel} meld and brings your hand closer.`
        : shantenDrop > 0
          ? `Call Pong to jump closer to Ready (now ${describeShanten(evalAfter.bestOption.shanten)}, discard ${evalAfter.bestOption.shortName}).`
          : `Pong locks a triplet, though passing keeps your hand concealed and more flexible.`,
    });
  }

  // 4. Evaluate each Chow combination
  if (Array.isArray(claimOptions.chows)) {
    for (const chowTiles of claimOptions.chows) {
      const needed = chowTiles.filter((t) => t !== discardType);
      const used = [];
      const afterChow = [];
      for (const tile of concealedTiles) {
        const t = typeof tile === 'number' ? tile : tile.type;
        const idx = needed.findIndex((n, i) => n === t && !used.includes(i));
        if (idx !== -1) {
          used.push(idx);
        } else {
          afterChow.push(t);
        }
      }
      const evalAfter = evaluateDiscards(afterChow, [...openMelds, { type: 'chow', tiles: chowTiles }], vis, shantenOpts);
      const shantenDrop = baseShanten - evalAfter.bestOption.shanten;
      // Slightly higher threshold for Chow because opening hand sacrifices Concealed bonus
      const score = shantenDrop * 90 + (evalAfter.bestOption.ukeire - baseUkeire) * 1.5 - 24;
      candidates.push({
        action: 'chow',
        option: chowTiles,
        shanten: evalAfter.bestOption.shanten,
        ukeire: evalAfter.bestOption.ukeire,
        score,
        reason:
          shantenDrop > 0 && evalAfter.bestOption.shanten <= 1
            ? `Call Chow (${chowTiles.map(formatShortName).join('-')}) to jump straight to ${describeShanten(evalAfter.bestOption.shanten)}!`
            : `Calling Chow exposes your hand early and shrinks flexibility — passing is usually stronger here.`,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];

  if (!top || top.score <= 8) {
    return {
      recommendedAction: 'pass',
      recommendedOption: null,
      confidence: 'suggest',
      reason: top
        ? `Pass for now: staying concealed preserves your hand bonus and keeps your tiles flexible.`
        : `No claim available — pass to continue.`,
    };
  }

  return {
    recommendedAction: top.action,
    recommendedOption: top.option,
    confidence: top.score >= 55 ? 'strong' : 'suggest',
    reason: top.reason,
  };
}

// ---------- Drill Generators ----------

function shuffle(arr, rng = Math.random) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function generateTileFlashcard(rng = Math.random, { includeSingaporeBonus = false } = {}) {
  const pool = includeSingaporeBonus ? ALL_TILE_TYPES : TILE_TYPES;
  // Slightly boost chance of showing a Singapore bonus tile when enabled so learners drill them fast
  let info;
  if (includeSingaporeBonus && rng() < 0.35) {
    info = pool[34 + Math.floor(rng() * 12)];
  } else {
    info = pool[Math.floor(rng() * pool.length)];
  }
  const type = info.type;
  const distractors = [];
  // Prefer same suit for 2 distractors so the quiz actually teaches reading carefully
  const sameSuit = pool.filter((t) => t.suit === info.suit && t.type !== type);
  const others = pool.filter((t) => t.suit !== info.suit);
  for (const d of shuffle(sameSuit, rng).slice(0, 2)) distractors.push(d);
  for (const d of shuffle(others, rng)) {
    if (distractors.length >= 3) break;
    distractors.push(d);
  }
  const choices = shuffle([info, ...distractors], rng);
  return {
    tileType: type,
    answer: info,
    choices,
    tip: info.mnemonic,
  };
}

function randomCompleteMeld(rng = Math.random, usedCounts) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const isChow = rng() < 0.65;
    if (isChow) {
      const suit = Math.floor(rng() * 3);
      const startRank = Math.floor(rng() * 7); // 0..6
      const t = suit * 9 + startRank;
      if (usedCounts[t] < 4 && usedCounts[t + 1] < 4 && usedCounts[t + 2] < 4) {
        usedCounts[t]++; usedCounts[t + 1]++; usedCounts[t + 2]++;
        return [t, t + 1, t + 2];
      }
    } else {
      const t = Math.floor(rng() * 34);
      if (usedCounts[t] <= 1) {
        usedCounts[t] += 3;
        return [t, t, t];
      }
    }
  }
  return null;
}

function classifyWaitPattern(partialTiles, waits) {
  if (waits.length >= 3) return 'Multi-Sided Wait';
  if (waits.length === 2) {
    if (partialTiles.length === 2) {
      const a = partialTiles[0];
      const b = partialTiles[1];
      if (isSuitTile(a) && isSuitTile(b) && Math.abs(a - b) === 1 && tileSuitIndex(a) === tileSuitIndex(b)) {
        return 'Two-Sided Wait (Ryanmen)';
      }
    }
    return 'Dual-Pair Wait (Shanpon)';
  }
  if (partialTiles.length === 1) return 'Pair Wait (Tanki)';
  if (partialTiles.length === 2) {
    const a = Math.min(partialTiles[0], partialTiles[1]);
    const b = Math.max(partialTiles[0], partialTiles[1]);
    if (b - a === 2) return 'Closed / Middle Wait (Kanchan)';
    if (b - a === 1) return 'Edge Wait (Penchan)';
  }
  return 'Single Wait';
}

export function generateWaitQuiz(rng = Math.random) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const used = new Array(34).fill(0);
    const melds = [];
    let ok = true;
    for (let i = 0; i < 3; i++) {
      const m = randomCompleteMeld(rng, used);
      if (!m) { ok = false; break; }
      melds.push(m);
    }
    if (!ok) continue;

    const patternChoice = rng();
    let tiles = [];
    let partialDesc = [];

    if (patternChoice < 0.35) {
      // Two-sided wait (e.g., 4-5 waiting on 3 or 6) + pair
      const suit = Math.floor(rng() * 3);
      const start = 1 + Math.floor(rng() * 6); // ranks 2..7
      const a = suit * 9 + start;
      const b = a + 1;
      const p = Math.floor(rng() * 34);
      if (used[a] >= 4 || used[b] >= 4 || used[p] > 2) continue;
      used[a]++; used[b]++; used[p] += 2;
      partialDesc = [a, b];
      tiles = [...melds.flat(), p, p, a, b];
    } else if (patternChoice < 0.55) {
      // Closed/middle wait (e.g., 3-5 waiting on 4) + pair
      const suit = Math.floor(rng() * 3);
      const start = Math.floor(rng() * 7);
      const a = suit * 9 + start;
      const b = a + 2;
      const p = Math.floor(rng() * 34);
      if (used[a] >= 4 || used[b] >= 4 || used[p] > 2) continue;
      used[a]++; used[b]++; used[p] += 2;
      partialDesc = [a, b];
      tiles = [...melds.flat(), p, p, a, b];
    } else if (patternChoice < 0.72) {
      // Edge wait (1-2 waiting on 3 OR 8-9 waiting on 7) + pair
      const suit = Math.floor(rng() * 3);
      const low = rng() < 0.5;
      const a = suit * 9 + (low ? 0 : 7);
      const b = a + 1;
      const p = Math.floor(rng() * 34);
      if (used[a] >= 4 || used[b] >= 4 || used[p] > 2) continue;
      used[a]++; used[b]++; used[p] += 2;
      partialDesc = [a, b];
      tiles = [...melds.flat(), p, p, a, b];
    } else if (patternChoice < 0.88) {
      // Dual-pair wait (Shanpon)
      const p1 = Math.floor(rng() * 34);
      const p2 = Math.floor(rng() * 34);
      if (p1 === p2 || used[p1] > 2 || used[p2] > 2) continue;
      used[p1] += 2; used[p2] += 2;
      partialDesc = [p1, p2];
      tiles = [...melds.flat(), p1, p1, p2, p2];
    } else {
      // Single pair wait (Tanki)
      const m4 = randomCompleteMeld(rng, used);
      if (!m4) continue;
      const single = Math.floor(rng() * 34);
      if (used[single] >= 4) continue;
      used[single]++;
      partialDesc = [single];
      tiles = [...melds.flat(), ...m4, single];
    }

    tiles.sort((a, b) => a - b);
    const waits = getTenpaiWaits(tiles, []);
    if (waits.length >= 1 && waits.length <= 4) {
      const patternLabel = classifyWaitPattern(partialDesc, waits);
      return {
        hand: tiles.map((type, idx) => ({ id: idx, type })),
        waits,
        patternLabel,
        explanation: `This is a ${patternLabel}. Adding ${waits.map(formatTileName).join(' or ')} completes 4 melds + 1 pair!`,
      };
    }
  }
  // Safe deterministic fallback
  const hand = [0, 1, 2, 9, 10, 11, 18, 19, 20, 27, 27, 3, 4];
  return {
    hand: hand.map((type, idx) => ({ id: idx, type })),
    waits: [2, 5],
    patternLabel: 'Two-Sided Wait (Ryanmen)',
    explanation: 'You have 3 complete melds and a pair of East Winds. The 4-5 of Dots waits on either 3 Dots or 6 Dots!',
  };
}

export function generateDiscardQuiz(rng = Math.random) {
  for (let attempt = 0; attempt < 50; attempt++) {
    // Build a realistic 14-tile hand at 1-shanten or 2-shanten with a clear best discard
    const deck = [];
    for (let t = 0; t < 34; t++) {
      for (let c = 0; c < 4; c++) deck.push(t);
    }
    const shuffled = shuffle(deck, rng);
    const sample = shuffled.slice(0, 14).sort((a, b) => a - b);
    const evalResult = evaluateDiscards(sample, [], tilesToCounts(sample));
    if (evalResult.currentShanten >= 0 && evalResult.recommendations.length >= 6) {
      const best = evalResult.recommendations[0];
      const worst = evalResult.recommendations[evalResult.recommendations.length - 1];
      const runnerUp = evalResult.recommendations.find((r) => !r.isBest);
      if (runnerUp && (best.shanten < worst.shanten || best.ukeire - runnerUp.ukeire >= 3)) {
        return {
          hand: sample.map((type, idx) => ({ id: idx, type })),
          evalResult,
          bestTypes: evalResult.recommendations.filter((r) => r.isBest).map((r) => r.type),
        };
      }
    }
  }
  // Fallback
  const sample = [0, 1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 27, 27, 30];
  return {
    hand: sample.map((type, idx) => ({ id: idx, type })),
    evalResult: evaluateDiscards(sample, [], tilesToCounts(sample)),
    bestTypes: [30],
  };
}

// Rich hand analysis for the expandable "More hand details" drawer in Hand Status
export function summarizeHandDetails({
  concealedTiles,
  openMelds = [],
  bonusTiles = [],
  seatWind = 0,
  roundWind = 0,
  variant = 'singapore',
  shantenInfo,
  handGroups,
  visibleCounts = null,
  discardEval = null,
}) {
  const unit = variant === 'singapore' ? 'Tai' : 'Fan';
  const concealedTypes = concealedTiles.map((x) => (typeof x === 'number' ? x : x.type));
  const openTiles = openMelds.flatMap((m) =>
    (m.tiles || []).map((x) => (typeof x === 'number' ? x : x.type))
  );
  const allTiles = [...concealedTypes, ...openTiles];
  const counts = tilesToCounts(concealedTypes);
  const vis = visibleCounts ? visibleCounts.slice() : tilesToCounts(allTiles);

  // 1. Structure counts & plain-English progress summary
  const openMeldsCount = openMelds.length;
  const completeMeldsCount = openMeldsCount + (handGroups?.completeMelds?.length || 0);
  const pairsCount = handGroups?.pairs?.length || 0;
  const protoCount = handGroups?.protoMelds?.length || 0;
  const isolatedCount = handGroups?.isolated?.length || 0;
  const shanten = shantenInfo ? shantenInfo.shanten : 0;

  let progressSummary = '';
  if (shanten <= -1) {
    progressSummary = 'Complete winning shape (4 melds + 1 pair)! Check your Tai/win button above your tiles.';
  } else if (shanten === 0) {
    progressSummary = `${completeMeldsCount} of 4 melds ready, ${pairsCount} pair${pairsCount === 1 ? '' : 's'}. You are 1 tile away from winning!`;
  } else {
    progressSummary = `${completeMeldsCount} of 4 melds done, ${pairsCount} pair${pairsCount === 1 ? '' : 's'}, ${protoCount} almost-meld${protoCount === 1 ? '' : 's'}, and ${isolatedCount} loose single${isolatedCount === 1 ? '' : 's'}. Need ${shanten} helpful draw${shanten === 1 ? '' : 's'} or claim${shanten === 1 ? '' : 's'} to reach Ready.`;
  }

  // 2. Suit mix breakdown
  const suitCounts = { dots: 0, bamboo: 0, chars: 0, honors: 0, total: allTiles.length };
  for (const t of allTiles) {
    if (isHonorTile(t)) suitCounts.honors++;
    else {
      const s = tileSuitIndex(t);
      if (s === 0) suitCounts.dots++;
      else if (s === 1) suitCounts.bamboo++;
      else suitCounts.chars++;
    }
  }

  // 3. Reachable scoring paths & current bonuses
  const patterns = [];
  const isFullyConcealed = openMelds.every((m) => Boolean(m.concealed));
  const hasOpenChow = openMelds.some((m) => m.type === 'chow');
  const hasOpenPongOrKong = openMelds.some((m) => m.type === 'pong' || m.type === 'kong');
  const concealedTriplets = handGroups?.completeMelds?.filter((m) => m.kind === 'pong').length || 0;
  const seatWindType = 27 + seatWind;
  const roundWindType = 27 + roundWind;
  const windNames = ['East', 'South', 'West', 'North'];
  const flowerFree = !bonusTiles || bonusTiles.length === 0;

  if (variant === 'singapore' && flowerFree) {
    patterns.push({
      name: 'Flower-Free (Wu Hua)',
      reward: '+1 Tai',
      status: 'locked',
      detail: 'Zero Flowers/Animals so far — stays +1 Tai if you draw none (or 4 Tai with Pure Ping Hu).',
    });
  }

  if (isFullyConcealed) {
    patterns.push({
      name: variant === 'singapore' ? 'Closed Hand (Men Qing)' : 'Concealed Hand',
      reward: variant === 'singapore' ? '+1 Tai (Zimo)' : '+1 Fan',
      status: 'possible',
      detail: variant === 'singapore'
        ? 'No open claims yet. Win by self-draw to collect +1 Tai.'
        : 'No open claims yet — adds +1 Fan if you keep your hand closed.',
    });
  }

  // Value honor pairs / triplets (Dragons + Seat Wind + Round Wind)
  const valueTypes = new Set([31, 32, 33, seatWindType, roundWindType]);
  const openPongTypes = new Set(
    openMelds
      .filter((m) => m.type === 'pong' || m.type === 'kong')
      .map((m) => (typeof m.tiles[0] === 'number' ? m.tiles[0] : m.tiles[0].type))
  );
  for (const t of valueTypes) {
    const label =
      t >= 31
        ? formatTileName(t)
        : t === seatWindType && t === roundWindType
          ? `${windNames[seatWind]} (Seat & Round Wind)`
          : t === seatWindType
            ? `Seat Wind (${windNames[seatWind]})`
            : `Round Wind (${windNames[roundWind]})`;
    const rewardTai = t === seatWindType && t === roundWindType ? 2 : 1;
    if (openPongTypes.has(t) || counts[t] >= 3) {
      patterns.push({
        name: `${label} Pong`,
        reward: `+${rewardTai} ${unit}`,
        status: 'locked',
        detail: `Triplet secured — guaranteed +${rewardTai} ${unit}!`,
      });
    } else if (counts[t] === 2) {
      patterns.push({
        name: `${label} Pair`,
        reward: `+${rewardTai} ${unit}`,
        status: 'close',
        detail: `Hold this pair! 1 more ${formatShortName(t)} (or Pong claim) locks +${rewardTai} ${unit}.`,
      });
    }
  }

  // Ping Hu / All Sequences path
  if (!hasOpenPongOrKong && concealedTriplets === 0) {
    const seqCount =
      openMelds.filter((m) => m.type === 'chow').length +
      (handGroups?.completeMelds?.filter((m) => m.kind === 'chow').length || 0);
    if (variant === 'singapore') {
      patterns.push({
        name: flowerFree ? 'Pure Ping Hu' : 'Flower Ping Hu',
        reward: flowerFree ? '4 Tai' : '1 Tai',
        status: seqCount >= 2 ? 'close' : 'possible',
        detail: `Need 4 Chows + non-value pair (${seqCount}/4 Chows so far).`,
      });
    } else {
      patterns.push({
        name: 'All Sequences (Pinfu)',
        reward: '+2 Fan',
        status: seqCount >= 2 ? 'close' : 'possible',
        detail: `Build 4 Chows with a simple pair (${seqCount}/4 Chows so far).`,
      });
    }
  }

  // All Pongs path
  if (!hasOpenChow) {
    const pongUnits =
      openMelds.filter((m) => m.type === 'pong' || m.type === 'kong').length +
      concealedTriplets +
      pairsCount;
    if (pongUnits >= 3) {
      patterns.push({
        name: variant === 'singapore' ? 'All Pongs (Peng Peng Hu)' : 'All Pongs (Toitoi)',
        reward: variant === 'singapore' ? '+2 Tai' : '+3 Fan',
        status: pongUnits >= 4 ? 'close' : 'possible',
        detail: `${pongUnits} pair/triplet groups already — Pong pairs to finish fast!`,
      });
    }
  }

  // Half / Full Flush path
  const suitList = [
    { key: 'dots', label: 'Dots', count: suitCounts.dots },
    { key: 'bamboo', label: 'Bamboo', count: suitCounts.bamboo },
    { key: 'chars', label: 'Characters', count: suitCounts.chars },
  ].sort((a, b) => b.count - a.count);
  const topSuit = suitList[0];
  const halfFlushFit = topSuit.count + suitCounts.honors;
  if (topSuit.count >= 8) {
    patterns.push({
      name: variant === 'singapore' ? `Full Flush (${topSuit.label})` : `Full Flush (${topSuit.label})`,
      reward: variant === 'singapore' ? '4 Tai' : '+6 Fan',
      status: topSuit.count >= 11 ? 'close' : 'possible',
      detail: `${topSuit.count}/${suitCounts.total} tiles are already ${topSuit.label}.`,
    });
  } else if (halfFlushFit >= 9 && suitCounts.honors >= 2) {
    patterns.push({
      name: variant === 'singapore' ? `Half Flush (${topSuit.label})` : `Half Flush (${topSuit.label})`,
      reward: variant === 'singapore' ? '+2 Tai' : '+3 Fan',
      status: halfFlushFit >= 11 ? 'close' : 'possible',
      detail: `${halfFlushFit}/${suitCounts.total} tiles fit ${topSuit.label} + Winds/Dragons.`,
    });
  }

  const order = { locked: 0, close: 1, possible: 2 };
  patterns.sort((a, b) => order[a.status] - order[b.status]);

  // 4. Helpful tiles to watch for
  let helpfulTiles = [];
  let helpfulLabel = 'Helpful tiles to watch for';
  const expectedWaitingLen = (4 - openMeldsCount) * 3 + 1;
  if (discardEval && discardEval.bestOption) {
    helpfulTiles = discardEval.bestOption.improvingTiles
      .slice()
      .sort((a, b) => b.remaining - a.remaining)
      .slice(0, 8);
    helpfulLabel =
      discardEval.bestOption.shanten === 0
        ? `Winning waits after discarding ${discardEval.bestOption.shortName}`
        : `Best next draws after discarding ${discardEval.bestOption.shortName}`;
  } else if (concealedTypes.length === expectedWaitingLen && shanten >= 0) {
    const shantenOpts = { allowSevenPairs: variant !== 'singapore' };
    for (let t = 0; t < 34; t++) {
      if (counts[t] >= 4) continue;
      counts[t]++;
      const next = calculateShanten(counts, openMeldsCount, shantenOpts).shanten;
      counts[t]--;
      if (next < shanten) {
        helpfulTiles.push({ type: t, remaining: Math.max(0, 4 - vis[t]) });
      }
    }
    helpfulTiles.sort((a, b) => b.remaining - a.remaining);
    helpfulTiles = helpfulTiles.slice(0, 8);
    helpfulLabel = shanten === 0 ? 'Winning tiles you are waiting on' : 'Draws that move you closer to Ready';
  }

  return {
    progressSummary,
    counts: {
      completeMelds: completeMeldsCount,
      openMelds: openMeldsCount,
      pairs: pairsCount,
      protoMelds: protoCount,
      isolated: isolatedCount,
    },
    suitCounts,
    patterns: patterns.slice(0, 6),
    helpfulTiles,
    helpfulLabel,
  };
}

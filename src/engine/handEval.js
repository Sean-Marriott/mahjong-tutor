import {
  isHonorTile,
  isSimpleTile,
  isSuitTile,
  tileSuitIndex,
  tilesToCounts,
  cloneCounts,
  TILE_TYPES,
  DRAGON_TYPES,
  WIND_NAMES,
} from './tiles.js';

// Prune a set of (melds, proto) pairs to its Pareto frontier
function addPairToFrontier(map, melds, proto) {
  const prev = map.get(melds);
  if (prev === undefined || proto > prev) {
    map.set(melds, proto);
  }
}

// Memoized exact Pareto frontier for a single 9-tile suit slice
const suitFrontierCache = new Map();

function getSuitFrontier(suitCounts) {
  // Encode 9 counts (0..4) as base-5 integer for fast caching
  let key = 0;
  for (let i = 0; i < 9; i++) {
    key = key * 5 + suitCounts[i];
  }
  const cached = suitFrontierCache.get(key);
  if (cached) return cached;

  const best = new Map(); // melds -> max proto

  function dfs(pos, melds, proto) {
    while (pos < 9 && suitCounts[pos] === 0) pos++;
    if (pos >= 9) {
      addPairToFrontier(best, melds, proto);
      return;
    }

    const c = suitCounts[pos];

    // 1. Triplet
    if (c >= 3) {
      suitCounts[pos] -= 3;
      dfs(pos, melds + 1, proto);
      suitCounts[pos] += 3;
    }

    // 2. Sequence (pos, pos+1, pos+2)
    if (pos <= 6 && suitCounts[pos + 1] >= 1 && suitCounts[pos + 2] >= 1) {
      suitCounts[pos] -= 1;
      suitCounts[pos + 1] -= 1;
      suitCounts[pos + 2] -= 1;
      dfs(pos, melds + 1, proto);
      suitCounts[pos] += 1;
      suitCounts[pos + 1] += 1;
      suitCounts[pos + 2] += 1;
    }

    // 3. Pair as proto-meld (only if we still need melds; capped later)
    if (c >= 2) {
      suitCounts[pos] -= 2;
      dfs(pos, melds, proto + 1);
      suitCounts[pos] += 2;
    }

    // 4. Adjacent proto-meld (pos, pos+1)
    if (pos <= 7 && suitCounts[pos + 1] >= 1) {
      suitCounts[pos] -= 1;
      suitCounts[pos + 1] -= 1;
      dfs(pos, melds, proto + 1);
      suitCounts[pos] += 1;
      suitCounts[pos + 1] += 1;
    }

    // 5. Gap proto-meld (pos, pos+2)
    if (pos <= 6 && suitCounts[pos + 2] >= 1) {
      suitCounts[pos] -= 1;
      suitCounts[pos + 2] -= 1;
      dfs(pos, melds, proto + 1);
      suitCounts[pos] += 1;
      suitCounts[pos + 2] += 1;
    }

    // 6. Leave one tile isolated
    suitCounts[pos] -= 1;
    dfs(pos, melds, proto);
    suitCounts[pos] += 1;
  }

  dfs(0, 0, 0);

  // Convert to compact array of [melds, proto] sorted by melds desc, keeping Pareto-optimal points
  const entries = [...best.entries()].sort((a, b) => b[0] - a[0]);
  const frontier = [];
  let maxProtoSeen = -1;
  for (const [m, p] of entries) {
    if (p > maxProtoSeen) {
      frontier.push([m, p]);
      maxProtoSeen = p;
    }
  }
  if (suitFrontierCache.size < 60000) {
    suitFrontierCache.set(key, frontier);
  }
  return frontier;
}

function combineFrontiers(f1, f2) {
  const map = new Map();
  for (let i = 0; i < f1.length; i++) {
    const [m1, p1] = f1[i];
    for (let j = 0; j < f2.length; j++) {
      const [m2, p2] = f2[j];
      addPairToFrontier(map, m1 + m2, p1 + p2);
    }
  }
  const entries = [...map.entries()].sort((a, b) => b[0] - a[0]);
  const out = [];
  let maxProto = -1;
  for (const [m, p] of entries) {
    if (p > maxProto) {
      out.push([m, p]);
      maxProto = p;
    }
  }
  return out;
}

function evaluateWithoutPair(counts, neededMelds, hasPair) {
  const fDots = getSuitFrontier(counts.slice(0, 9));
  const fBamboo = getSuitFrontier(counts.slice(9, 18));
  const fChars = getSuitFrontier(counts.slice(18, 27));

  let honorMelds = 0;
  let honorProto = 0;
  for (let t = 27; t < 34; t++) {
    const c = counts[t];
    if (c >= 3) {
      honorMelds += Math.floor(c / 3);
    }
    const rem = c % 3;
    if (rem === 2) {
      honorProto += 1;
    }
  }

  let combined = combineFrontiers(fDots, fBamboo);
  combined = combineFrontiers(combined, fChars);

  let minShanten = Infinity;
  for (let i = 0; i < combined.length; i++) {
    const totalMelds = combined[i][0] + honorMelds;
    const totalProto = combined[i][1] + honorProto;
    const cappedMelds = Math.min(totalMelds, neededMelds);
    const effectiveProto = Math.min(totalProto, neededMelds - cappedMelds);
    const shanten = 2 * neededMelds - 2 * cappedMelds - effectiveProto - (hasPair ? 1 : 0);
    if (shanten < minShanten) minShanten = shanten;
  }
  return minShanten;
}

export function calculateStandardShanten(counts, openMeldsCount = 0) {
  const neededMelds = Math.max(0, 4 - openMeldsCount);
  let best = evaluateWithoutPair(counts, neededMelds, false);
  if (best === -1) return -1;

  for (let t = 0; t < 34; t++) {
    if (counts[t] >= 2) {
      counts[t] -= 2;
      const s = evaluateWithoutPair(counts, neededMelds, true);
      counts[t] += 2;
      if (s < best) best = s;
      if (best === -1) return -1;
    }
  }
  return best;
}

export function calculateSevenPairsShanten(counts, openMeldsCount = 0) {
  if (openMeldsCount > 0) return Infinity;
  let pairs = 0;
  let kinds = 0;
  for (let t = 0; t < 34; t++) {
    if (counts[t] >= 1) kinds++;
    if (counts[t] >= 2) pairs++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

export function calculateShanten(countsInput, openMeldsCount = 0, { allowSevenPairs = true } = {}) {
  const counts = Array.isArray(countsInput) && countsInput.length === 34
    ? cloneCounts(countsInput)
    : tilesToCounts(countsInput);

  const standardShanten = calculateStandardShanten(counts, openMeldsCount);
  const sevenPairsShanten = allowSevenPairs ? calculateSevenPairsShanten(counts, openMeldsCount) : Infinity;

  if (sevenPairsShanten < standardShanten) {
    return {
      shanten: sevenPairsShanten,
      standardShanten,
      sevenPairsShanten,
      mode: 'seven_pairs',
    };
  }
  return {
    shanten: standardShanten,
    standardShanten,
    sevenPairsShanten,
    mode: 'standard',
  };
}

export function isWinningHand(concealedTiles, openMelds = [], options = {}) {
  const expected = (4 - openMelds.length) * 3 + 2;
  if (concealedTiles.length !== expected) return false;
  const counts = tilesToCounts(concealedTiles);
  return calculateShanten(counts, openMelds.length, options).shanten === -1;
}

export function getTenpaiWaits(concealedTiles, openMelds = [], options = {}) {
  const expected = (4 - openMelds.length) * 3 + 1;
  if (concealedTiles.length !== expected) return [];
  const counts = tilesToCounts(concealedTiles);
  const waits = [];
  for (let t = 0; t < 34; t++) {
    if (counts[t] >= 4) continue; // Cannot hold a 5th copy
    counts[t]++;
    const { shanten } = calculateShanten(counts, openMelds.length, options);
    counts[t]--;
    if (shanten === -1) waits.push(t);
  }
  return waits;
}

// Extract exact standard melds from a counts array containing 3 * neededMelds tiles
function extractMelds(counts, neededMelds) {
  if (neededMelds === 0) return [];
  let pos = -1;
  for (let i = 0; i < 34; i++) {
    if (counts[i] > 0) {
      pos = i;
      break;
    }
  }
  if (pos === -1) return null;

  // Try triplet
  if (counts[pos] >= 3) {
    counts[pos] -= 3;
    const rest = extractMelds(counts, neededMelds - 1);
    counts[pos] += 3;
    if (rest !== null) {
      return [{ type: 'pong', tiles: [pos, pos, pos], concealed: true }, ...rest];
    }
  }

  // Try sequence (only for suited tiles, within same suit)
  if (isSuitTile(pos) && pos % 9 <= 6 && counts[pos + 1] >= 1 && counts[pos + 2] >= 1) {
    counts[pos] -= 1;
    counts[pos + 1] -= 1;
    counts[pos + 2] -= 1;
    const rest = extractMelds(counts, neededMelds - 1);
    counts[pos] += 1;
    counts[pos + 1] += 1;
    counts[pos + 2] += 1;
    if (rest !== null) {
      return [{ type: 'chow', tiles: [pos, pos + 1, pos + 2], concealed: true }, ...rest];
    }
  }

  return null;
}

export function decomposeWinningHand(concealedTiles, openMelds = []) {
  const counts = tilesToCounts(concealedTiles);
  const neededMelds = 4 - openMelds.length;

  // Check standard decompositions
  let bestDecomp = null;
  for (let p = 0; p < 34; p++) {
    if (counts[p] >= 2) {
      counts[p] -= 2;
      const melds = extractMelds(counts, neededMelds);
      counts[p] += 2;
      if (melds !== null) {
        bestDecomp = {
          type: 'standard',
          melds,
          openMelds,
          pair: [p, p],
        };
        break;
      }
    }
  }

  if (bestDecomp) return bestDecomp;

  // Check Seven Pairs
  if (openMelds.length === 0) {
    const pairs = [];
    for (let t = 0; t < 34; t++) {
      if (counts[t] === 2) {
        pairs.push([t, t]);
      } else if (counts[t] !== 0) {
        return null;
      }
    }
    if (pairs.length === 7) {
      return {
        type: 'seven_pairs',
        pairs,
        melds: [],
        openMelds: [],
        pair: null,
      };
    }
  }

  return null;
}

// Visual partition of a hand for the Tutor's "Read Your Hand" panel
export function analyzeHandGroups(concealedTiles, openMelds = []) {
  const counts = tilesToCounts(concealedTiles);
  const completeMelds = [];
  const pairs = [];
  const protoMelds = [];
  const isolated = [];

  // Greedy extraction that prioritizes preserving complete melds, then pairs, then two-sided/gap shapes
  const work = cloneCounts(counts);

  // First pass: extract honor triplets & pairs
  for (let t = 27; t < 34; t++) {
    while (work[t] >= 3) {
      completeMelds.push({ kind: 'pong', tiles: [t, t, t], label: 'Triplet' });
      work[t] -= 3;
    }
  }

  // Extract best suited decomposition recursively (small hand, fast)
  let bestSuitScore = -1;
  let bestSuitResult = null;

  function searchSuit(offset, arr, pos, melds, prs, protos, iso) {
    while (pos < 9 && arr[pos] === 0) pos++;
    if (pos >= 9) {
      const score = melds.length * 100 + prs.length * 26 + protos.reduce((acc, p) => acc + (p.kind === 'ryanmen' ? 22 : 16), 0);
      if (score > bestSuitScore) {
        bestSuitScore = score;
        bestSuitResult = {
          melds: melds.slice(),
          prs: prs.slice(),
          protos: protos.slice(),
          iso: iso.slice(),
        };
      }
      return;
    }
    const c = arr[pos];
    const abs = offset + pos;

    if (c >= 3) {
      arr[pos] -= 3;
      melds.push({ kind: 'pong', tiles: [abs, abs, abs], label: 'Triplet' });
      searchSuit(offset, arr, pos, melds, prs, protos, iso);
      melds.pop();
      arr[pos] += 3;
    }
    if (pos <= 6 && arr[pos + 1] >= 1 && arr[pos + 2] >= 1) {
      arr[pos] -= 1;
      arr[pos + 1] -= 1;
      arr[pos + 2] -= 1;
      melds.push({ kind: 'chow', tiles: [abs, abs + 1, abs + 2], label: 'Sequence' });
      searchSuit(offset, arr, pos, melds, prs, protos, iso);
      melds.pop();
      arr[pos] += 1;
      arr[pos + 1] += 1;
      arr[pos + 2] += 1;
    }
    if (c >= 2) {
      arr[pos] -= 2;
      prs.push({ kind: 'pair', tiles: [abs, abs], label: 'Pair' });
      searchSuit(offset, arr, pos, melds, prs, protos, iso);
      prs.pop();
      arr[pos] += 2;
    }
    if (pos <= 7 && arr[pos + 1] >= 1) {
      arr[pos] -= 1;
      arr[pos + 1] -= 1;
      const isEdge = pos === 0 || pos === 7;
      protos.push({
        kind: isEdge ? 'penchan' : 'ryanmen',
        tiles: [abs, abs + 1],
        label: isEdge ? 'Edge wait' : 'Open wait',
      });
      searchSuit(offset, arr, pos, melds, prs, protos, iso);
      protos.pop();
      arr[pos] += 1;
      arr[pos + 1] += 1;
    }
    if (pos <= 6 && arr[pos + 2] >= 1) {
      arr[pos] -= 1;
      arr[pos + 2] -= 1;
      protos.push({
        kind: 'kanchan',
        tiles: [abs, abs + 2],
        label: 'Middle wait',
      });
      searchSuit(offset, arr, pos, melds, prs, protos, iso);
      protos.pop();
      arr[pos] += 1;
      arr[pos + 2] += 1;
    }
    arr[pos] -= 1;
    iso.push(abs);
    searchSuit(offset, arr, pos, melds, prs, protos, iso);
    iso.pop();
    arr[pos] += 1;
  }

  for (const offset of [0, 9, 18]) {
    bestSuitScore = -1;
    bestSuitResult = null;
    searchSuit(offset, work.slice(offset, offset + 9), 0, [], [], [], []);
    if (bestSuitResult) {
      completeMelds.push(...bestSuitResult.melds);
      pairs.push(...bestSuitResult.prs);
      protoMelds.push(...bestSuitResult.protos);
      isolated.push(...bestSuitResult.iso);
    }
  }

  for (let t = 27; t < 34; t++) {
    if (work[t] === 2) {
      pairs.push({ kind: 'pair', tiles: [t, t], label: 'Honor pair' });
    } else if (work[t] === 1) {
      isolated.push(t);
    }
  }

  // Add open melds into complete display info
  const openGroups = openMelds.map((m) => ({
    kind: m.type,
    tiles: m.tiles.map((x) => (typeof x === 'number' ? x : x.type)),
    label: m.type === 'kong' ? 'Open Kong' : m.type === 'pong' ? 'Open Pong' : 'Open Chow',
    open: true,
  }));

  return {
    openMelds: openGroups,
    completeMelds,
    pairs,
    protoMelds,
    isolated,
  };
}

function getAllStandardDecompositions(concealedTiles, openMelds = []) {
  const counts = tilesToCounts(concealedTiles);
  const neededMelds = 4 - openMelds.length;
  const results = [];
  for (let p = 0; p < 34; p++) {
    if (counts[p] >= 2) {
      counts[p] -= 2;
      const melds = extractMelds(counts, neededMelds);
      counts[p] += 2;
      if (melds !== null) {
        results.push({ type: 'standard', melds, pair: [p, p] });
      }
    }
  }
  return results;
}

export function scoreWinningHand({
  concealedTiles,
  openMelds = [],
  winTile = null,
  isSelfDraw = false,
  seatWind = 0, // 0=East,1=South,2=West,3=North
  roundWind = 0,
}) {
  const concealedTypes = concealedTiles.map((x) => (typeof x === 'number' ? x : x.type));
  const openMeldTypes = openMelds.map((m) => ({
    type: m.type,
    tiles: m.tiles.map((x) => (typeof x === 'number' ? x : x.type)),
    concealed: Boolean(m.concealed),
  }));
  const allTiles = [
    ...concealedTypes,
    ...openMeldTypes.flatMap((m) => m.tiles),
  ];

  const isFullyConcealed = openMeldTypes.every((m) => m.concealed);
  const seatWindType = 27 + seatWind;
  const roundWindType = 27 + roundWind;

  const decomps = getAllStandardDecompositions(concealedTypes, openMeldTypes);
  const counts = tilesToCounts(concealedTypes);
  const isSevenPairs =
    openMeldTypes.length === 0 &&
    counts.every((c) => c === 0 || c === 2) &&
    counts.filter((c) => c === 2).length === 7;

  function scorePatternsForDecomp(decomp) {
    const patterns = [];

    if (isSelfDraw) {
      patterns.push({
        name: 'Self-Draw (Tsumo)',
        fan: 1,
        description: 'Won by drawing your own winning tile from the wall.',
      });
    }
    if (isFullyConcealed) {
      patterns.push({
        name: 'Concealed Hand',
        fan: 1,
        description: 'Never claimed a discard for an open Pong, Chow, or Kong.',
      });
    }

    // Suit/terminal properties (apply to all tiles in hand)
    const suitSet = new Set();
    let hasHonors = false;
    let allSimples = true;
    for (const t of allTiles) {
      if (isHonorTile(t)) {
        hasHonors = true;
        allSimples = false;
      } else {
        suitSet.add(tileSuitIndex(t));
        if (!isSimpleTile(t)) allSimples = false;
      }
    }

    if (allSimples) {
      patterns.push({
        name: 'All Simples (Tanyao)',
        fan: 1,
        description: 'Only numbered tiles 2–8 — no 1s, 9s, Winds, or Dragons.',
      });
    }

    if (suitSet.size === 1 && !hasHonors) {
      patterns.push({
        name: 'Full Flush (Chinitsu)',
        fan: 6,
        description: 'Every single tile belongs to one suit with zero honors!',
      });
    } else if (suitSet.size === 1 && hasHonors) {
      patterns.push({
        name: 'Half Flush (Honitsu)',
        fan: 3,
        description: 'Only one numbered suit plus Winds and/or Dragons.',
      });
    }

    if (decomp.type === 'seven_pairs') {
      patterns.push({
        name: 'Seven Pairs',
        fan: 4,
        description: 'Special winning hand made of 7 distinct pairs.',
      });
    } else {
      const allMelds = [
        ...decomp.melds,
        ...openMeldTypes.map((m) => ({
          type: m.type === 'kong' ? 'pong' : m.type,
          tiles: m.tiles,
        })),
      ];

      let chowCount = 0;
      let pongCount = 0;
      for (const m of allMelds) {
        if (m.type === 'chow') chowCount++;
        if (m.type === 'pong' || m.type === 'kong') pongCount++;
      }

      if (pongCount === 4) {
        patterns.push({
          name: 'All Pongs (Toitoi)',
          fan: 3,
          description: 'All 4 melds are triplets or quads — no sequences.',
        });
      }

      const pairTile = decomp.pair[0];
      const pairIsValueHonor =
        DRAGON_TYPES.includes(pairTile) ||
        pairTile === seatWindType ||
        pairTile === roundWindType;
      if (chowCount === 4 && !pairIsValueHonor) {
        patterns.push({
          name: 'All Sequences (Pinfu)',
          fan: 2,
          description: 'All 4 melds are Chows (runs) with a non-value pair.',
        });
      }

      for (const m of allMelds) {
        if (m.type === 'pong' || m.type === 'kong') {
          const t = m.tiles[0];
          if (DRAGON_TYPES.includes(t)) {
            patterns.push({
              name: `${TILE_TYPES[t].name} Pong`,
              fan: 1,
              description: `Triplet or quad of ${TILE_TYPES[t].name}s.`,
            });
          }
          if (t === seatWindType) {
            patterns.push({
              name: `Seat Wind (${WIND_NAMES[seatWind]})`,
              fan: 1,
              description: `Triplet of your own seat wind (${WIND_NAMES[seatWind]}).`,
            });
          }
          if (t === roundWindType) {
            patterns.push({
              name: `Round Wind (${WIND_NAMES[roundWind]})`,
              fan: 1,
              description: `Triplet of the prevailing round wind (${WIND_NAMES[roundWind]}).`,
            });
          }
        }
      }
    }

    if (patterns.length === 0) {
      patterns.push({
        name: 'Chicken Hand (Basic Win)',
        fan: 1,
        description: 'A clean 4 melds + 1 pair winning hand! (1 base fan for beginners.)',
      });
    }

    const totalFan = patterns.reduce((sum, p) => sum + p.fan, 0);
    // Friendly exponential-capped point table: 1->100, 2->200, 3->400, 4->800, 5->1200, 6+->1600+
    const pointsTable = [0, 100, 200, 400, 800, 1200, 1600, 2400, 3200];
    const points = totalFan < pointsTable.length ? pointsTable[totalFan] : 3200 + (totalFan - 8) * 800;

    return { totalFan, points, patterns, decomposition: decomp };
  }

  const candidates = [];
  for (const d of decomps) {
    candidates.push(scorePatternsForDecomp(d));
  }
  if (isSevenPairs) {
    const pairs = [];
    for (let t = 0; t < 34; t++) {
      if (counts[t] === 2) pairs.push([t, t]);
    }
    candidates.push(scorePatternsForDecomp({ type: 'seven_pairs', pairs, melds: [], pair: null }));
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => b.totalFan - a.totalFan);
  return candidates[0];
}

// ---------- Singapore Mahjong (148 Tiles, 1–5 Tai) ----------

export function evaluateSingaporeBonusTai(bonusTiles = [], seatWind = 0) {
  const types = new Set(bonusTiles.map((b) => (typeof b === 'number' ? b : b.type)));
  const patterns = [];
  const instantBites = [];

  const seasons = [34, 35, 36, 37].filter((t) => types.has(t));
  const flowers = [38, 39, 40, 41].filter((t) => types.has(t));
  const animals = [42, 43, 44, 45].filter((t) => types.has(t));

  // Instant Bite checks (paid immediately during play when formed)
  if (types.has(42) && types.has(43)) {
    instantBites.push({ id: 'bite_cat_mouse', label: 'Cat bites Mouse', amountPerOpponent: 20 });
  }
  if (types.has(44) && types.has(45)) {
    instantBites.push({ id: 'bite_rooster_centipede', label: 'Rooster eats Centipede', amountPerOpponent: 20 });
  }
  if (animals.length === 4) {
    instantBites.push({ id: 'bite_four_animals', label: 'All 4 Animals', amountPerOpponent: 40 });
  }
  const seatSeason = 34 + seatWind;
  const seatFlower = 38 + seatWind;
  if (types.has(seatSeason) && types.has(seatFlower)) {
    instantBites.push({
      id: `bite_seat_pair_${seatWind}`,
      label: `Matching ${WIND_NAMES[seatWind]} Flower & Season (#${seatWind + 1})`,
      amountPerOpponent: 20,
    });
  }

  // All 8 Seasons + Flowers = Instant 5-Tai Limit ("Eight Immortals")
  if (seasons.length === 4 && flowers.length === 4) {
    patterns.push({
      name: 'All 8 Flowers & Seasons (Eight Immortals)',
      tai: 5,
      fan: 5,
      description: 'Holding all 4 Seasons and all 4 Flowers grants the full 5-Tai limit!',
    });
    return { tai: 5, patterns, instantBites, hasAnyBonus: types.size > 0 };
  }

  // Animals: +1 Tai each for ANY seat
  for (const a of animals) {
    patterns.push({
      name: `Animal: ${TILE_TYPES[a] ? TILE_TYPES[a].name : (a === 42 ? 'Cat' : a === 43 ? 'Mouse' : a === 44 ? 'Rooster' : 'Centipede')}`,
      tai: 1,
      fan: 1,
      description: 'Every Animal tile gives +1 Tai regardless of your seat wind.',
    });
  }

  // Seasons: complete set (+2 Tai) OR matching seat season (+1 Tai)
  if (seasons.length === 4) {
    patterns.push({
      name: 'Complete Season Set (1–4)',
      tai: 2,
      fan: 2,
      description: 'All 4 Seasons (Spring, Summer, Autumn, Winter) together.',
    });
  } else if (types.has(seatSeason)) {
    patterns.push({
      name: `Seat Season #${seatWind + 1} (${WIND_NAMES[seatWind]})`,
      tai: 1,
      fan: 1,
      description: `Matches your seat number (#${seatWind + 1} = ${WIND_NAMES[seatWind]}).`,
    });
  }

  // Flowers: complete set (+2 Tai) OR matching seat flower (+1 Tai)
  if (flowers.length === 4) {
    patterns.push({
      name: 'Complete Flower Set (1–4)',
      tai: 2,
      fan: 2,
      description: 'All 4 Flowers (Plum, Orchid, Chrysanthemum, Bamboo) together.',
    });
  } else if (types.has(seatFlower)) {
    patterns.push({
      name: `Seat Flower #${seatWind + 1} (${WIND_NAMES[seatWind]})`,
      tai: 1,
      fan: 1,
      description: `Matches your seat number (#${seatWind + 1} = ${WIND_NAMES[seatWind]}).`,
    });
  }

  const tai = patterns.reduce((sum, p) => sum + p.tai, 0);
  return { tai, patterns, instantBites, hasAnyBonus: types.size > 0 };
}

// Shooter-pay total points table (baseUnit = 10 chips, doubling each Tai up to 5-Tai limit)
// On Discard: Shooter pays full amount. On Self-Draw (Zimo): each of 3 opponents pays half.
const SG_SHOOTER_PAY = [0, 40, 80, 160, 320, 640];

export function scoreSingaporeHand({
  concealedTiles,
  openMelds = [],
  bonusTiles = [],
  winTile = null,
  isSelfDraw = false,
  isReplacementWin = false,
  seatWind = 0,
  roundWind = 0,
  maxTai = 5,
}) {
  const concealedTypes = concealedTiles.map((x) => (typeof x === 'number' ? x : x.type));
  const openMeldTypes = openMelds.map((m) => ({
    type: m.type,
    tiles: m.tiles.map((x) => (typeof x === 'number' ? x : x.type)),
    concealed: Boolean(m.concealed),
  }));
  const allTiles = [...concealedTypes, ...openMeldTypes.flatMap((m) => m.tiles)];

  const decomps = getAllStandardDecompositions(concealedTypes, openMeldTypes);
  if (decomps.length === 0) return null;

  const isFullyConcealed = openMeldTypes.every((m) => m.concealed);
  const seatWindType = 27 + seatWind;
  const roundWindType = 27 + roundWind;
  const bonusEval = evaluateSingaporeBonusTai(bonusTiles, seatWind);
  const flowerFree = !bonusEval.hasAnyBonus;

  const suitSet = new Set();
  let hasHonors = false;
  for (const t of allTiles) {
    if (isHonorTile(t)) hasHonors = true;
    else suitSet.add(tileSuitIndex(t));
  }

  function scoreDecomp(decomp) {
    const patterns = bonusEval.patterns.map((p) => ({ ...p }));
    const allMelds = [
      ...decomp.melds,
      ...openMeldTypes.map((m) => ({
        type: m.type === 'kong' ? 'pong' : m.type,
        tiles: m.tiles,
      })),
    ];

    let chowCount = 0;
    let pongCount = 0;
    for (const m of allMelds) {
      if (m.type === 'chow') chowCount++;
      if (m.type === 'pong' || m.type === 'kong') pongCount++;
    }

    const pairTile = decomp.pair[0];
    const pairIsValueHonor =
      DRAGON_TYPES.includes(pairTile) ||
      pairTile === seatWindType ||
      pairTile === roundWindType;

    const isPingHu = chowCount === 4 && !pairIsValueHonor;

    if (isPingHu && flowerFree) {
      patterns.push({
        name: 'Pure Ping Hu (No Flowers)',
        tai: 4,
        fan: 4,
        description: '4 Chows + non-value pair with ZERO Flowers/Seasons/Animals (4 Tai!).',
      });
    } else if (isPingHu) {
      patterns.push({
        name: 'Flower Ping Hu (Chou Ping Hu)',
        tai: 1,
        fan: 1,
        description: '4 Chows + non-value pair while holding Flowers/Animals (+1 Tai).',
      });
    } else if (flowerFree) {
      patterns.push({
        name: 'No Flowers / Animals (Wu Hua)',
        tai: 1,
        fan: 1,
        description: 'You collected zero Flowers, Seasons, or Animals all hand (+1 Tai).',
      });
    }

    if (pongCount === 4) {
      patterns.push({
        name: 'All Pongs (Peng Peng Hu)',
        tai: 2,
        fan: 2,
        description: 'All 4 melds are triplets or quads (+2 Tai).',
      });
    }

    if (suitSet.size === 1 && !hasHonors) {
      patterns.push({
        name: 'Full Flush (Qing Yi Se)',
        tai: 4,
        fan: 4,
        description: 'Every single tile belongs to one numbered suit with zero honors (+4 Tai).',
      });
    } else if (suitSet.size === 1 && hasHonors) {
      patterns.push({
        name: 'Half Flush (Ban Se)',
        tai: 2,
        fan: 2,
        description: 'One numbered suit plus Winds and/or Dragons (+2 Tai).',
      });
    }

    for (const m of allMelds) {
      if (m.type === 'pong' || m.type === 'kong') {
        const t = m.tiles[0];
        if (DRAGON_TYPES.includes(t)) {
          patterns.push({
            name: `${TILE_TYPES[t].name} Pong`,
            tai: 1,
            fan: 1,
            description: `Triplet or quad of ${TILE_TYPES[t].name}s (+1 Tai).`,
          });
        }
        if (t === seatWindType) {
          patterns.push({
            name: `Seat Wind (${WIND_NAMES[seatWind]})`,
            tai: 1,
            fan: 1,
            description: `Triplet of your seat wind (${WIND_NAMES[seatWind]}) (+1 Tai).`,
          });
        }
        if (t === roundWindType) {
          patterns.push({
            name: `Round Wind (${WIND_NAMES[roundWind]})`,
            tai: 1,
            fan: 1,
            description: `Triplet of the round wind (${WIND_NAMES[roundWind]}) (+1 Tai).`,
          });
        }
      }
    }

    if (isReplacementWin) {
      patterns.push({
        name: 'Replacement Tile Win (Hua Shang)',
        tai: 1,
        fan: 1,
        description: 'Won off the replacement draw after a Flower, Animal, or Kong (+1 Tai).',
      });
    }

    if (isFullyConcealed && isSelfDraw) {
      patterns.push({
        name: 'Concealed Self-Draw (Men Qing)',
        tai: 1,
        fan: 1,
        description: 'Closed hand (no open Pong/Chow/Kong) + Self-Draw win (+1 Tai).',
      });
    }

    const rawTai = patterns.reduce((sum, p) => sum + p.tai, 0);
    const totalTai = Math.min(maxTai, rawTai);
    const capped = rawTai > maxTai;
    if (capped) {
      patterns.push({
        name: `Table Limit Cap (${maxTai} Tai)`,
        tai: 0,
        fan: 0,
        description: `Raw total ${rawTai} Tai capped at the standard ${maxTai}-Tai limit (Man Guan).`,
      });
    }

    const points = totalTai < SG_SHOOTER_PAY.length
      ? SG_SHOOTER_PAY[totalTai]
      : SG_SHOOTER_PAY[SG_SHOOTER_PAY.length - 1];

    return {
      variant: 'singapore',
      rawTai,
      totalTai,
      totalFan: totalTai, // back-compat alias for generic UI
      unitLabel: 'Tai',
      maxTai,
      capped,
      points,
      meetsMinTai: rawTai >= 1,
      patterns,
      decomposition: decomp,
    };
  }

  const candidates = decomps.map(scoreDecomp);
  candidates.sort((a, b) => b.rawTai - a.rawTai);
  return candidates[0];
}

export function getSingaporeLiveTai({
  openMelds = [],
  bonusTiles = [],
  concealedTiles = [],
  seatWind = 0,
  roundWind = 0,
  minTai = 1,
  maxTai = 5,
}) {
  const bonusEval = evaluateSingaporeBonusTai(bonusTiles, seatWind);
  const sources = bonusEval.patterns.map((p) => ({ label: p.name, tai: p.tai }));
  let guaranteedTai = bonusEval.tai;

  const seatWindType = 27 + seatWind;
  const roundWindType = 27 + roundWind;

  // Value triplets already locked in open melds or concealed hand
  const counts = tilesToCounts(concealedTiles);
  const countedOpenTypes = new Set();
  for (const m of openMelds) {
    if (m.type === 'pong' || m.type === 'kong') {
      const t = typeof m.tiles[0] === 'number' ? m.tiles[0] : m.tiles[0].type;
      if (DRAGON_TYPES.includes(t)) {
        sources.push({ label: `${TILE_TYPES[t].name} Pong`, tai: 1 });
        guaranteedTai += 1;
      }
      if (t === seatWindType) {
        sources.push({ label: `Seat Wind (${WIND_NAMES[seatWind]})`, tai: 1 });
        guaranteedTai += 1;
      }
      if (t === roundWindType) {
        sources.push({ label: `Round Wind (${WIND_NAMES[roundWind]})`, tai: 1 });
        guaranteedTai += 1;
      }
      countedOpenTypes.add(t);
    }
  }

  for (let t = 27; t < 34; t++) {
    if (countedOpenTypes.has(t)) continue;
    if (counts[t] >= 3) {
      if (DRAGON_TYPES.includes(t)) {
        sources.push({ label: `${TILE_TYPES[t].name} Triplet`, tai: 1 });
        guaranteedTai += 1;
      }
      if (t === seatWindType) {
        sources.push({ label: `Seat Wind (${WIND_NAMES[seatWind]})`, tai: 1 });
        guaranteedTai += 1;
      }
      if (t === roundWindType) {
        sources.push({ label: `Round Wind (${WIND_NAMES[roundWind]})`, tai: 1 });
        guaranteedTai += 1;
      }
    }
  }

  const flowerFree = !bonusEval.hasAnyBonus;
  if (flowerFree) {
    sources.push({ label: 'Flower-Free so far (Wu Hua)', tai: 1, conditional: true });
  }

  const effectiveTai = guaranteedTai + (flowerFree ? 1 : 0);
  return {
    guaranteedTai,
    liveTai: Math.min(maxTai, effectiveTai),
    rawLiveTai: effectiveTai,
    flowerFree,
    sources,
    meetsMinTai: effectiveTai >= minTai,
    minTai,
    maxTai,
  };
}

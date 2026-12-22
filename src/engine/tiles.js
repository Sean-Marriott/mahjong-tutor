// Canonical 34 Mahjong tile types (0..33)
// 0..8   : Dots (Pinzu / Tong) 1..9
// 9..17  : Bamboo (Souzu / Tiao) 1..9
// 18..26 : Characters (Manzu / Wan) 1..9
// 27..30 : Winds (East, South, West, North)
// 31..33 : Dragons (Red, Green, White)

const CHINESE_NUMERALS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const NUMERAL_TIPS = [
  '',
  'One horizontal stroke — easy!',
  'Two horizontal strokes.',
  'Three horizontal strokes.',
  'A box with two little curtains inside (4 walls).',
  'Looks like a sturdy chair or hour-glass.',
  'A hat over two legs walking apart (6).',
  'A flipped "7" crossed by a bar.',
  'Two flared strokes opening outward like a mountain.',
  'A looping hook stroke on the right — remember 9 curves!',
];

const SUIT_META = [
  { suit: 'dots', label: 'Dots', offset: 0, symbol: '●', codeSuffix: 'D' },
  { suit: 'bamboo', label: 'Bamboo', offset: 9, symbol: '🎋', codeSuffix: 'B' },
  { suit: 'chars', label: 'Characters', offset: 18, symbol: '萬', codeSuffix: 'C' },
];

const TILE_TYPES = [];

for (const meta of SUIT_META) {
  for (let rank = 1; rank <= 9; rank++) {
    const type = meta.offset + (rank - 1);
    const isTerminal = rank === 1 || rank === 9;
    let mnemonic = '';
    if (meta.suit === 'dots') {
      mnemonic = rank === 1
        ? 'The 1 Dot is one ornate medallion wheel — often called the "pancake" or flower circle.'
        : `Count the ${rank} circular dots (coins/wheels). Dots are the easiest suit to spot fast!`;
    } else if (meta.suit === 'bamboo') {
      mnemonic = rank === 1
        ? 'Classic quirk: the 1 Bamboo is always drawn as a little bird (sparrow/peacock), never a single stick!'
        : `Count the ${rank} green/red bamboo stalks (sticks). Look for the red accent stalks on 5, 7, and 9.`;
    } else {
      mnemonic = `Chinese numeral ${CHINESE_NUMERALS[rank]} (${rank}) over red 萬 ("wan" = ten thousand). ${NUMERAL_TIPS[rank]}`;
    }

    TILE_TYPES.push({
      type,
      suit: meta.suit,
      rank,
      name: `${rank} ${meta.label === 'Characters' ? 'Char' : meta.label}`,
      fullName: `${rank} of ${meta.label}`,
      shortLabel: meta.suit === 'dots' ? `${rank}●` : meta.suit === 'bamboo' ? `${rank}B` : `${rank}萬`,
      beginnerCode: `${rank}${meta.codeSuffix}`,
      chineseChar: meta.suit === 'chars' ? CHINESE_NUMERALS[rank] : '',
      mnemonic,
      isHonor: false,
      isTerminal,
      isSuit: true,
    });
  }
}

const WIND_DATA = [
  {
    name: 'East Wind',
    shortLabel: 'E',
    beginnerCode: 'E',
    chineseChar: '東',
    mnemonic: 'East (東) looks like a rising sun behind a tree — dealer starts as East!',
  },
  {
    name: 'South Wind',
    shortLabel: 'S',
    beginnerCode: 'S',
    chineseChar: '南',
    mnemonic: 'South (南) looks like a little hut/tent with a cross roof inside.',
  },
  {
    name: 'West Wind',
    shortLabel: 'W',
    beginnerCode: 'W',
    chineseChar: '西',
    mnemonic: 'West (西) looks like a wide boxy bird nest with two little legs inside.',
  },
  {
    name: 'North Wind',
    shortLabel: 'N',
    beginnerCode: 'N',
    chineseChar: '北',
    mnemonic: 'North (北) looks like two people standing back-to-back shivering in the cold.',
  },
];

WIND_DATA.forEach((w, idx) => {
  TILE_TYPES.push({
    type: 27 + idx,
    suit: 'wind',
    rank: idx + 1,
    name: w.name,
    fullName: w.name,
    shortLabel: w.shortLabel,
    beginnerCode: w.beginnerCode,
    chineseChar: w.chineseChar,
    mnemonic: w.mnemonic,
    isHonor: true,
    isTerminal: false,
    isSuit: false,
  });
});

const DRAGON_DATA = [
  {
    name: 'Red Dragon',
    shortLabel: 'Red',
    beginnerCode: 'RD',
    chineseChar: '中',
    mnemonic: 'Red Dragon (中 = "center") is a bold red line piercing straight through a box.',
  },
  {
    name: 'Green Dragon',
    shortLabel: 'Grn',
    beginnerCode: 'GD',
    chineseChar: '發',
    mnemonic: 'Green Dragon (發 = "prosperity") is a dense emerald character meaning wealth/fortune.',
  },
  {
    name: 'White Dragon',
    shortLabel: 'Wht',
    beginnerCode: 'WD',
    chineseChar: '白',
    mnemonic: 'White Dragon (白 = "blank/white") is an ornate blue rectangular picture frame (sometimes blank).',
  },
];

DRAGON_DATA.forEach((d, idx) => {
  TILE_TYPES.push({
    type: 31 + idx,
    suit: 'dragon',
    rank: idx + 1,
    name: d.name,
    fullName: d.name,
    shortLabel: d.shortLabel,
    beginnerCode: d.beginnerCode,
    chineseChar: d.chineseChar,
    mnemonic: d.mnemonic,
    isHonor: true,
    isTerminal: false,
    isSuit: false,
  });
});

const BONUS_TILE_TYPES = [
  // Seasons (34..37) — red numbers 1..4
  {
    type: 34, suit: 'season', rank: 1, seatMatch: 0,
    name: 'Spring (Season 1)', fullName: 'Spring (Season 1 — East)',
    shortLabel: 'S1', beginnerCode: 'S1', chineseChar: '春',
    mnemonic: 'Season #1 (Spring 春) matches East seat (+1 Tai for East!). All 4 Seasons together = +2 Tai.',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  {
    type: 35, suit: 'season', rank: 2, seatMatch: 1,
    name: 'Summer (Season 2)', fullName: 'Summer (Season 2 — South)',
    shortLabel: 'S2', beginnerCode: 'S2', chineseChar: '夏',
    mnemonic: 'Season #2 (Summer 夏) matches South seat (+1 Tai for South!).',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  {
    type: 36, suit: 'season', rank: 3, seatMatch: 2,
    name: 'Autumn (Season 3)', fullName: 'Autumn (Season 3 — West)',
    shortLabel: 'S3', beginnerCode: 'S3', chineseChar: '秋',
    mnemonic: 'Season #3 (Autumn 秋) matches West seat (+1 Tai for West!).',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  {
    type: 37, suit: 'season', rank: 4, seatMatch: 3,
    name: 'Winter (Season 4)', fullName: 'Winter (Season 4 — North)',
    shortLabel: 'S4', beginnerCode: 'S4', chineseChar: '冬',
    mnemonic: 'Season #4 (Winter 冬) matches North seat (+1 Tai for North!).',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  // Flowers (38..41) — blue numbers 1..4
  {
    type: 38, suit: 'flower', rank: 1, seatMatch: 0,
    name: 'Plum (Flower 1)', fullName: 'Plum (Flower 1 — East)',
    shortLabel: 'F1', beginnerCode: 'F1', chineseChar: '梅',
    mnemonic: 'Flower #1 (Plum 梅) matches East seat (+1 Tai for East!). Pair with Season #1 for an instant Bite!',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  {
    type: 39, suit: 'flower', rank: 2, seatMatch: 1,
    name: 'Orchid (Flower 2)', fullName: 'Orchid (Flower 2 — South)',
    shortLabel: 'F2', beginnerCode: 'F2', chineseChar: '蘭',
    mnemonic: 'Flower #2 (Orchid 蘭) matches South seat (+1 Tai for South!). Pair with Season #2 for an instant Bite!',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  {
    type: 40, suit: 'flower', rank: 3, seatMatch: 2,
    name: 'Chrysanthemum (Flower 3)', fullName: 'Chrysanthemum (Flower 3 — West)',
    shortLabel: 'F3', beginnerCode: 'F3', chineseChar: '菊',
    mnemonic: 'Flower #3 (Chrysanthemum 菊) matches West seat (+1 Tai for West!).',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  {
    type: 41, suit: 'flower', rank: 4, seatMatch: 3,
    name: 'Bamboo Flower (Flower 4)', fullName: 'Bamboo Flower (Flower 4 — North)',
    shortLabel: 'F4', beginnerCode: 'F4', chineseChar: '竹',
    mnemonic: 'Flower #4 (Bamboo 竹) matches North seat (+1 Tai for North!).',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  // Animals (42..45) — Singapore exclusive! +1 Tai each + instant Bite pairs
  {
    type: 42, suit: 'animal', rank: 1, seatMatch: null,
    name: 'Cat', fullName: 'Cat (Animal)',
    shortLabel: 'CAT', beginnerCode: 'CAT', chineseChar: '貓',
    mnemonic: 'Singapore Animal! Worth +1 Tai for ANY seat. Cat + Mouse together = instant Bite payout!',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  {
    type: 43, suit: 'animal', rank: 2, seatMatch: null,
    name: 'Mouse', fullName: 'Mouse (Animal)',
    shortLabel: 'RAT', beginnerCode: 'RAT', chineseChar: '鼠',
    mnemonic: 'Singapore Animal! Worth +1 Tai for ANY seat. Cat + Mouse together = instant Bite payout!',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  {
    type: 44, suit: 'animal', rank: 3, seatMatch: null,
    name: 'Rooster', fullName: 'Rooster (Animal)',
    shortLabel: 'ROO', beginnerCode: 'ROO', chineseChar: '雞',
    mnemonic: 'Singapore Animal! Worth +1 Tai for ANY seat. Rooster + Centipede together = instant Bite payout!',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
  {
    type: 45, suit: 'animal', rank: 4, seatMatch: null,
    name: 'Centipede', fullName: 'Centipede (Animal)',
    shortLabel: 'CEN', beginnerCode: 'CEN', chineseChar: '蜈',
    mnemonic: 'Singapore Animal! Worth +1 Tai for ANY seat. Rooster + Centipede together = instant Bite payout!',
    isHonor: false, isTerminal: false, isSuit: false, isBonus: true,
  },
];

const ALL_TILE_TYPES = [...TILE_TYPES, ...BONUS_TILE_TYPES];

export { TILE_TYPES, BONUS_TILE_TYPES, ALL_TILE_TYPES, CHINESE_NUMERALS };

export const SUIT_RANGES = {
  dots: [0, 8],
  bamboo: [9, 17],
  chars: [18, 26],
  wind: [27, 30],
  dragon: [31, 33],
};

export const BONUS_RANGES = {
  season: [34, 37],
  flower: [38, 41],
  animal: [42, 45],
};

export const WIND_NAMES = ['East', 'South', 'West', 'North'];
export const WIND_TYPES = [27, 28, 29, 30];
export const DRAGON_TYPES = [31, 32, 33];

export function getTileMeta(type) {
  return ALL_TILE_TYPES[type] || null;
}

export function isBonusTile(type) {
  return type >= 34 && type <= 45;
}

export function isSeasonTile(type) {
  return type >= 34 && type <= 37;
}

export function isFlowerTile(type) {
  return type >= 38 && type <= 41;
}

export function isAnimalTile(type) {
  return type >= 42 && type <= 45;
}

export function isSuitTile(type) {
  return type >= 0 && type <= 26;
}

export function isHonorTile(type) {
  return type >= 27 && type <= 33;
}

export function isTerminalTile(type) {
  if (!isSuitTile(type)) return false;
  const r = (type % 9) + 1;
  return r === 1 || r === 9;
}

export function isSimpleTile(type) {
  if (!isSuitTile(type)) return false;
  const r = (type % 9) + 1;
  return r >= 2 && r <= 8;
}

export function tileSuitIndex(type) {
  if (type <= 8) return 0; // dots
  if (type <= 17) return 1; // bamboo
  if (type <= 26) return 2; // chars
  return 3; // honor
}

export function tileRank(type) {
  if (!isSuitTile(type)) return 0;
  return (type % 9) + 1;
}

export function formatTileName(type) {
  return getTileMeta(type)?.fullName ?? `Tile ${type}`;
}

export function formatShortName(type) {
  return getTileMeta(type)?.beginnerCode ?? `${type}`;
}

export function createWall(rng = Math.random, { includeSingaporeBonus = false } = {}) {
  const wall = [];
  let id = 0;
  for (let type = 0; type < 34; type++) {
    for (let copy = 0; copy < 4; copy++) {
      wall.push({ id: id++, type });
    }
  }
  if (includeSingaporeBonus) {
    for (let type = 34; type <= 45; type++) {
      wall.push({ id: id++, type });
    }
  }
  // Fisher-Yates shuffle
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = wall[i];
    wall[i] = wall[j];
    wall[j] = tmp;
  }
  return wall;
}

export function sortTiles(tiles) {
  return [...tiles].sort((a, b) => {
    if (a.type !== b.type) return a.type - b.type;
    return (a.id ?? 0) - (b.id ?? 0);
  });
}

export function tilesToCounts(tiles) {
  const counts = new Array(34).fill(0);
  for (let i = 0; i < tiles.length; i++) {
    const item = tiles[i];
    const t = typeof item === 'number' ? item : item.type;
    if (t >= 0 && t < 34) counts[t]++;
  }
  return counts;
}

export function cloneCounts(counts) {
  return counts.slice();
}

export function getTileType(tileOrType) {
  return typeof tileOrType === 'number' ? tileOrType : tileOrType.type;
}

import { getTileMeta, CHINESE_NUMERALS } from '../engine/tiles.js';

const C_BLUE = '#1d4f8a';
const C_RED = '#be2626';
const C_GREEN = '#1d7a46';
const C_INK = '#1c2430';

// ViewBox 0 0 60 80 for every tile face
const DOT_LAYOUTS = {
  2: [[30, 22, C_GREEN], [30, 58, C_BLUE]],
  3: [[18, 18, C_BLUE], [30, 40, C_RED], [42, 62, C_GREEN]],
  4: [[19, 22, C_BLUE], [41, 22, C_GREEN], [19, 58, C_GREEN], [41, 58, C_BLUE]],
  5: [[18, 20, C_BLUE], [42, 20, C_GREEN], [30, 40, C_RED], [18, 60, C_GREEN], [42, 60, C_BLUE]],
  6: [
    [19, 17, C_GREEN], [41, 17, C_GREEN],
    [19, 41, C_RED], [41, 41, C_RED],
    [19, 63, C_RED], [41, 63, C_RED],
  ],
  7: [
    [16, 15, C_GREEN], [30, 21, C_GREEN], [44, 27, C_GREEN],
    [19, 45, C_RED], [41, 45, C_RED],
    [19, 64, C_RED], [41, 64, C_RED],
  ],
  8: [
    [19, 14, C_BLUE], [41, 14, C_BLUE],
    [19, 31, C_BLUE], [41, 31, C_BLUE],
    [19, 49, C_BLUE], [41, 49, C_BLUE],
    [19, 66, C_BLUE], [41, 66, C_BLUE],
  ],
  9: [
    [16, 17, C_BLUE], [30, 17, C_BLUE], [44, 17, C_BLUE],
    [16, 40, C_RED], [30, 40, C_RED], [44, 40, C_RED],
    [16, 63, C_GREEN], [30, 63, C_GREEN], [44, 63, C_GREEN],
  ],
};

function drawDot(x, y, r, color) {
  return `
    <circle cx="${x}" cy="${y}" r="${r}" fill="${color}" />
    <circle cx="${x}" cy="${y}" r="${(r * 0.62).toFixed(1)}" fill="none" stroke="#f8f2e6" stroke-width="1.4" />
    <circle cx="${x}" cy="${y}" r="${(r * 0.25).toFixed(1)}" fill="#f8f2e6" />
  `;
}

function renderDots(rank) {
  if (rank === 1) {
    // Ornate 1-Dot wheel medallion
    let petals = '';
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const px = 30 + Math.cos(ang) * 14;
      const py = 40 + Math.sin(ang) * 14;
      petals += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.2" fill="${i % 2 === 0 ? C_GREEN : C_BLUE}" />`;
    }
    return `
      <circle cx="30" cy="40" r="21" fill="${C_BLUE}" />
      <circle cx="30" cy="40" r="18" fill="#f7f1e3" />
      ${petals}
      <circle cx="30" cy="40" r="9.5" fill="${C_RED}" />
      <circle cx="30" cy="40" r="5.5" fill="none" stroke="#f7f1e3" stroke-width="1.4" />
      <circle cx="30" cy="40" r="2.2" fill="#f7f1e3" />
    `;
  }
  const r = rank <= 3 ? 9 : rank <= 5 ? 8.2 : rank <= 7 ? 7.3 : 6.6;
  return DOT_LAYOUTS[rank].map(([x, y, c]) => drawDot(x, y, r, c)).join('');
}

function drawStick(x, y, h, color, tilt = 0) {
  const half = h / 2;
  const w = 5.4;
  const tx = tilt ? ` transform="rotate(${tilt} ${x} ${y})"` : '';
  return `
    <g${tx}>
      <rect x="${(x - w / 2).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${w}" height="${h}" rx="2.6" fill="${color}" />
      <rect x="${(x - w / 2 - 0.8).toFixed(1)}" y="${(y - 1.5).toFixed(1)}" width="${w + 1.6}" height="3" rx="1.2" fill="#f7f1e3" />
      <rect x="${(x - w / 2).toFixed(1)}" y="${(y - 1.2).toFixed(1)}" width="${w}" height="2.4" rx="1" fill="${color}" />
      <circle cx="${x}" cy="${(y - half + 3.2).toFixed(1)}" r="1.2" fill="#f7f1e3" />
      <circle cx="${x}" cy="${(y + half - 3.2).toFixed(1)}" r="1.2" fill="#f7f1e3" />
    </g>
  `;
}

function renderBamboo(rank) {
  if (rank === 1) {
    // Stylized sparrow / peacock on a bamboo perch
    return `
      <g>
        <!-- Tail feathers -->
        <path d="M28 48 C18 54 14 63 18 70 C24 64 28 57 31 51 Z" fill="${C_GREEN}" />
        <path d="M31 50 C26 58 24 66 28 72 C33 65 35 58 35 50 Z" fill="${C_BLUE}" />
        <path d="M35 49 C37 58 40 65 44 69 C46 61 42 54 37 47 Z" fill="${C_GREEN}" />
        <circle cx="21" cy="63" r="2.2" fill="${C_RED}" />
        <circle cx="30" cy="65" r="2.2" fill="${C_RED}" />
        <circle cx="40" cy="62" r="2.2" fill="${C_RED}" />
        <!-- Wing -->
        <path d="M22 33 C12 28 11 40 24 44 Z" fill="${C_GREEN}" />
        <path d="M38 33 C48 28 49 40 36 44 Z" fill="${C_GREEN}" />
        <!-- Body -->
        <ellipse cx="30" cy="39" rx="10" ry="12" fill="${C_BLUE}" />
        <ellipse cx="30" cy="40" rx="6" ry="8" fill="#e9e0cd" />
        <!-- Neck & Head -->
        <circle cx="30" cy="22" r="8" fill="${C_GREEN}" />
        <circle cx="32.5" cy="20.5" r="1.8" fill="#f7f1e3" />
        <circle cx="33" cy="20.5" r="0.9" fill="${C_INK}" />
        <!-- Crest -->
        <path d="M26 15 C24 10 29 9 30 14" stroke="${C_RED}" stroke-width="2.4" fill="none" stroke-linecap="round" />
        <!-- Beak -->
        <polygon points="37,20 45,22 37,24.5" fill="${C_RED}" />
        <!-- Feet -->
        <path d="M26 50 L25 56 M34 50 L35 56" stroke="${C_RED}" stroke-width="2" stroke-linecap="round" />
        <rect x="16" y="55" width="28" height="3.2" rx="1.6" fill="${C_GREEN}" opacity="0.25" />
      </g>
    `;
  }

  const layouts = {
    2: [[30, 23, 23, C_GREEN], [30, 57, 23, C_GREEN]],
    3: [[30, 22, 22, C_GREEN], [18, 57, 22, C_GREEN], [42, 57, 22, C_GREEN]],
    4: [[19, 23, 22, C_BLUE], [41, 23, 22, C_GREEN], [19, 57, 22, C_GREEN], [41, 57, 22, C_BLUE]],
    5: [[17, 22, 21, C_GREEN], [43, 22, 21, C_BLUE], [30, 40, 20, C_RED], [17, 58, 21, C_BLUE], [43, 58, 21, C_GREEN]],
    6: [
      [17, 23, 22, C_GREEN], [30, 23, 22, C_GREEN], [43, 23, 22, C_GREEN],
      [17, 57, 22, C_BLUE], [30, 57, 22, C_BLUE], [43, 57, 22, C_BLUE],
    ],
    7: [
      [30, 18, 17, C_RED],
      [17, 40, 17, C_GREEN], [30, 40, 17, C_BLUE], [43, 40, 17, C_GREEN],
      [17, 62, 17, C_GREEN], [30, 62, 17, C_BLUE], [43, 62, 17, C_GREEN],
    ],
    8: [
      [15, 22, 18, C_GREEN], [25, 25, 16, C_GREEN, -28], [35, 25, 16, C_GREEN, 28], [45, 22, 18, C_GREEN],
      [15, 58, 18, C_BLUE], [25, 55, 16, C_BLUE, 28], [35, 55, 16, C_BLUE, -28], [45, 58, 18, C_BLUE],
    ],
    9: [
      [16, 18, 18, C_RED], [30, 18, 18, C_BLUE], [44, 18, 18, C_GREEN],
      [16, 40, 18, C_RED], [30, 40, 18, C_BLUE], [44, 40, 18, C_GREEN],
      [16, 62, 18, C_RED], [30, 62, 18, C_BLUE], [44, 62, 18, C_GREEN],
    ],
  };

  return layouts[rank].map(([x, y, h, c, tilt]) => drawStick(x, y, h, c, tilt || 0)).join('');
}

function renderChars(rank) {
  const num = CHINESE_NUMERALS[rank];
  return `
    <text x="30" y="34" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN','Noto Serif CJK SC','STSong',serif" font-size="30" font-weight="800" fill="${C_INK}">${num}</text>
    <text x="30" y="66" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN','Noto Serif CJK SC','STSong',serif" font-size="29" font-weight="800" fill="${C_RED}">萬</text>
  `;
}

function renderWind(type) {
  const char = getTileMeta(type).chineseChar;
  return `
    <text x="30" y="54" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN','Noto Serif CJK SC','STSong',serif" font-size="40" font-weight="800" fill="${C_INK}">${char}</text>
  `;
}

function renderDragon(type) {
  if (type === 31) {
    // Red Dragon 中
    return `
      <text x="30" y="55" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN','Noto Serif CJK SC','STSong',serif" font-size="42" font-weight="800" fill="${C_RED}">中</text>
    `;
  }
  if (type === 32) {
    // Green Dragon 發
    return `
      <text x="30" y="54" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN','Noto Serif CJK SC','STSong',serif" font-size="39" font-weight="800" fill="${C_GREEN}">發</text>
    `;
  }
  // White Dragon 白 (ornate blue border frame)
  return `
    <rect x="9" y="10" width="42" height="60" rx="5" fill="none" stroke="${C_BLUE}" stroke-width="3.6" />
    <rect x="13.5" y="14.5" width="33" height="51" rx="2.5" fill="none" stroke="${C_BLUE}" stroke-width="1.3" stroke-dasharray="5 3" />
    <rect x="19" y="20" width="22" height="40" rx="2" fill="none" stroke="${C_BLUE}" stroke-width="1" opacity="0.45" />
    <circle cx="9" cy="10" r="2.2" fill="${C_BLUE}" />
    <circle cx="51" cy="10" r="2.2" fill="${C_BLUE}" />
    <circle cx="9" cy="70" r="2.2" fill="${C_BLUE}" />
    <circle cx="51" cy="70" r="2.2" fill="${C_BLUE}" />
  `;
}

function renderSeason(type) {
  const meta = getTileMeta(type);
  const motifs = {
    34: `<circle cx="30" cy="60" r="6" fill="#f08ca5"/><circle cx="24" cy="56" r="4" fill="#f5a7ba"/><circle cx="36" cy="56" r="4" fill="#f5a7ba"/><circle cx="30" cy="60" r="2.2" fill="#ffe066"/>`,
    35: `<circle cx="30" cy="60" r="7" fill="#e67e22"/><circle cx="30" cy="60" r="4.5" fill="#f8c471"/><path d="M30 49 v3 M30 68 v3 M19 60 h3 M38 60 h3" stroke="#e67e22" stroke-width="2" stroke-linecap="round"/>`,
    36: `<path d="M30 50 L35 58 L41 59 L35 64 L36 70 L30 66 L24 70 L25 64 L19 59 L25 58 Z" fill="#c0392b"/>`,
    37: `<g stroke="#3498db" stroke-width="2" stroke-linecap="round"><path d="M30 51 v18 M21 60 h18 M24 54 l12 12 M36 54 l-12 12"/></g>`,
  };
  return `
    <text x="48" y="18" text-anchor="middle" font-size="14" font-weight="900" fill="${C_RED}">${meta.rank}</text>
    <text x="27" y="42" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN','Noto Serif CJK SC',serif" font-size="28" font-weight="800" fill="${C_RED}">${meta.chineseChar}</text>
    ${motifs[type] || ''}
  `;
}

function renderFlower(type) {
  const meta = getTileMeta(type);
  const motifs = {
    38: `<circle cx="30" cy="59" r="5" fill="#c0392b"/><circle cx="24" cy="63" r="4.2" fill="#d95f6f"/><circle cx="36" cy="63" r="4.2" fill="#d95f6f"/><circle cx="30" cy="61" r="2.2" fill="#f7dc6f"/>`,
    39: `<path d="M30 69 C22 62 19 54 25 52 C28 52 30 56 30 56 C30 56 32 52 35 52 C41 54 38 62 30 69 Z" fill="#8e44ad"/><circle cx="30" cy="60" r="2.2" fill="#f9e79f"/>`,
    40: `<circle cx="30" cy="60" r="9.5" fill="#d4a017"/><circle cx="30" cy="60" r="6" fill="#f7dc6f"/><circle cx="30" cy="60" r="2.5" fill="#b7791f"/>`,
    41: `<path d="M30 70 V51" stroke="${C_GREEN}" stroke-width="2.6" stroke-linecap="round"/><path d="M30 57 L20 53 L26 60 Z M30 62 L40 57 L34 65 Z" fill="${C_GREEN}"/>`,
  };
  return `
    <text x="48" y="18" text-anchor="middle" font-size="14" font-weight="900" fill="${C_BLUE}">${meta.rank}</text>
    <text x="27" y="42" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN','Noto Serif CJK SC',serif" font-size="28" font-weight="800" fill="${C_BLUE}">${meta.chineseChar}</text>
    ${motifs[type] || ''}
  `;
}

function renderAnimal(type) {
  if (type === 42) {
    // Cat 貓
    return `
      <rect x="6" y="6" width="48" height="68" rx="6" fill="none" stroke="#c88922" stroke-width="1.5" opacity="0.5"/>
      <polygon points="18,30 21,16 28,26" fill="#d68910"/>
      <polygon points="42,30 39,16 32,26" fill="#d68910"/>
      <ellipse cx="30" cy="35" rx="14" ry="12" fill="#f0b27a"/>
      <circle cx="24" cy="33" r="2.1" fill="${C_INK}"/>
      <circle cx="36" cy="33" r="2.1" fill="${C_INK}"/>
      <polygon points="30,37 27,40 33,40" fill="#c0392b"/>
      <path d="M12 37 h10 M12 41 h10 M38 37 h10 M38 41 h10" stroke="${C_INK}" stroke-width="1.2" opacity="0.7"/>
      <text x="19" y="64" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN',serif" font-size="15" font-weight="800" fill="#a04000">貓</text>
    `;
  }
  if (type === 43) {
    // Mouse 鼠
    return `
      <rect x="6" y="6" width="48" height="68" rx="6" fill="none" stroke="#5d6d7e" stroke-width="1.5" opacity="0.5"/>
      <circle cx="19" cy="24" r="7" fill="#95a5a6"/>
      <circle cx="19" cy="24" r="4" fill="#f5b7b1"/>
      <circle cx="41" cy="24" r="7" fill="#95a5a6"/>
      <circle cx="41" cy="24" r="4" fill="#f5b7b1"/>
      <ellipse cx="30" cy="35" rx="12" ry="11" fill="#808b96"/>
      <circle cx="25" cy="33" r="2" fill="${C_INK}"/>
      <circle cx="35" cy="33" r="2" fill="${C_INK}"/>
      <circle cx="30" cy="39" r="2.5" fill="#e74c3c"/>
      <text x="19" y="64" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN',serif" font-size="15" font-weight="800" fill="#2c3e50">鼠</text>
    `;
  }
  if (type === 44) {
    // Rooster 雞
    return `
      <rect x="6" y="6" width="48" height="68" rx="6" fill="none" stroke="#b03a2e" stroke-width="1.5" opacity="0.5"/>
      <path d="M22 23 C22 13 29 13 30 20 C31 13 38 13 37 23 Z" fill="${C_RED}"/>
      <circle cx="30" cy="32" r="11" fill="#f5cba7"/>
      <circle cx="27" cy="30" r="2" fill="${C_INK}"/>
      <polygon points="39,30 48,33 39,36" fill="#d4a017"/>
      <path d="M31 38 C31 44 37 45 36 38" fill="${C_RED}"/>
      <text x="19" y="64" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN',serif" font-size="15" font-weight="800" fill="${C_RED}">雞</text>
    `;
  }
  // Centipede 蜈
  return `
    <rect x="6" y="6" width="48" height="68" rx="6" fill="none" stroke="#1e8449" stroke-width="1.5" opacity="0.5"/>
    <g stroke="${C_RED}" stroke-width="1.6" stroke-linecap="round">
      <path d="M18 20 L12 14 M42 20 L48 14"/>
      <path d="M22 24 h-7 M38 24 h7 M22 31 h-8 M38 31 h8 M22 38 h-8 M38 38 h8 M22 45 h-6 M38 45 h6"/>
    </g>
    <circle cx="30" cy="22" r="5.5" fill="${C_GREEN}"/>
    <circle cx="30" cy="30" r="5.5" fill="#145a32"/>
    <circle cx="30" cy="38" r="5.5" fill="${C_GREEN}"/>
    <circle cx="30" cy="45" r="4.5" fill="#145a32"/>
    <circle cx="28" cy="21" r="1" fill="#fff"/>
    <circle cx="32" cy="21" r="1" fill="#fff"/>
    <text x="19" y="64" text-anchor="middle" font-family="'Songti SC','Hiragino Mincho ProN',serif" font-size="15" font-weight="800" fill="${C_GREEN}">蜈</text>
  `;
}

export function renderTileSVG(type) {
  let inner = '';
  if (type <= 8) inner = renderDots(type + 1);
  else if (type <= 17) inner = renderBamboo(type - 9 + 1);
  else if (type <= 26) inner = renderChars(type - 18 + 1);
  else if (type <= 30) inner = renderWind(type);
  else if (type <= 33) inner = renderDragon(type);
  else if (type <= 37) inner = renderSeason(type);
  else if (type <= 41) inner = renderFlower(type);
  else inner = renderAnimal(type);

  return `<svg class="mj-svg" viewBox="0 0 60 80" width="100%" height="100%" aria-hidden="true">${inner}</svg>`;
}

export function createTileElement(tileOrType, options = {}) {
  const {
    size = 'md', // 'xs' | 'sm' | 'md' | 'lg'
    showLabel = false,
    selectable = false,
    selected = false,
    faceDown = false,
    isDrawn = false,
    isTutorBest = false,
    isClaimed = false,
    isDimmed = false,
    tag = 'div', // 'button' | 'div'
    title = '',
  } = options;

  const el = document.createElement(selectable || tag === 'button' ? 'button' : 'div');
  if (el.tagName === 'BUTTON') el.type = 'button';

  const classes = ['mj-tile', `mj-tile--${size}`];
  if (faceDown) classes.push('mj-tile--back');
  if (selectable) classes.push('mj-tile--selectable');
  if (selected) classes.push('mj-tile--selected');
  if (isDrawn) classes.push('mj-tile--drawn');
  if (isTutorBest) classes.push('mj-tile--tutor-best');
  if (isClaimed) classes.push('mj-tile--claimed');
  if (isDimmed) classes.push('mj-tile--dimmed');
  el.className = classes.join(' ');

  if (faceDown) {
    el.setAttribute('aria-label', 'Hidden tile');
    el.innerHTML = `<div class="mj-tile-back-pattern"></div>`;
    return el;
  }

  const type = typeof tileOrType === 'number' ? tileOrType : tileOrType.type;
  const info = getTileMeta(type);
  el.dataset.tileType = String(type);
  if (typeof tileOrType === 'object' && tileOrType.id !== undefined) {
    el.dataset.tileId = String(tileOrType.id);
  }
  el.setAttribute('aria-label', info ? info.fullName : `Tile ${type}`);
  el.title = title || (info ? `${info.fullName} (${info.beginnerCode})` : '');

  const labelHtml = showLabel && info
    ? `<span class="mj-tile-label mj-suit-${info.suit}">${info.beginnerCode}</span>`
    : '';
  const bestDot = isTutorBest
    ? `<span class="mj-tutor-dot" title="Tutor's recommended discard">★</span>`
    : '';

  el.innerHTML = `
    <div class="mj-tile-face">
      ${renderTileSVG(type)}
      ${labelHtml}
      ${bestDot}
    </div>
  `;

  return el;
}

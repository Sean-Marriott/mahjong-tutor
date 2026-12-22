import { SUIT_RANGES, BONUS_RANGES } from '../engine/tiles.js';
import { createTileElement } from './tileRenderer.js';

export function createRulesModal() {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop hidden';
  backdrop.id = 'rules-modal';

  backdrop.innerHTML = `
    <div class="modal-card modal-card--wide" role="dialog" aria-modal="true" aria-labelledby="rules-title">
      <div class="modal-header">
        <div>
          <h2 id="rules-title">Singapore Mahjong Quick-Reference (148 Tiles · 1–5 Tai)</h2>
          <p class="muted">Tailored for your Singapore Mahjong game tomorrow (with Classic HK notes in the lessons).</p>
        </div>
        <button class="btn btn--ghost btn--icon" data-close-rules aria-label="Close cheat sheet">✕</button>
      </div>

      <div class="modal-body rules-body">
        <section class="rules-section">
          <h3>1. The Goal &amp; Building Blocks</h3>
          <ul>
            <li><strong>148 Tiles:</strong> 136 core tiles + <strong>4 Seasons + 4 Flowers + 4 Animals</strong> (laid face-up &amp; replaced immediately from the back of the wall).</li>
            <li><strong>Draw Wall Limit:</strong> Play ends as an Exhaustive Draw when <strong>15 tiles remain</strong> in the wall.</li>
          </ul>
          <div class="rules-melds-grid">
            <div class="meld-example">
              <div class="meld-example__label"><strong>Chow</strong> — 3 consecutive tiles, same suit</div>
              <div class="tile-row" data-demo="chow"></div>
            </div>
            <div class="meld-example">
              <div class="meld-example__label"><strong>Pong</strong> — 3 identical tiles</div>
              <div class="tile-row" data-demo="pong"></div>
            </div>
            <div class="meld-example">
              <div class="meld-example__label"><strong>Kong</strong> — 4 identical (+ instant bonus + draw)</div>
              <div class="tile-row" data-demo="kong"></div>
            </div>
            <div class="meld-example">
              <div class="meld-example__label"><strong>Pair</strong> — 2 identical tiles (need exactly 1)</div>
              <div class="tile-row" data-demo="pair"></div>
            </div>
          </div>
        </section>

        <section class="rules-section">
          <h3>2. Exactly How Winning Works (Before You Shout "Hu!")</h3>
          <p class="small muted" style="margin:0 0 10px;">You can win ONLY when <strong>BOTH</strong> boxes below are checked:</p>
          <div class="win-checklist-grid">
            <div class="win-check-card">
              <div class="win-check-card__title">✓ Check 1 — Valid 14-Tile Shape</div>
              <p class="small" style="margin:0;"><strong>4 Melds + 1 Pair</strong> in any mix of open (face-up) and hidden (in-hand) sets. A <strong>Kong counts as 1 meld</strong> (its extra tile is replaced by an extra draw). Flowers, Seasons &amp; Animals sit <em>outside</em> the 14 tiles. <em>(No Seven Pairs in standard Singapore rules.)</em></p>
            </div>
            <div class="win-check-card">
              <div class="win-check-card__title">✓ Check 2 — At Least 1 Tai (≥1 Tai)</div>
              <p class="small" style="margin:0;">A 0-Tai hand <strong>cannot win</strong>! Easiest ways to get 1 Tai: any <strong>Animal</strong>, your <strong>Seat Flower/Season</strong>, a <strong>Dragon / Seat Wind / Round Wind Pong</strong>, staying <strong>Flower-Free (Wu Hua)</strong>, or <strong>All Chows (Ping Hu)</strong>.</p>
            </div>
          </div>

          <h4 class="rules-subheading">Two Ways to Finish a Hand</h4>
          <div class="win-ways-grid">
            <div class="win-way-card">
              <strong>Self-Draw (Zimo)</strong>
              <p class="small muted" style="margin:4px 0 0;">You draw the 14th winning tile yourself (including a replacement draw after a Flower, Animal, or Kong). Reveal all 14 tiles and call <strong>"Hu / Zimo!"</strong> — all 3 opponents pay you half each.</p>
            </div>
            <div class="win-way-card">
              <strong>Off ANY Discard (Shooter Pay)</strong>
              <p class="small muted" style="margin:4px 0 0;">You hold 13 tiles (1 away), and <strong>any</strong> of the 3 other players discards your winning tile. Call <strong>"Hu!"</strong> right away — Win beats Pong, Kong, and Chow. That discarder pays the <em>full</em> amount alone.</p>
            </div>
          </div>

          <h4 class="rules-subheading">Visual Examples: Valid Win vs. 0-Tai Trap</h4>
          <div class="win-examples-grid">
            <div class="win-example-card win-example-card--valid">
              <div class="win-example-title">✓ Valid Win — 2 Tai (Eligible!)</div>
              <div class="win-hand-groups" data-demo="win-valid"></div>
              <div class="small muted" style="margin-top:6px;"><strong>Why it wins:</strong> 4 melds (3 Chows + Red Dragon Pong) + 1 pair (5 Dots). Score = <strong>Red Dragon Pong (+1) + Cat (+1) = 2 Tai</strong>.</div>
            </div>
            <div class="win-example-card win-example-card--invalid">
              <div class="win-example-title">✗ Cannot Win — 0 Tai Trap (East Seat #1)</div>
              <div class="win-hand-groups" data-demo="win-invalid"></div>
              <div class="small muted" style="margin-top:6px;"><strong>Why it's blocked:</strong> Right shape (4 melds + 1 pair), <em>but 0 Tai</em> — mixed suits, not all Chows (has a 2D Pong), no Dragon/Wind Pong, and Flower #2 (South) doesn't match East (#1) yet still cancels Flower-Free <em>Wu Hua</em>!</div>
            </div>
          </div>

          <div class="win-notes-box">
            <strong>3 Quick Table Rules Around Winning</strong>
            <ul class="small" style="margin:5px 0 0; padding-left:18px; line-height:1.55;">
              <li><strong>False Win (Zha Hu):</strong> Calling "Hu!" on an incomplete or 0-Tai hand incurs a table penalty — always double-check both boxes!</li>
              <li><strong>Sacred Discard (Guo Shui):</strong> If you pass on a winning tile someone discards, you may <em>not</em> win off another discard until after your next draw.</li>
              <li><strong>Head Bump (Tie-Break):</strong> If 2 players call "Hu!" on the same discard, the player closest counter-clockwise to the discarder takes the win.</li>
            </ul>
          </div>
        </section>

        <section class="rules-section">
          <h3>3. Claiming Discards &amp; Priority</h3>
          <div class="priority-bar">
            <div class="priority-pill priority-pill--1">1. WIN (Hu) — anyone</div>
            <span class="priority-arrow">&gt;</span>
            <div class="priority-pill priority-pill--2">2. PONG / KONG — anyone</div>
            <span class="priority-arrow">&gt;</span>
            <div class="priority-pill priority-pill--3">3. CHOW — LEFT player only</div>
          </div>
          <p class="small muted">Remember: <strong>Pong/Kong always beat Chow</strong>, and <strong>Win beats everything</strong>. You cannot Chow Winds or Dragons.</p>
        </section>

        <section class="rules-section">
          <h3>4. Singapore Scoring Table (1–5 Tai Limit)</h3>
          <table class="rules-table">
            <thead>
              <tr><th>Pattern</th><th>Tai</th><th>Notes</th></tr>
            </thead>
            <tbody>
              <tr><td>Animal (Cat, Mouse, Rooster, Centipede)</td><td>+1 each</td><td>Counts for ANY seat!</td></tr>
              <tr><td>Seat Season / Seat Flower (#1=E, #2=S, #3=W, #4=N)</td><td>+1 each</td><td>Must match your seat number.</td></tr>
              <tr><td>Complete 4 Seasons OR 4 Flowers</td><td>+2</td><td>Replaces single seat bonus.</td></tr>
              <tr><td>All 8 Seasons &amp; Flowers</td><td>5 (Limit)</td><td>Instant full limit!</td></tr>
              <tr><td>Dragon Pong / Seat Wind / Round Wind Pong</td><td>+1 each</td><td>Stacks if Seat Wind = Round Wind.</td></tr>
              <tr><td>No Flowers / Animals (Wu Hua 無花)</td><td>+1</td><td>Zero bonus tiles collected all hand.</td></tr>
              <tr><td>Flower Ping Hu (4 Chows + non-value pair)</td><td>+1</td><td>When holding 1+ bonus tiles.</td></tr>
              <tr><td>Pure Ping Hu (4 Chows, NO bonus tiles)</td><td>4</td><td>Replaces separate Wu Hua bonus.</td></tr>
              <tr><td>All Pongs (Peng Peng Hu)</td><td>+2</td><td>All 4 melds are triplets/quads.</td></tr>
              <tr><td>Half Flush (Ban Se)</td><td>+2</td><td>One suit + Winds/Dragons.</td></tr>
              <tr><td>Full Flush (Qing Yi Se)</td><td>4</td><td>One suit only (no honors).</td></tr>
              <tr><td>Replacement Win (Hua Shang) / Concealed Zimo</td><td>+1 each</td><td>Bonus for winning off back-wall draw or closed self-draw.</td></tr>
            </tbody>
          </table>
          <p class="small muted" style="margin-top:8px;"><strong>Instant Bites (paid immediately during play):</strong> Cat+Mouse (+20 each), Rooster+Centipede (+20 each), Matching Seat Flower+Season pair (+20 each), All 4 Animals (+40 each), Concealed Kong (+20 each), Open/Added Kong (+10 each).</p>
        </section>

        <section class="rules-section">
          <h3>5. Payout Chart (10-Chip Base · Shooter Pay)</h3>
          <table class="rules-table">
            <thead>
              <tr><th>Tai</th><th>1 Tai</th><th>2 Tai</th><th>3 Tai</th><th>4 Tai</th><th>5 Tai (Limit)</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>On Discard (Shooter pays)</strong></td><td>40</td><td>80</td><td>160</td><td>320</td><td>640</td></tr>
              <tr><td><strong>On Self-Draw (Each pays)</strong></td><td>20</td><td>40</td><td>80</td><td>160</td><td>320</td></tr>
            </tbody>
          </table>
        </section>

        <section class="rules-section">
          <h3>6. All 46 Singapore Tiles</h3>
          <div class="tile-legend" data-demo="legend"></div>
        </section>
      </div>
    </div>
  `;

  const fillRow = (selector, types) => {
    const el = backdrop.querySelector(selector);
    if (!el) return;
    types.forEach((t) => el.appendChild(createTileElement(t, { size: 'sm', showLabel: true })));
  };
  fillRow('[data-demo="chow"]', [11, 12, 13]);
  fillRow('[data-demo="pong"]', [31, 31, 31]);
  fillRow('[data-demo="kong"]', [2, 2, 2, 2]);
  fillRow('[data-demo="pair"]', [27, 27]);

  const fillGroups = (selector, groups, bonus = []) => {
    const el = backdrop.querySelector(selector);
    if (!el) return;
    groups.forEach((grp) => {
      const box = document.createElement('div');
      box.className = 'group-box';
      grp.forEach((t) => box.appendChild(createTileElement(t, { size: 'xs', showLabel: true })));
      el.appendChild(box);
    });
    if (bonus.length > 0) {
      const sep = document.createElement('span');
      sep.className = 'win-bonus-sep';
      sep.textContent = '+';
      el.appendChild(sep);
      const bBox = document.createElement('div');
      bBox.className = 'bonus-tiles-row';
      bonus.forEach((t) => bBox.appendChild(createTileElement(t, { size: 'xs', showLabel: true })));
      el.appendChild(bBox);
    }
  };

  // Valid win: [1D-2D-3D] [4B-5B-6B] [7C-8C-9C] [RD-RD-RD] [5D-5D] + CAT (42)
  fillGroups('[data-demo="win-valid"]', [[0, 1, 2], [12, 13, 14], [24, 25, 26], [31, 31, 31], [4, 4]], [42]);
  // 0-Tai Trap: [1D-2D-3D] [4B-5B-6B] [7C-8C-9C] [2D-2D-2D] [5B-5B] + non-matching F2 (39) for East seat
  fillGroups('[data-demo="win-invalid"]', [[0, 1, 2], [12, 13, 14], [24, 25, 26], [1, 1, 1], [13, 13]], [39]);

  const legend = backdrop.querySelector('[data-demo="legend"]');
  if (legend) {
    const groups = [
      ['Dots (1–9)', SUIT_RANGES.dots],
      ['Bamboo (1–9)', SUIT_RANGES.bamboo],
      ['Characters (1–9)', SUIT_RANGES.chars],
      ['Winds (E/S/W/N)', SUIT_RANGES.wind],
      ['Dragons (R/G/W)', SUIT_RANGES.dragon],
      ['Seasons (1–4)', BONUS_RANGES.season],
      ['Flowers (1–4)', BONUS_RANGES.flower],
      ['Animals (SG)', BONUS_RANGES.animal],
    ];
    for (const [label, [start, end]] of groups) {
      const row = document.createElement('div');
      row.className = 'legend-row';
      row.innerHTML = `<div class="legend-label">${label}</div>`;
      const strip = document.createElement('div');
      strip.className = 'tile-row';
      for (let t = start; t <= end; t++) {
        strip.appendChild(createTileElement(t, { size: 'xs', showLabel: true }));
      }
      row.appendChild(strip);
      legend.appendChild(row);
    }
  }

  const close = () => backdrop.classList.add('hidden');
  const open = () => backdrop.classList.remove('hidden');

  backdrop.querySelector('[data-close-rules]').addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  return { el: backdrop, open, close };
}

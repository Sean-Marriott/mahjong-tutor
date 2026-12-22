import { SUIT_RANGES, BONUS_RANGES, getTileMeta } from '../engine/tiles.js';
import { createTileElement } from './tileRenderer.js';
import { playSound } from './sound.js';

const STORAGE_KEY = 'mahjong_tutor_completed_lessons_sg_v1';

function loadCompleted() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function saveCompleted(set) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    // ignore
  }
}

const LESSONS = [
  {
    id: 'tiles',
    title: 'Meet the 34 Core Tiles',
    subtitle: '3 suits + Winds & Dragons (4 copies of each = 136 core tiles).',
    render(container, ctx) {
      const intro = document.createElement('p');
      intro.innerHTML = 'Singapore Mahjong starts with the <strong>34 core tile types</strong> (4 copies each = 136 tiles), PLUS <strong>12 special bonus tiles</strong> (Flowers, Seasons &amp; Animals) covered in Lesson 2 — <strong>148 tiles total!</strong>';
      container.appendChild(intro);

      const groups = [
        { title: 'Dots (Circles / Tong) — 1 to 9', range: SUIT_RANGES.dots, tip: 'Easiest to read: just count the circles! The 1 Dot is a big wheel medallion.' },
        { title: 'Bamboo (Sticks / Tiao) — 1 to 9', range: SUIT_RANGES.bamboo, tip: 'Count the stalks. Remember the quirk: <strong>1 Bamboo is always drawn as a little bird!</strong>' },
        { title: 'Characters (Wan) — 1 to 9', range: SUIT_RANGES.chars, tip: 'Chinese numeral (1–9) on top, red <strong>萬</strong> on bottom. Toggle Labels ON on the table while learning.' },
        { title: 'Winds — East, South, West, North', range: SUIT_RANGES.wind, tip: 'Winds only form triplets (3 same) or pairs — <strong>never sequences!</strong>' },
        { title: 'Dragons — Red, Green, White', range: SUIT_RANGES.dragon, tip: 'A triplet of any Dragon gives you an instant <strong>+1 Tai</strong>. White Dragon is a blue picture frame.' },
      ];

      groups.forEach((g) => {
        const box = document.createElement('div');
        box.className = 'info-box';
        box.style.marginBottom = '10px';
        box.innerHTML = `<h4>${g.title}</h4><p class="small muted" style="margin:0 0 8px;">${g.tip}</p>`;
        const row = document.createElement('div');
        row.className = 'tile-row';
        for (let t = g.range[0]; t <= g.range[1]; t++) {
          const tileEl = createTileElement(t, { size: 'md', showLabel: true });
          tileEl.title = getTileMeta(t).mnemonic;
          row.appendChild(tileEl);
        }
        box.appendChild(row);
        container.appendChild(box);
      });

      const quiz = createQuizBox({
        heading: 'Quick Check: Spot the Green Dragon',
        prompt: 'Which tile below is the <strong>Green Dragon (發)</strong> — worth +1 Tai as a triplet?',
        renderVisual(el) {
          const row = document.createElement('div');
          row.className = 'tile-row';
          [31, 32, 33, 9].forEach((t) => {
            row.appendChild(createTileElement(t, { size: 'lg', showLabel: false }));
          });
          el.appendChild(row);
        },
        options: [
          { label: '1st tile (中)', correct: false, msg: 'That red 中 is the Red Dragon ("center").' },
          { label: '2nd tile (發)', correct: true, msg: 'Nailed it! 發 ("prosperity") is the Green Dragon.' },
          { label: '3rd tile (blue frame)', correct: false, msg: 'That blue ornate frame is the White Dragon (白).' },
          { label: '4th tile (bird)', correct: false, msg: 'That bird is the 1 Bamboo — classic Mahjong quirk!' },
        ],
        onCorrect: () => ctx.markDone('tiles'),
        soundEnabled: ctx.getSound,
      });
      container.appendChild(quiz);
    },
  },
  {
    id: 'sg-bonus',
    title: 'Singapore Bonus Tiles!',
    subtitle: 'Flowers, Seasons & the 4 Animals — replaced automatically & worth instant Tai!',
    render(container, ctx) {
      const intro = document.createElement('p');
      intro.innerHTML = 'What makes <strong>Singapore Mahjong</strong> famous is its <strong>12 single-copy bonus tiles</strong>. You <strong>never hold them in your hand</strong> — the instant you get one, lay it face-up in front of you and draw a replacement tile from the back of the wall!';
      container.appendChild(intro);

      const sections = [
        {
          title: '4 Seasons (Red Numbers 1–4)',
          range: BONUS_RANGES.season,
          tip: 'Each number matches a seat: <strong>1 = East, 2 = South, 3 = West, 4 = North</strong>. Drawing your seat number gives <strong>+1 Tai</strong>! All 4 Seasons together = <strong>+2 Tai</strong>.',
        },
        {
          title: '4 Flowers (Blue Numbers 1–4)',
          range: BONUS_RANGES.flower,
          tip: 'Same seat matching: <strong>1 = East, 2 = South, 3 = West, 4 = North</strong> (+1 Tai if it matches your seat). Having BOTH your matching Flower &amp; Season (#1+#1, etc.) triggers an <strong>Instant Bite payout!</strong>',
        },
        {
          title: '4 Animals (Singapore Exclusive!)',
          range: BONUS_RANGES.animal,
          tip: 'Every Animal gives <strong>+1 Tai for ANY seat!</strong> Pair a predator with its prey for an <strong>Instant Bite</strong> (everyone pays you on the spot): <strong>Cat ↔ Mouse</strong> and <strong>Rooster ↔ Centipede</strong>!',
        },
      ];

      sections.forEach((s) => {
        const box = document.createElement('div');
        box.className = 'info-box';
        box.style.marginBottom = '10px';
        box.innerHTML = `<h4>${s.title}</h4><p class="small muted" style="margin:0 0 8px;">${s.tip}</p>`;
        const row = document.createElement('div');
        row.className = 'tile-row';
        for (let t = s.range[0]; t <= s.range[1]; t++) {
          const tileEl = createTileElement(t, { size: 'lg', showLabel: true });
          tileEl.title = getTileMeta(t).mnemonic;
          row.appendChild(tileEl);
        }
        box.appendChild(row);
        container.appendChild(box);
      });

      const quiz = createQuizBox({
        heading: 'Quick Check: Singapore Bonus Rules',
        prompt: 'You are sitting in the <strong>East Seat (#1)</strong>. You draw the <strong>Cat</strong> and the <strong>Mouse</strong>. What happens immediately?',
        renderVisual(el) {
          const row = document.createElement('div');
          row.className = 'tile-row';
          [42, 43].forEach((t) => row.appendChild(createTileElement(t, { size: 'lg', showLabel: true })));
          el.appendChild(row);
        },
        options: [
          { label: 'Keep them in my hand as a pair', correct: false, msg: 'Never! Bonus tiles are always laid face-up and replaced from the back of the wall.' },
          { label: 'Put them face-up, replace both, +2 Tai & instant Bite payout!', correct: true, msg: 'Spot on! Each Animal gives +1 Tai (so +2 Tai total!), and Cat bites Mouse for an immediate Bite payout from every other player!' },
          { label: 'Discard them to the river', correct: false, msg: 'Never discard Flowers, Seasons, or Animals!' },
        ],
        onCorrect: () => ctx.markDone('sg-bonus'),
        soundEnabled: ctx.getSound,
      });
      container.appendChild(quiz);
    },
  },
  {
    id: 'anatomy',
    title: 'How to Win: 4 Melds + 1 Pair',
    subtitle: 'Singapore requires 4 melds + 1 pair AND at least 1 Tai!',
    render(container, ctx) {
      const intro = document.createElement('p');
      intro.innerHTML = 'You hold <strong>13 core tiles</strong> between turns and win on your <strong>14th tile</strong>: <strong>4 Melds + 1 Pair</strong>. Two crucial Singapore notes: <strong>(1)</strong> no generic Seven Pairs win in standard Singapore Mahjong, and <strong>(2)</strong> you need <strong>at least 1 Tai</strong> (no 0-Tai "chicken hands"!).';
      container.appendChild(intro);

      const grid = document.createElement('div');
      grid.className = 'lesson-card-grid';
      const cards = [
        { title: 'Chow (Sequence / Run)', tiles: [1, 2, 3], desc: '3 consecutive numbers in the <strong>same suit</strong>. Cannot wrap 9-1-2 and cannot use Winds/Dragons.' },
        { title: 'Pong (Triplet)', tiles: [22, 22, 22], desc: '3 identical tiles — works for ANY suit, Wind, or Dragon.' },
        { title: 'Kong (Quad)', tiles: [31, 31, 31, 31], desc: '4 identical tiles. Counts as 1 meld, pays an instant Kong bonus, and you draw 1 replacement tile from the back of the wall.' },
        { title: 'Pair (Eyes)', tiles: [27, 27], desc: '2 identical tiles. A winning hand needs <strong>exactly one</strong> pair.' },
      ];
      for (const c of cards) {
        const box = document.createElement('div');
        box.className = 'info-box';
        box.innerHTML = `<h4>${c.title}</h4>`;
        const row = document.createElement('div');
        row.className = 'tile-row';
        row.style.marginBottom = '8px';
        c.tiles.forEach((t) => row.appendChild(createTileElement(t, { size: 'sm', showLabel: true })));
        box.appendChild(row);
        const p = document.createElement('p');
        p.className = 'small muted';
        p.style.margin = '0';
        p.innerHTML = c.desc;
        box.appendChild(p);
        grid.appendChild(box);
      }
      container.appendChild(grid);

      const quiz = createQuizBox({
        heading: 'Quick Check: Is This a Valid Meld?',
        prompt: 'Look at <strong>8 Dots, 9 Dots, 1 Dot</strong>. Can those three tiles form a Chow?',
        renderVisual(el) {
          const row = document.createElement('div');
          row.className = 'tile-row';
          [7, 8, 0].forEach((t) => row.appendChild(createTileElement(t, { size: 'md', showLabel: true })));
          el.appendChild(row);
        },
        options: [
          { label: 'Yes — it wraps around', correct: false, msg: 'Nope! Sequences never wrap around from 9 back to 1.' },
          { label: 'No — sequences cannot wrap', correct: true, msg: 'Correct! Chows strictly run from 1-2-3 through 7-8-9 within one suit.' },
        ],
        onCorrect: () => ctx.markDone('anatomy'),
        soundEnabled: ctx.getSound,
      });
      container.appendChild(quiz);
    },
  },
  {
    id: 'turn',
    title: 'Your Turn & Smart Discards',
    subtitle: 'Draw 1, discard 1 — and watch the 15-tile Singapore draw wall reserve.',
    render(container, ctx) {
      const p = document.createElement('p');
      p.innerHTML = 'Play moves counter-clockwise (<strong>You → Right → Across → Left</strong>). On your turn: <strong>(1) Draw 1 tile</strong> (if it\'s a Flower/Season/Animal, lay it face-up and replace from the back!), then <strong>(2) Discard 1 tile</strong>. Play stops when <strong>15 tiles remain</strong> in the wall (Exhaustive Draw).';
      container.appendChild(p);

      const box = document.createElement('div');
      box.className = 'info-box';
      box.innerHTML = `
        <h4>Golden Discard Priority (When Unsure)</h4>
        <ol class="small" style="line-height:1.65; margin:0; padding-left:20px;">
          <li><strong>Lone non-value Winds</strong> — keep your own Seat Wind and Round Wind slightly longer (a triplet gives +1 Tai!).</li>
          <li><strong>Lone 1s and 9s (Terminals)</strong> — can only form sequences on one side.</li>
          <li><strong>Lone 2s and 8s</strong> — narrower than middle tiles.</li>
          <li><strong>Keep middle tiles (3–7), pairs &amp; Dragon pairs!</strong> A Dragon Pong is an instant +1 Tai (satisfies the 1-Tai minimum by itself!).</li>
        </ol>
      `;
      container.appendChild(box);

      const quiz = createQuizBox({
        heading: 'Quick Check: Pick the Best Discard',
        prompt: 'You have 3 Chows and a pair of 5 Bamboo. Now you hold <strong>3 Dots, 4 Dots</strong>, and a lone <strong>North Wind</strong>. Which tile should you discard?',
        renderVisual(el) {
          const wrap = document.createElement('div');
          wrap.className = 'group-chips';
          [[9, 10, 11], [18, 19, 20], [1, 2, 3], [13, 13], [2, 3, 30]].forEach((g) => {
            const gb = document.createElement('div');
            gb.className = 'group-box';
            g.forEach((t) => gb.appendChild(createTileElement(t, { size: 'sm', showLabel: true })));
            wrap.appendChild(gb);
          });
          el.appendChild(wrap);
        },
        options: [
          { label: 'Discard North Wind', correct: true, msg: 'Spot on! Leaves you Ready (Tenpai) waiting on 2 Dots OR 5 Dots — 8 possible winning tiles!' },
          { label: 'Discard 3 Dots', correct: false, msg: 'That breaks your two-sided 3-4 wait and traps you waiting on a lonely North Wind.' },
          { label: 'Discard 5 Bamboo', correct: false, msg: 'Breaking your only pair leaves you farther from winning!' },
        ],
        onCorrect: () => ctx.markDone('turn'),
        soundEnabled: ctx.getSound,
      });
      container.appendChild(quiz);
    },
  },
  {
    id: 'claims',
    title: 'Claiming Discards & Priority',
    subtitle: 'Chow, Pong, Kong, Win — plus Singapore’s Sacred Discard rule.',
    render(container, ctx) {
      const p = document.createElement('p');
      p.innerHTML = 'Whenever another player discards a tile, you can claim it immediately — <strong>unless it\'s a Chow</strong> (left player only!).';
      container.appendChild(p);

      const bar = document.createElement('div');
      bar.className = 'priority-bar';
      bar.innerHTML = `
        <div class="priority-pill priority-pill--1">1. WIN (Hu) — anyone</div>
        <span class="priority-arrow">&gt;</span>
        <div class="priority-pill priority-pill--2">2. PONG / KONG — anyone</div>
        <span class="priority-arrow">&gt;</span>
        <div class="priority-pill priority-pill--3">3. CHOW — LEFT player only</div>
      `;
      container.appendChild(bar);

      const tip = document.createElement('div');
      tip.className = 'info-box';
      tip.innerHTML = `
        <h4>Important Singapore Table Etiquette</h4>
        <ul class="small" style="line-height:1.6; margin:0; padding-left:18px;">
          <li><strong>Sacred Discard ("Guo Shui"):</strong> If you pass on a winning tile someone discards, you may <em>not</em> claim a winning tile from anyone else until after you draw again on your next turn!</li>
          <li><strong>Shooter Pay:</strong> In Singapore Mahjong, the player who discards your winning tile pays the <em>entire</em> payout alone — watch your opponents' exposed melds!</li>
          <li><strong>Always check your Tai before calling Hu!</strong> Calling a 0-Tai win ("Zha Hu") carries a penalty at real tables.</li>
        </ul>
      `;
      container.appendChild(tip);

      const quiz = createQuizBox({
        heading: 'Quick Check: Who Wins the Tile?',
        prompt: 'The player <strong>across from you</strong> discards a <strong>5 Bamboo</strong>. You need it for a Chow; the player on your right wants it for a Pong. Who gets it?',
        renderVisual(el) {
          const row = document.createElement('div');
          row.className = 'tile-row';
          row.appendChild(createTileElement(13, { size: 'lg', showLabel: true }));
          el.appendChild(row);
        },
        options: [
          { label: 'You (Chow)', correct: false, msg: 'Double miss! You can only Chow from your LEFT, AND Pong beats Chow.' },
          { label: 'Right player (Pong)', correct: true, msg: 'Correct! Pong always outranks Chow, and Chows only come from your left.' },
        ],
        onCorrect: () => ctx.markDone('claims'),
        soundEnabled: ctx.getSound,
      });
      container.appendChild(quiz);
    },
  },
  {
    id: 'waits',
    title: 'Ready Hands (Tenpai) & Waits',
    subtitle: 'Spot your winning tiles fast so you never accidentally pass a win!',
    render(container, ctx) {
      const p = document.createElement('p');
      p.innerHTML = 'When your 13-tile hand needs just <strong>one more tile</strong> to win, you are <strong>Ready (Tenpai)</strong>. Recognizing the 4 classic wait shapes lets you play confidently at full speed.';
      container.appendChild(p);

      const grid = document.createElement('div');
      grid.className = 'lesson-card-grid';
      const shapes = [
        { name: 'Two-Sided Wait (Best!)', held: [3, 4], wait: [2, 5], note: '4-5 Dots wins on EITHER 3 or 6 Dots (up to 8 live tiles!).' },
        { name: 'Dual-Pair Wait', held: [14, 14, 27, 27], wait: [14, 27], note: 'Two pairs: win by turning either into a Pong (up to 4 live tiles).' },
        { name: 'Middle / Gap Wait', held: [11, 13], wait: [12], note: '3-5 Bamboo needs the exact middle 4 Bamboo.' },
        { name: 'Edge Wait', held: [18, 19], wait: [20], note: '1-2 Char can only take 3 Char (or 8-9 can only take 7).' },
      ];
      for (const s of shapes) {
        const box = document.createElement('div');
        box.className = 'info-box';
        box.innerHTML = `<h4>${s.name}</h4>`;
        const row = document.createElement('div');
        row.className = 'tile-row';
        row.style.marginBottom = '6px';
        s.held.forEach((t) => row.appendChild(createTileElement(t, { size: 'sm', showLabel: true })));
        const arrow = document.createElement('span');
        arrow.textContent = '→';
        arrow.style.cssText = 'margin:0 4px; color:var(--gold-bright); font-weight:800;';
        row.appendChild(arrow);
        s.wait.forEach((t) => row.appendChild(createTileElement(t, { size: 'sm', showLabel: true, isClaimed: true })));
        box.appendChild(row);
        const note = document.createElement('p');
        note.className = 'small muted';
        note.style.margin = '0';
        note.innerHTML = s.note;
        box.appendChild(note);
        grid.appendChild(box);
      }
      container.appendChild(grid);

      const quiz = createQuizBox({
        heading: 'Quick Check: Spot the Winning Tile',
        prompt: 'You have 3 complete melds + a pair of Red Dragons. Your last two tiles are <strong>6 Characters and 7 Characters</strong>. Which tiles win?',
        renderVisual(el) {
          const row = document.createElement('div');
          row.className = 'tile-row';
          [23, 24].forEach((t) => row.appendChild(createTileElement(t, { size: 'lg', showLabel: true })));
          el.appendChild(row);
        },
        options: [
          { label: '5 Char OR 8 Char', correct: true, msg: 'Yes! Classic two-sided wait — either 5-6-7 or 6-7-8 completes your final meld!' },
          { label: 'Only 8 Char', correct: false, msg: 'Don\'t forget the lower side! 5-6-7 also works.' },
          { label: '6 Char or 7 Char', correct: false, msg: 'You already have a pair, so you need a sequence.' },
        ],
        onCorrect: () => ctx.markDone('waits'),
        soundEnabled: ctx.getSound,
      });
      container.appendChild(quiz);
    },
  },
  {
    id: 'scoring',
    title: 'Singapore Tai Scoring (1–5 Tai)',
    subtitle: 'Everything you need to know to play Singapore Mahjong tomorrow!',
    render(container, ctx) {
      const p = document.createElement('p');
      p.innerHTML = 'Singapore Mahjong counts <strong>Tai (台)</strong> — typically <strong>1 Tai minimum</strong> to win and <strong>5 Tai maximum (Limit / Man Guan)</strong>. Every extra Tai doubles the payout! Use the live <strong>Singapore Tai Tracker</strong> inside our game view to practice spotting Tai instantly.';
      container.appendChild(p);

      const box = document.createElement('div');
      box.className = 'info-box';
      box.innerHTML = `
        <table class="rules-table">
          <thead><tr><th>Singapore Pattern</th><th>Tai</th><th>Beginner Tip</th></tr></thead>
          <tbody>
            <tr><td><strong>Animal Tile (Cat/Mouse/Rooster/Centipede)</strong></td><td>+1 each</td><td>Automatic Tai for ANY seat!</td></tr>
            <tr><td><strong>Seat Flower / Seat Season (#1=E, #2=S, #3=W, #4=N)</strong></td><td>+1 each</td><td>Your seat number = free Tai!</td></tr>
            <tr><td><strong>Complete 4 Seasons OR 4 Flowers</strong></td><td>+2</td><td>Replaces single seat bonus.</td></tr>
            <tr><td><strong>Dragon / Seat Wind / Round Wind Pong</strong></td><td>+1 each</td><td>Keep these pairs — easy 1+ Tai!</td></tr>
            <tr><td><strong>No Flowers &amp; No Animals (Wu Hua 無花)</strong></td><td>+1</td><td>Instant Tai if you stay flower-free.</td></tr>
            <tr><td><strong>Flower Ping Hu (4 Chows + non-value pair, w/ bonus)</strong></td><td>+1</td><td>Easy beginner winning hand!</td></tr>
            <tr><td><strong>All Pongs (Peng Peng Hu)</strong></td><td>+2</td><td>Claim Pongs on every pair you see.</td></tr>
            <tr><td><strong>Half Flush (Ban Se)</strong></td><td>+2</td><td>One numbered suit + Winds/Dragons.</td></tr>
            <tr><td><strong>Pure Ping Hu (4 Chows, NO bonus tiles)</strong></td><td><strong>4 Tai</strong></td><td>Huge hand! (Does not stack extra Wu Hua.)</td></tr>
            <tr><td><strong>Full Flush (Qing Yi Se)</strong></td><td><strong>4 Tai</strong></td><td>One suit only — zero honors!</td></tr>
            <tr><td><strong>Replacement Win (Hua Shang) / Closed Zimo</strong></td><td>+1 each</td><td>Bonus for winning off a replacement or closed self-draw.</td></tr>
          </tbody>
        </table>
      `;
      container.appendChild(box);

      const checkBox = document.createElement('div');
      checkBox.className = 'info-box';
      checkBox.style.marginTop = '12px';
      checkBox.innerHTML = `
        <h4>Quick Check Before Sitting Down Tomorrow</h4>
        <ul class="small" style="line-height:1.65; margin:0; padding-left:18px;">
          <li>Ask what <strong>minimum/maximum Tai</strong> your table uses (most casual games use <strong>1–5 Tai</strong>).</li>
          <li>Ask whether <strong>Shooter Pay</strong> is on (almost always yes in Singapore!).</li>
          <li>Ask if <strong>7 Pairs</strong> or <strong>Fei (Joker)</strong> are used (standard Singapore plays without them).</li>
        </ul>
      `;
      container.appendChild(checkBox);

      const ctaWrap = document.createElement('div');
      ctaWrap.className = 'quiz-box';
      ctaWrap.innerHTML = `
        <h4>Ready to Practice Singapore Mahjong!</h4>
        <p class="small muted" style="margin:0 0 12px;">Jump into a guided 148-tile Singapore table with automatic Flower/Animal replacement, live Tai tracking, and Tutor coaching.</p>
      `;
      const btn = document.createElement('button');
      btn.className = 'btn btn--primary btn--lg';
      btn.textContent = 'Play Singapore Mahjong Now →';
      btn.addEventListener('click', () => {
        ctx.markDone('scoring');
        ctx.goToPlay();
      });
      ctaWrap.appendChild(btn);
      container.appendChild(ctaWrap);
    },
  },
];

function createQuizBox({ heading, prompt, renderVisual, options, onCorrect, soundEnabled }) {
  const box = document.createElement('div');
  box.className = 'quiz-box';
  box.innerHTML = `<h4>${heading}</h4><p style="margin:0 0 10px; font-size:0.93rem;">${prompt}</p>`;
  const vis = document.createElement('div');
  vis.style.marginBottom = '6px';
  renderVisual(vis);
  box.appendChild(vis);

  const choices = document.createElement('div');
  choices.className = 'quiz-choices';
  const feedback = document.createElement('div');
  feedback.className = 'quiz-feedback hidden';

  options.forEach((opt) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = opt.label;
    b.addEventListener('click', () => {
      feedback.classList.remove('hidden', 'quiz-feedback--ok', 'quiz-feedback--bad');
      if (opt.correct) {
        feedback.classList.add('quiz-feedback--ok');
        feedback.innerHTML = `<strong>✓ Nice!</strong> ${opt.msg}`;
        playSound('correct', soundEnabled());
        onCorrect();
      } else {
        feedback.classList.add('quiz-feedback--bad');
        feedback.innerHTML = `<strong>Try again:</strong> ${opt.msg}`;
        playSound('wrong', soundEnabled());
      }
    });
    choices.appendChild(b);
  });

  box.appendChild(choices);
  box.appendChild(feedback);
  return box;
}

export function createLearnView({ onGoToPlay, getSoundEnabled }) {
  const root = document.createElement('div');
  root.className = 'learn-layout';

  const completed = loadCompleted();
  let activeIndex = 0;

  const nav = document.createElement('aside');
  nav.className = 'lesson-nav';
  const content = document.createElement('article');
  content.className = 'lesson-content';

  root.appendChild(nav);
  root.appendChild(content);

  function renderNav() {
    const pct = Math.round((completed.size / LESSONS.length) * 100);
    nav.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong style="font-size:0.9rem;">Singapore Crash Course</strong>
        <span class="small muted">${completed.size}/${LESSONS.length} done</span>
      </div>
      <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
    `;
    LESSONS.forEach((lesson, idx) => {
      const done = completed.has(lesson.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lesson-nav-btn ${idx === activeIndex ? 'is-active' : ''} ${done ? 'is-done' : ''}`;
      btn.innerHTML = `
        <span class="lesson-num">${done ? '✓' : idx + 1}</span>
        <div>
          <div style="font-weight:700; font-size:0.87rem;">${lesson.title}</div>
          <div class="muted" style="font-size:0.74rem; line-height:1.25;">${done ? 'Completed' : '2 min lesson'}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        activeIndex = idx;
        render();
      });
      nav.appendChild(btn);
    });
  }

  function renderContent() {
    const lesson = LESSONS[activeIndex];
    content.innerHTML = `
      <div class="small" style="color:var(--gold-bright); font-weight:700; text-transform:uppercase; letter-spacing:0.05em;">
        Lesson ${activeIndex + 1} of ${LESSONS.length}
      </div>
      <h2>${lesson.title}</h2>
      <p class="muted" style="margin-top:0;">${lesson.subtitle}</p>
    `;

    lesson.render(content, {
      markDone(id) {
        completed.add(id);
        saveCompleted(completed);
        renderNav();
      },
      goToPlay: onGoToPlay,
      getSound: getSoundEnabled,
    });

    const footer = document.createElement('div');
    footer.className = 'lesson-footer';

    const prevBtn = document.createElement('button');
    prevBtn.className = 'btn';
    prevBtn.textContent = '← Previous';
    prevBtn.disabled = activeIndex === 0;
    prevBtn.addEventListener('click', () => {
      if (activeIndex > 0) {
        activeIndex--;
        render();
      }
    });

    const nextBtn = document.createElement('button');
    nextBtn.className = 'btn btn--primary';
    if (activeIndex < LESSONS.length - 1) {
      nextBtn.textContent = 'Next Lesson →';
      nextBtn.addEventListener('click', () => {
        completed.add(lesson.id);
        saveCompleted(completed);
        activeIndex++;
        render();
      });
    } else {
      nextBtn.textContent = 'Play Singapore Mahjong →';
      nextBtn.addEventListener('click', () => {
        completed.add(lesson.id);
        saveCompleted(completed);
        onGoToPlay();
      });
    }

    footer.appendChild(prevBtn);
    footer.appendChild(nextBtn);
    content.appendChild(footer);
  }

  function render() {
    renderNav();
    renderContent();
  }

  render();
  return { el: root, refresh: render };
}

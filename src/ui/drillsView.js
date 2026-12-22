import { SUIT_RANGES, formatTileName } from '../engine/tiles.js';
import {
  generateTileFlashcard,
  generateWaitQuiz,
  generateDiscardQuiz,
} from '../engine/tutor.js';
import { createTileElement } from './tileRenderer.js';
import { playSound } from './sound.js';

export function createDrillsView({ getSoundEnabled, getBeginnerLabels }) {
  const root = document.createElement('div');

  let activeDrill = 'flashcards'; // 'flashcards' | 'waits' | 'discards'
  let includeSingaporeBonus = true;
  const stats = {
    flashcards: { right: 0, total: 0, streak: 0 },
    waits: { right: 0, total: 0, streak: 0 },
    discards: { right: 0, total: 0, streak: 0 },
  };

  let currentFlash = generateTileFlashcard(Math.random, { includeSingaporeBonus });
  let currentWait = generateWaitQuiz();
  let selectedWaits = new Set();
  let currentDiscard = generateDiscardQuiz();
  let answered = false;

  const header = document.createElement('div');
  header.className = 'drills-header';
  const stage = document.createElement('div');
  stage.className = 'drill-stage';
  root.appendChild(header);
  root.appendChild(stage);

  function renderHeader() {
    const s = stats[activeDrill];
    const pct = s.total > 0 ? Math.round((s.right / s.total) * 100) : 0;
    header.innerHTML = `
      <div class="drill-tabs">
        <button class="btn ${activeDrill === 'flashcards' ? 'btn--primary' : ''}" data-drill="flashcards">1. Tile Flashcards</button>
        <button class="btn ${activeDrill === 'waits' ? 'btn--primary' : ''}" data-drill="waits">2. Find the Winning Tile</button>
        <button class="btn ${activeDrill === 'discards' ? 'btn--primary' : ''}" data-drill="discards">3. Best Discard Trainer</button>
      </div>
      <div class="drill-stats">
        <span>Score: <strong>${s.right}/${s.total}</strong> (${pct}%)</span>
        <span>Streak: <strong>${s.streak}</strong></span>
      </div>
    `;
    header.querySelectorAll('[data-drill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDrill = btn.dataset.drill;
        answered = false;
        render();
      });
    });
  }

  function recordResult(key, isCorrect) {
    const s = stats[key];
    s.total++;
    if (isCorrect) {
      s.right++;
      s.streak++;
      playSound('correct', getSoundEnabled());
    } else {
      s.streak = 0;
      playSound('wrong', getSoundEnabled());
    }
    renderHeader();
  }

  function renderFlashcards() {
    stage.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
        <div>
          <h3 style="margin:0 0 4px;">Name That Tile (Labels Hidden!)</h3>
          <p class="muted small" style="margin:0;">Practice reading real tiles quickly without beginner codes — including Singapore Flowers, Seasons &amp; Animals!</p>
        </div>
        <button type="button" class="btn btn--sm btn--toggle ${includeSingaporeBonus ? 'is-on' : ''}" id="btn-sg-bonus">
          Singapore Bonus Tiles: ${includeSingaporeBonus ? 'ON' : 'OFF'}
        </button>
      </div>
      <div style="display:flex; justify-content:center; margin:16px 0;" id="flash-tile"></div>
      <div class="quiz-choices" style="justify-content:center;" id="flash-choices"></div>
      <div id="flash-feedback" class="quiz-feedback hidden"></div>
      <div style="margin-top:16px; display:flex; justify-content:center;">
        <button class="btn btn--primary hidden" id="flash-next">Next Tile →</button>
      </div>
    `;

    stage.querySelector('#btn-sg-bonus').addEventListener('click', () => {
      includeSingaporeBonus = !includeSingaporeBonus;
      currentFlash = generateTileFlashcard(Math.random, { includeSingaporeBonus });
      answered = false;
      render();
    });

    stage.querySelector('#flash-tile').appendChild(
      createTileElement(currentFlash.tileType, { size: 'lg', showLabel: false })
    );

    const choicesEl = stage.querySelector('#flash-choices');
    const feedback = stage.querySelector('#flash-feedback');
    const nextBtn = stage.querySelector('#flash-next');

    currentFlash.choices.forEach((choice) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn';
      btn.textContent = choice.fullName;
      btn.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        const ok = choice.type === currentFlash.answer.type;
        recordResult('flashcards', ok);
        feedback.classList.remove('hidden', 'quiz-feedback--ok', 'quiz-feedback--bad');
        feedback.classList.add(ok ? 'quiz-feedback--ok' : 'quiz-feedback--bad');
        feedback.innerHTML = ok
          ? `<strong>✓ ${currentFlash.answer.fullName}!</strong> ${currentFlash.tip}`
          : `<strong>That's ${currentFlash.answer.fullName}.</strong> ${currentFlash.tip}`;
        choicesEl.querySelectorAll('button').forEach((b) => {
          b.disabled = true;
          if (b.textContent === currentFlash.answer.fullName) b.classList.add('btn--emerald');
        });
        nextBtn.classList.remove('hidden');
      });
      choicesEl.appendChild(btn);
    });

    nextBtn.addEventListener('click', () => {
      currentFlash = generateTileFlashcard(Math.random, { includeSingaporeBonus });
      answered = false;
      render();
    });
  }

  function renderWaitQuiz() {
    stage.innerHTML = `
      <h3 style="margin:0 0 4px;">Find the Winning Tile (Tenpai Wait)</h3>
      <p class="muted small" style="margin:0 0 12px;">This 13-tile hand is <strong>1 tile away from winning</strong>. Click ALL tile types below that complete the winning hand, then press Check.</p>
      <div class="tile-row" id="wait-hand" style="margin-bottom:14px;"></div>
      <div class="picker-grid" id="wait-picker"></div>
      <div style="margin-top:14px; display:flex; gap:10px; align-items:center;">
        <button class="btn btn--primary" id="wait-check">Check Answer</button>
        <button class="btn" id="wait-clear">Clear Selection</button>
        <button class="btn btn--emerald hidden" id="wait-next">Next Hand →</button>
      </div>
      <div id="wait-feedback" class="quiz-feedback hidden"></div>
    `;

    const handEl = stage.querySelector('#wait-hand');
    currentWait.hand.forEach((tile) => {
      handEl.appendChild(
        createTileElement(tile, { size: 'md', showLabel: getBeginnerLabels() })
      );
    });

    const picker = stage.querySelector('#wait-picker');
    const groups = [
      ['Dots', SUIT_RANGES.dots],
      ['Bamboo', SUIT_RANGES.bamboo],
      ['Chars', SUIT_RANGES.chars],
      ['Honors', [27, 33]],
    ];

    const tileButtons = new Map();
    for (const [label, [start, end]] of groups) {
      const row = document.createElement('div');
      row.className = 'picker-row';
      row.innerHTML = `<div class="picker-label">${label}</div>`;
      for (let t = start; t <= end; t++) {
        const b = createTileElement(t, {
          size: 'sm',
          showLabel: true,
          selectable: true,
          selected: selectedWaits.has(t),
        });
        b.addEventListener('click', () => {
          if (answered) return;
          if (selectedWaits.has(t)) selectedWaits.delete(t);
          else selectedWaits.add(t);
          b.classList.toggle('mj-tile--selected', selectedWaits.has(t));
          playSound('clack', getSoundEnabled());
        });
        tileButtons.set(t, b);
        row.appendChild(b);
      }
      picker.appendChild(row);
    }

    const feedback = stage.querySelector('#wait-feedback');
    const checkBtn = stage.querySelector('#wait-check');
    const nextBtn = stage.querySelector('#wait-next');

    stage.querySelector('#wait-clear').addEventListener('click', () => {
      if (answered) return;
      selectedWaits.clear();
      tileButtons.forEach((el) => el.classList.remove('mj-tile--selected'));
    });

    checkBtn.addEventListener('click', () => {
      if (answered) return;
      answered = true;
      const expected = [...currentWait.waits].sort((a, b) => a - b);
      const picked = [...selectedWaits].sort((a, b) => a - b);
      const exact = expected.length === picked.length && expected.every((v, i) => v === picked[i]);
      recordResult('waits', exact);

      tileButtons.forEach((el, t) => {
        if (expected.includes(t)) el.classList.add('mj-tile--tutor-best');
      });

      feedback.classList.remove('hidden', 'quiz-feedback--ok', 'quiz-feedback--bad');
      feedback.classList.add(exact ? 'quiz-feedback--ok' : 'quiz-feedback--bad');
      const answerNames = expected.map(formatTileName).join(', ');
      feedback.innerHTML = exact
        ? `<strong>✓ Exact match!</strong> ${currentWait.explanation}`
        : `<strong>Winning tile${expected.length > 1 ? 's' : ''}: ${answerNames}.</strong> ${currentWait.explanation}`;

      checkBtn.disabled = true;
      nextBtn.classList.remove('hidden');
    });

    nextBtn.addEventListener('click', () => {
      currentWait = generateWaitQuiz();
      selectedWaits.clear();
      answered = false;
      render();
    });
  }

  function renderDiscardQuiz() {
    stage.innerHTML = `
      <h3 style="margin:0 0 4px;">Best Discard Trainer</h3>
      <p class="muted small" style="margin:0 0 12px;">Click the tile you would discard from this 14-tile hand to maximize your winning chances (tile efficiency / ukeire).</p>
      <div class="tile-row" id="discard-hand" style="margin-bottom:14px;"></div>
      <div id="discard-feedback" class="quiz-feedback hidden"></div>
      <div style="margin-top:14px;">
        <button class="btn btn--primary hidden" id="discard-next">Next Hand →</button>
      </div>
    `;

    const handEl = stage.querySelector('#discard-hand');
    const feedback = stage.querySelector('#discard-feedback');
    const nextBtn = stage.querySelector('#discard-next');

    currentDiscard.hand.forEach((tile) => {
      const btn = createTileElement(tile, {
        size: 'md',
        showLabel: getBeginnerLabels(),
        selectable: true,
      });
      btn.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        const evalRes = currentDiscard.evalResult;
        const pickedOpt = evalRes.recommendations.find((r) => r.type === tile.type);
        const bestOpt = evalRes.bestOption;
        const isBest = currentDiscard.bestTypes.includes(tile.type);
        recordResult('discards', isBest);

        handEl.querySelectorAll('.mj-tile').forEach((el) => {
          const t = Number(el.dataset.tileType);
          if (currentDiscard.bestTypes.includes(t)) el.classList.add('mj-tile--tutor-best');
        });
        btn.classList.add('mj-tile--selected');

        feedback.classList.remove('hidden', 'quiz-feedback--ok', 'quiz-feedback--bad');
        feedback.classList.add(isBest ? 'quiz-feedback--ok' : 'quiz-feedback--bad');
        feedback.innerHTML = isBest
          ? `<strong>✓ Optimal discard (${pickedOpt.name})!</strong> ${bestOpt.reason}`
          : `<strong>Good try!</strong> You picked <strong>${pickedOpt.name}</strong> (${pickedOpt.ukeire} live draws, shanten ${pickedOpt.shanten}). Tutor recommends <strong>${bestOpt.name}</strong> (${bestOpt.ukeire} live draws, shanten ${bestOpt.shanten}). ${bestOpt.reason}`;
        nextBtn.classList.remove('hidden');
      });
      handEl.appendChild(btn);
    });

    nextBtn.addEventListener('click', () => {
      currentDiscard = generateDiscardQuiz();
      answered = false;
      render();
    });
  }

  function render() {
    renderHeader();
    if (activeDrill === 'flashcards') renderFlashcards();
    else if (activeDrill === 'waits') renderWaitQuiz();
    else renderDiscardQuiz();
  }

  render();
  return { el: root, refresh: render };
}

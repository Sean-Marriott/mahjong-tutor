import { formatTileName, formatShortName } from '../engine/tiles.js';
import { MOVE_GRADES, GRADE_ORDER } from '../engine/gameReview.js';
import { createTileElement } from './tileRenderer.js';

const STORAGE_KEY = 'mahjong_tutor_game_reviews_v1';
const MAX_SAVED_REVIEWS = 10;

function loadSavedReviews() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveReviews(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SAVED_REVIEWS)));
  } catch {
    // ignore storage quota errors
  }
}

function describeShantenShort(s) {
  if (s <= -1) return 'Win!';
  if (s === 0) return 'Ready';
  return `${s} away`;
}

function formatClaimName(action, option) {
  if (action === 'win') return 'WIN (Hu)';
  if (action === 'kong') return 'Kong';
  if (action === 'pong') return 'Pong';
  if (action === 'chow' && Array.isArray(option)) return `Chow ${option.map(formatShortName).join('-')}`;
  return 'Pass';
}

function buildProgressChartSVG(points, activeIndex) {
  const W = 540;
  const H = 128;
  const padL = 42;
  const padR = 16;
  const padT = 14;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  // Map shanten -1 (Win) -> top, 5 (5 away) -> bottom
  const maxS = 5;
  const minS = -1;
  const yForShanten = (s) => {
    const clamped = Math.max(minS, Math.min(maxS, s));
    return padT + ((clamped - minS) / (maxS - minS)) * plotH;
  };
  const xForIndex = (idx) => {
    if (points.length <= 1) return padL + plotW / 2;
    return padL + (idx / (points.length - 1)) * plotW;
  };

  // Grid lines for Win (-1), Ready (0), 2 away, 4 away
  const gridLevels = [
    { s: -1, label: 'Win' },
    { s: 0, label: 'Ready' },
    { s: 2, label: '2' },
    { s: 4, label: '4' },
  ];
  const gridHtml = gridLevels
    .map(({ s, label }) => {
      const y = yForShanten(s).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="${s === 0 ? '4 3' : 'none'}" />
        <text x="${padL - 8}" y="${(Number(y) + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="${s === 0 ? '#7df2b8' : '#8ea1ae'}">${label}</text>
      `;
    })
    .join('');

  const lineCoords = points.map((p, i) => `${xForIndex(i).toFixed(1)},${yForShanten(p.shanten).toFixed(1)}`);
  const areaPath =
    points.length > 0
      ? `M ${xForIndex(0).toFixed(1)},${(padT + plotH).toFixed(1)} L ${lineCoords.join(' L ')} L ${xForIndex(points.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';
  const linePath = points.length > 1 ? `M ${lineCoords.join(' L ')}` : '';

  const activeX = xForIndex(activeIndex).toFixed(1);
  const activeLine =
    points.length > 0
      ? `<line x1="${activeX}" y1="${padT}" x2="${activeX}" y2="${padT + plotH}" stroke="rgba(242,202,116,0.65)" stroke-width="1.5" stroke-dasharray="3 2" />`
      : '';

  const dotsHtml = points
    .map((p, i) => {
      const cx = xForIndex(i).toFixed(1);
      const cy = yForShanten(p.shanten).toFixed(1);
      const grade = MOVE_GRADES[p.grade] || MOVE_GRADES.good;
      const isActive = i === activeIndex;
      const r = isActive ? 6.5 : 4.2;
      return `
        <g class="chart-node" data-chart-idx="${i}" style="cursor:pointer;">
          <circle cx="${cx}" cy="${cy}" r="11" fill="transparent" />
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="${grade.color}" stroke="${isActive ? '#fff' : '#0f171c'}" stroke-width="${isActive ? 2.2 : 1.4}" />
          <title>Move #${p.moveNumber}: ${p.label} (${grade.label} · ${describeShantenShort(p.shanten)})</title>
        </g>
      `;
    })
    .join('');

  return `
    <svg class="review-chart-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" role="img" aria-label="Hand progress chart">
      <defs>
        <linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2ecc71" stop-opacity="0.32" />
          <stop offset="100%" stop-color="#2ecc71" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${gridHtml}
      ${areaPath ? `<path d="${areaPath}" fill="url(#revAreaGrad)" />` : ''}
      ${linePath ? `<path d="${linePath}" fill="none" stroke="#58d68d" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />` : ''}
      ${activeLine}
      ${dotsHtml}
    </svg>
  `;
}

export function createReviewView({ getBeginnerLabels, onGoToPlay }) {
  const root = document.createElement('div');
  let savedReviews = loadSavedReviews();
  let activeReview = savedReviews[0] || null;
  let activeMoveIndex = 0;
  let liveReviewProvider = null;

  function setLiveReviewProvider(fn) {
    liveReviewProvider = fn;
  }

  function addReview(review) {
    if (!review || !Array.isArray(review.moves) || review.moves.length === 0) return;
    // Avoid duplicating exact same review ID
    savedReviews = [review, ...savedReviews.filter((r) => r.id !== review.id)].slice(0, MAX_SAVED_REVIEWS);
    saveReviews(savedReviews);
  }

  function openReview(review) {
    if (!review) return;
    activeReview = review;
    if (review.outcome && review.outcome.status !== 'in_progress') {
      addReview(review);
    }
    // Start directly at the biggest miss if there is one, otherwise move 0
    activeMoveIndex =
      review.biggestMiss && typeof review.biggestMiss.moveIndex === 'number'
        ? review.biggestMiss.moveIndex
        : 0;
    render();
  }

  function jumpToMove(idx) {
    if (!activeReview || activeReview.moves.length === 0) return;
    activeMoveIndex = Math.max(0, Math.min(activeReview.moves.length - 1, idx));
    render();
  }

  function jumpToNextKeyMoment() {
    if (!activeReview || !activeReview.keyMoments || activeReview.keyMoments.length === 0) return;
    const next = activeReview.keyMoments.find((i) => i > activeMoveIndex);
    jumpToMove(next !== undefined ? next : activeReview.keyMoments[0]);
  }

  function renderEmptyState() {
    const live = liveReviewProvider ? liveReviewProvider() : null;
    const hasLiveMoves = live && live.moves && live.moves.length > 0;
    root.innerHTML = `
      <div class="mp-card" style="max-width:680px; margin:24px auto; text-align:center; padding:32px;">
        <div style="font-size:2.2rem; margin-bottom:8px;">📊</div>
        <h2 style="margin:0 0 8px;">Game Review</h2>
        <p class="muted" style="margin:0 0 18px; line-height:1.5;">
          Finish a hand in <strong>Play vs AI</strong> or <strong>Multiplayer</strong> to get a Chess.com-style breakdown with your <strong>Accuracy %</strong>, move grades (<strong>★ Best</strong>, <strong>?! Inaccuracy</strong>, <strong>? Mistake</strong>, <strong>?? Blunder</strong>), progress chart, and Coach explanations!
        </p>
        <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap;">
          ${hasLiveMoves ? `<button type="button" class="btn btn--emerald" id="rev-open-live">Review Current Hand (${live.moves.length} moves)</button>` : ''}
          <button type="button" class="btn btn--primary" id="rev-go-play">Play a Hand →</button>
        </div>
      </div>
    `;
    root.querySelector('#rev-go-play').addEventListener('click', () => onGoToPlay && onGoToPlay());
    const liveBtn = root.querySelector('#rev-open-live');
    if (liveBtn) {
      liveBtn.addEventListener('click', () => openReview(live));
    }
  }

  function renderTileSnapshot(move) {
    const wrap = document.createElement('div');
    wrap.className = 'review-board';
    const labelsOn = getBeginnerLabels();
    const grade = MOVE_GRADES[move.grade] || MOVE_GRADES.good;

    if (move.kind === 'claim' && move.discardTile) {
      const claimRow = document.createElement('div');
      claimRow.className = 'review-claim-banner';
      claimRow.innerHTML = `<span>${move.fromPlayerName || 'Opponent'} discarded:</span>`;
      claimRow.appendChild(createTileElement(move.discardTile, { size: 'sm', showLabel: labelsOn, isClaimed: true }));
      const actionTag = document.createElement('span');
      actionTag.className = 'small muted';
      actionTag.innerHTML = `You chose: <strong>${formatClaimName(move.chosenAction, move.chosenOption)}</strong> · Tutor: <strong>${formatClaimName(move.recommendedAction, move.recommendedOption)}</strong>`;
      claimRow.appendChild(actionTag);
      wrap.appendChild(claimRow);
    }

    const handRow = document.createElement('div');
    handRow.className = 'review-hand-row';

    const drawnId = move.drawnTileId ?? null;
    const rawHand = Array.isArray(move.hand) ? move.hand.slice() : [];
    const drawn = drawnId !== null ? rawHand.find((t) => t.id === drawnId) : null;
    const rest = rawHand.filter((t) => t.id !== drawnId).sort((a, b) => a.type - b.type || a.id - b.id);
    const displayHand = drawn ? [...rest, drawn] : rest;

    let markedBest = false;
    displayHand.forEach((tile) => {
      const isChosen =
        (move.kind === 'discard' || move.kind === 'self_win') && tile.id === move.chosenTileId;
      const isBestTile =
        move.kind === 'discard' &&
        move.bestType !== undefined &&
        tile.type === move.bestType &&
        !markedBest;
      if (isBestTile) markedBest = true;

      const slot = document.createElement('div');
      slot.className = `review-tile-slot ${isChosen ? 'is-chosen' : ''} ${isBestTile ? 'is-best' : ''}`;

      if (isChosen && isBestTile) {
        slot.innerHTML += `<span class="mj-tile-review-tag" style="background:${grade.color}; color:#0c1710;">★ YOU</span>`;
      } else if (isChosen) {
        slot.innerHTML += `<span class="mj-tile-review-tag" style="background:${grade.color}; color:#0f1419;">${grade.symbol} YOU</span>`;
      } else if (isBestTile) {
        slot.innerHTML += `<span class="mj-tile-review-tag mj-tile-review-tag--best">★ BEST</span>`;
      }

      slot.appendChild(
        createTileElement(tile, {
          size: 'md',
          showLabel: labelsOn,
          isTutorBest: isBestTile && !isChosen,
        })
      );
      handRow.appendChild(slot);
    });
    wrap.appendChild(handRow);

    if ((move.openMelds && move.openMelds.length > 0) || (move.bonusTiles && move.bonusTiles.length > 0)) {
      const extras = document.createElement('div');
      extras.className = 'review-extras-row';
      (move.openMelds || []).forEach((m) => {
        const c = document.createElement('div');
        c.className = 'meld-cluster';
        m.tiles.forEach((t) => c.appendChild(createTileElement(t, { size: 'xs', showLabel: labelsOn })));
        extras.appendChild(c);
      });
      if (move.bonusTiles && move.bonusTiles.length > 0) {
        const b = document.createElement('div');
        b.className = 'bonus-tiles-row';
        move.bonusTiles.forEach((t) => b.appendChild(createTileElement(t, { size: 'xs', showLabel: labelsOn })));
        extras.appendChild(b);
      }
      wrap.appendChild(extras);
    }

    return wrap;
  }

  function renderImprovingStrip(list) {
    if (!list || list.length === 0) return `<span class="small muted">—</span>`;
    const wrap = document.createElement('div');
    wrap.className = 'waits-grid';
    wrap.style.marginTop = '6px';
    list.slice(0, 6).forEach((item) => {
      const chip = document.createElement('div');
      chip.className = 'wait-chip';
      chip.appendChild(createTileElement(item.type, { size: 'xs', showLabel: true }));
      const cnt = document.createElement('span');
      cnt.textContent = `${item.remaining} left`;
      chip.appendChild(cnt);
      wrap.appendChild(chip);
    });
    return wrap;
  }

  function renderComparison(move) {
    if (move.kind !== 'discard') return null;
    const grid = document.createElement('div');
    grid.className = 'review-compare-grid';
    const grade = MOVE_GRADES[move.grade] || MOVE_GRADES.good;

    const yours = document.createElement('div');
    yours.className = 'review-compare-card';
    yours.style.borderTop = `3px solid ${grade.color}`;
    yours.innerHTML = `
      <div class="review-compare-head">
        <span>Your Move</span>
        <strong style="color:${grade.color};">${grade.symbol} ${grade.label}</strong>
      </div>
      <div class="review-compare-main">
        <div class="small"><strong>${formatTileName(move.chosenType)}</strong> · ${describeShantenShort(move.chosenShanten)} · ${move.chosenUkeire} live draws</div>
      </div>
    `;
    const yStrip = renderImprovingStrip(move.chosenImproving);
    if (typeof yStrip === 'string') yours.innerHTML += yStrip;
    else yours.appendChild(yStrip);

    const best = document.createElement('div');
    best.className = 'review-compare-card';
    best.style.borderTop = '3px solid #2ecc71';
    best.innerHTML = `
      <div class="review-compare-head">
        <span>Best Move</span>
        <strong style="color:#2ecc71;">★ Optimal</strong>
      </div>
      <div class="review-compare-main">
        <div class="small"><strong>${formatTileName(move.bestType)}</strong> · ${describeShantenShort(move.bestShanten)} · ${move.bestUkeire} live draws</div>
      </div>
    `;
    const bStrip = renderImprovingStrip(move.bestImproving);
    if (typeof bStrip === 'string') best.innerHTML += bStrip;
    else best.appendChild(bStrip);

    grid.appendChild(yours);
    grid.appendChild(best);
    return grid;
  }

  function render() {
    const live = liveReviewProvider ? liveReviewProvider() : null;
    if (!activeReview && savedReviews.length > 0) activeReview = savedReviews[0];
    if (!activeReview || !activeReview.moves || activeReview.moves.length === 0) {
      renderEmptyState();
      return;
    }

    if (activeMoveIndex >= activeReview.moves.length) {
      activeMoveIndex = activeReview.moves.length - 1;
    }

    const r = activeReview;
    const move = r.moves[activeMoveIndex];
    const grade = MOVE_GRADES[move.grade] || MOVE_GRADES.good;
    const acc = r.accuracy ?? 0;
    const accColor = acc >= 85 ? '#2ecc71' : acc >= 68 ? '#f4c542' : '#f39c12';

    const historyOpts = savedReviews
      .map(
        (item) =>
          `<option value="${item.id}" ${item.id === r.id ? 'selected' : ''}>${item.roundWindName} R${item.roundNumber} · ${item.outcome?.label || 'Hand'} · ${item.accuracy ?? '—'}% (${item.totalMoves} moves)</option>`
      )
      .join('');

    root.innerHTML = `
      <div class="review-topbar">
        <div class="toolbar-group">
          ${savedReviews.length > 0
            ? `<label class="small muted" style="display:flex; align-items:center; gap:6px;">
                 Hand History:
                 <select class="select-input" id="rev-history-sel">${historyOpts}</select>
               </label>`
            : `<span class="small muted">Viewing live hand review</span>`
          }
          ${live && live.moves && live.moves.length > 0
            ? `<button type="button" class="btn btn--sm btn--emerald" id="rev-btn-live">Review Current Hand (${live.moves.length})</button>`
            : ''
          }
        </div>
        <div class="toolbar-group">
          ${r.keyMoments && r.keyMoments.length > 0
            ? `<button type="button" class="btn btn--sm btn--primary" id="rev-btn-key">⚡ Next Key Moment (${r.keyMoments.length})</button>`
            : `<span class="tai-badge tai-badge--ok">★ Zero Mistakes!</span>`
          }
        </div>
      </div>

      <div class="review-hero">
        <div class="review-accuracy-block">
          <div class="accuracy-ring" style="--acc:${acc}; --acc-color:${accColor};">
            <div class="accuracy-ring__inner">
              <strong>${r.accuracy !== null ? `${r.accuracy}%` : '—'}</strong>
              <span>Accuracy</span>
            </div>
          </div>
          <div>
            <div class="review-rating">${r.ratingLabel}</div>
            <div class="small muted">${r.roundWindName} R${r.roundNumber} · ${r.seatWindName} Seat · ${r.outcome?.label || 'Hand'}</div>
            <div class="small" style="margin-top:4px; line-height:1.38;">${r.coachSummary}</div>
          </div>
        </div>

        <div class="review-chart-wrap">
          <div class="small muted" style="font-weight:700; margin-bottom:2px;">Hand Progress (Closer to Win ↑) — Click any dot to jump</div>
          ${buildProgressChartSVG(r.chartPoints || [], activeMoveIndex)}
        </div>
      </div>

      <div class="grade-tally-bar">
        ${GRADE_ORDER.map((id) => {
          const g = MOVE_GRADES[id];
          const count = r.counts ? r.counts[id] || 0 : 0;
          return `
            <div class="grade-tally-pill" style="border-color:${count > 0 ? g.color : 'rgba(255,255,255,0.08)'}; opacity:${count > 0 ? 1 : 0.45};">
              <span class="grade-sym" style="color:${g.color};">${g.symbol}</span>
              <span class="small">${g.label}</span>
              <strong>${count}</strong>
            </div>
          `;
        }).join('')}
      </div>

      <div class="review-workspace">
        <div class="review-stage">
          <div class="coach-bubble" style="border-left:4px solid ${grade.color};">
            <div class="coach-bubble__top">
              <span class="grade-pill" style="background:${grade.bg}; color:${grade.color}; border-color:${grade.color};">${grade.symbol} ${grade.label}</span>
              <strong>Move #${activeMoveIndex + 1} of ${r.moves.length}: ${move.headline}</strong>
            </div>
            <div class="small" style="line-height:1.45; margin-top:4px;">${move.coachNote || ''}</div>
          </div>

          <div id="rev-board-slot"></div>
          <div id="rev-compare-slot"></div>

          <div class="review-controls">
            <button type="button" class="btn btn--sm" id="rev-first" ${activeMoveIndex === 0 ? 'disabled' : ''}>⏮ First</button>
            <button type="button" class="btn btn--sm" id="rev-prev" ${activeMoveIndex === 0 ? 'disabled' : ''}>◀ Prev</button>
            <span class="small muted" style="min-width:90px; text-align:center;">Move ${activeMoveIndex + 1} / ${r.moves.length}</span>
            <button type="button" class="btn btn--sm" id="rev-next" ${activeMoveIndex >= r.moves.length - 1 ? 'disabled' : ''}>Next ▶</button>
            <button type="button" class="btn btn--sm" id="rev-last" ${activeMoveIndex >= r.moves.length - 1 ? 'disabled' : ''}>Last ⏭</button>
          </div>
        </div>

        <aside class="review-move-panel">
          <div class="tutor-card__title" style="margin-bottom:8px;">
            <span>Move List</span>
            <span class="muted">${r.moves.length} moves</span>
          </div>
          <div class="review-move-list">
            ${r.moves
              .map((m, i) => {
                const mg = MOVE_GRADES[m.grade] || MOVE_GRADES.good;
                return `
                  <button type="button" class="review-move-row ${i === activeMoveIndex ? 'is-active' : ''}" data-move-idx="${i}">
                    <span class="review-move-num">#${i + 1}</span>
                    <span class="review-move-label">${m.shortLabel || m.headline}</span>
                    <span class="review-move-shanten muted">${describeShantenShort(m.shantenAfter)}</span>
                    <span class="review-move-grade" style="background:${mg.bg}; color:${mg.color};">${mg.symbol}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </aside>
      </div>
    `;

    root.querySelector('#rev-board-slot').appendChild(renderTileSnapshot(move));
    const cmp = renderComparison(move);
    if (cmp) root.querySelector('#rev-compare-slot').appendChild(cmp);

    const histSel = root.querySelector('#rev-history-sel');
    if (histSel) {
      histSel.addEventListener('change', (e) => {
        const found = savedReviews.find((x) => x.id === e.target.value);
        if (found) openReview(found);
      });
    }
    const liveBtn = root.querySelector('#rev-btn-live');
    if (liveBtn) {
      liveBtn.addEventListener('click', () => {
        const cur = liveReviewProvider ? liveReviewProvider() : null;
        if (cur && cur.moves && cur.moves.length > 0) openReview(cur);
      });
    }
    const keyBtn = root.querySelector('#rev-btn-key');
    if (keyBtn) keyBtn.addEventListener('click', jumpToNextKeyMoment);

    root.querySelector('#rev-first').addEventListener('click', () => jumpToMove(0));
    root.querySelector('#rev-prev').addEventListener('click', () => jumpToMove(activeMoveIndex - 1));
    root.querySelector('#rev-next').addEventListener('click', () => jumpToMove(activeMoveIndex + 1));
    root.querySelector('#rev-last').addEventListener('click', () => jumpToMove(r.moves.length - 1));

    root.querySelectorAll('[data-move-idx]').forEach((btn) => {
      btn.addEventListener('click', () => jumpToMove(Number(btn.dataset.moveIdx)));
    });
    root.querySelectorAll('[data-chart-idx]').forEach((node) => {
      node.addEventListener('click', () => jumpToMove(Number(node.dataset.chartIdx)));
    });
  }

  return {
    el: root,
    refresh() {
      // Automatically show current live hand if user hasn't finished any saved hand yet
      if (!activeReview && liveReviewProvider) {
        const live = liveReviewProvider();
        if (live && live.moves && live.moves.length > 0) {
          activeReview = live;
          activeMoveIndex = 0;
        }
      }
      render();
    },
    addReview,
    openReview,
    setLiveReviewProvider,
    handleKey(key) {
      if (!activeReview || !activeReview.moves || activeReview.moves.length === 0) return;
      if (key === 'ArrowLeft') jumpToMove(activeMoveIndex - 1);
      else if (key === 'ArrowRight') jumpToMove(activeMoveIndex + 1);
    },
  };
}

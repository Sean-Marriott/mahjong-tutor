import { WIND_NAMES, formatShortName, formatTileName } from '../engine/tiles.js';
import { describeShanten } from '../engine/tutor.js';
import { getTutorCapabilities, getTutorLevelMeta } from '../engine/tutorLevels.js';
import { createTileElement } from './tileRenderer.js';

// Persistent expand/collapse state so the Hand Details drawer stays open across turns
let handDetailsOpen = false;

function getHandArrayOrCount(hand) {
  if (Array.isArray(hand)) {
    return { isHidden: false, tiles: hand, count: hand.length };
  }
  const count = hand && typeof hand.hiddenCount === 'number' ? hand.hiddenCount : 0;
  return { isHidden: true, tiles: [], count };
}

function renderOpenMelds(melds, size = 'xs', showLabels = true) {
  const row = document.createElement('div');
  row.className = 'open-melds-row';
  for (const m of melds || []) {
    const cluster = document.createElement('div');
    cluster.className = 'meld-cluster';
    m.tiles.forEach((tile, idx) => {
      const showBack = m.concealed && (idx === 0 || idx === 3);
      cluster.appendChild(
        createTileElement(tile, {
          size,
          faceDown: showBack,
          showLabel: !showBack && showLabels,
          isClaimed: !m.concealed && idx === m.tiles.length - 1,
        })
      );
    });
    row.appendChild(cluster);
  }
  return row;
}

function renderBonusTiles(bonusTiles, seatWind, size = 'xs', showLabels = true) {
  if (!bonusTiles || bonusTiles.length === 0) return null;
  const tray = document.createElement('div');
  tray.className = 'bonus-tiles-row';
  tray.title = 'Bonus tiles (Flowers, Seasons & Animals) — always face-up';
  for (const tile of bonusTiles) {
    const t = typeof tile === 'number' ? tile : tile.type;
    const isAnimal = t >= 42 && t <= 45;
    const isSeatSeason = t === 34 + seatWind;
    const isSeatFlower = t === 38 + seatWind;
    const scoresTai = isAnimal || isSeatSeason || isSeatFlower;
    tray.appendChild(
      createTileElement(tile, {
        size,
        showLabel: showLabels,
        isClaimed: scoresTai,
      })
    );
  }
  return tray;
}

function renderSeatBadge(player, { score, isTurn, showRoleBadge = false }) {
  const badge = document.createElement('div');
  const isThinking = isTurn && !player.isHuman;
  badge.className = `seat-badge ${isTurn ? 'is-turn' : ''} ${isThinking ? 'is-thinking' : ''}`;
  const roleTag = showRoleBadge
    ? player.isHuman
      ? `<span class="seat-role-chip seat-role-chip--human">${getTutorLevelMeta(player.tutorLevel).shortLabel}</span>`
      : `<span class="seat-role-chip seat-role-chip--ai">AI</span>`
    : '';
  const thinkingHtml = isThinking
    ? `<span class="thinking-pill">Thinking<span class="thinking-dots"><span>.</span><span>.</span><span>.</span></span></span>`
    : '';
  badge.innerHTML = `
    <span class="seat-wind-chip">${WIND_NAMES[player.seatWind][0]}</span>
    <span>${player.name}</span>
    ${roleTag}
    ${thinkingHtml}
    <span class="muted" style="font-weight:600;">${score}</span>
  `;
  return badge;
}

function renderDiscardRiver(player, { extraClass, isLastDiscardFromSeat, showLabels }) {
  const river = document.createElement('div');
  river.className = `discard-river ${extraClass}`;
  const discards = player.discards || [];
  discards.forEach((tile, idx) => {
    const isLatest = isLastDiscardFromSeat && idx === discards.length - 1;
    river.appendChild(
      createTileElement(tile, {
        size: 'xs',
        showLabel: showLabels,
        isClaimed: isLatest,
      })
    );
  });
  return river;
}

export function renderMahjongTable(container, opts) {
  const {
    gameView, // { roundWind, roundNumber, scores, wallCount, currentPlayer, drawnTile, phase, lastDiscard, eventBanner, players }
    perspectiveSeat = 0,
    tutorLevel = 'full',
    revealedOnDemand = false,
    autoSort = true,
    showLabels = true,
    showRoleBadges = false,
    analysis = null,
    selfActions = { canWin: false, concealedKongs: [], addedKongs: [] },
    pendingClaims = null,
    waitingOnClaimsFrom = [],
    onDiscard,
    onClaim,
    onSelfWin,
    onConcealedKong,
    onAddedKong,
    onHoverTile,
  } = opts;

  const caps = getTutorCapabilities(tutorLevel, { revealedOnDemand });
  const bottomSeat = perspectiveSeat;
  const rightSeat = (perspectiveSeat + 1) % 4;
  const topSeat = (perspectiveSeat + 2) % 4;
  const leftSeat = (perspectiveSeat + 3) % 4;

  const isMyTurn = gameView.phase === 'player_turn' && gameView.currentPlayer === bottomSeat;
  const bestDiscardType =
    caps.showBestStar && analysis && analysis.mode === 'turn' && analysis.discardEval
      ? analysis.discardEval.bestDiscardType
      : null;
  const showAllHands = gameView.phase === 'round_over';

  container.innerHTML = '';

  // Top seat (Across)
  const topP = gameView.players[topSeat];
  const topInfo = getHandArrayOrCount(topP.hand);
  const topEl = document.createElement('div');
  topEl.className = 'seat-top';
  topEl.appendChild(
    renderSeatBadge(topP, {
      score: gameView.scores[topSeat],
      isTurn: gameView.phase === 'player_turn' && gameView.currentPlayer === topSeat,
      showRoleBadge: showRoleBadges,
    })
  );
  const topRow = document.createElement('div');
  topRow.className = 'seat-top-tiles';
  if (showAllHands && !topInfo.isHidden) {
    topInfo.tiles.forEach((tile) => {
      topRow.appendChild(createTileElement(tile, { size: 'xs', showLabel: showLabels }));
    });
  } else {
    for (let i = 0; i < Math.min(topInfo.count, 14); i++) {
      topRow.appendChild(createTileElement(0, { size: 'xs', faceDown: true }));
    }
  }
  if (topP.openMelds && topP.openMelds.length > 0) {
    topRow.appendChild(renderOpenMelds(topP.openMelds, 'xs', showLabels));
  }
  const topBonus = renderBonusTiles(topP.bonusTiles, topP.seatWind, 'xs', showLabels);
  if (topBonus) topRow.appendChild(topBonus);
  topEl.appendChild(topRow);
  container.appendChild(topEl);

  // Left seat
  const leftP = gameView.players[leftSeat];
  const leftInfo = getHandArrayOrCount(leftP.hand);
  const leftEl = document.createElement('div');
  leftEl.className = 'seat-left';
  leftEl.appendChild(
    renderSeatBadge(leftP, {
      score: gameView.scores[leftSeat],
      isTurn: gameView.phase === 'player_turn' && gameView.currentPlayer === leftSeat,
      showRoleBadge: showRoleBadges,
    })
  );
  const leftStack = document.createElement('div');
  leftStack.className = 'side-hand-stack';
  for (let i = 0; i < Math.min(leftInfo.count, 13); i++) {
    const b = document.createElement('div');
    b.className = 'side-back-tile';
    leftStack.appendChild(b);
  }
  leftEl.appendChild(leftStack);
  if (leftP.openMelds && leftP.openMelds.length > 0) {
    leftEl.appendChild(renderOpenMelds(leftP.openMelds, 'xs', showLabels));
  }
  const leftBonus = renderBonusTiles(leftP.bonusTiles, leftP.seatWind, 'xs', showLabels);
  if (leftBonus) leftEl.appendChild(leftBonus);
  container.appendChild(leftEl);

  // Right seat
  const rightP = gameView.players[rightSeat];
  const rightInfo = getHandArrayOrCount(rightP.hand);
  const rightEl = document.createElement('div');
  rightEl.className = 'seat-right';
  rightEl.appendChild(
    renderSeatBadge(rightP, {
      score: gameView.scores[rightSeat],
      isTurn: gameView.phase === 'player_turn' && gameView.currentPlayer === rightSeat,
      showRoleBadge: showRoleBadges,
    })
  );
  const rightStack = document.createElement('div');
  rightStack.className = 'side-hand-stack';
  for (let i = 0; i < Math.min(rightInfo.count, 13); i++) {
    const b = document.createElement('div');
    b.className = 'side-back-tile';
    rightStack.appendChild(b);
  }
  rightEl.appendChild(rightStack);
  if (rightP.openMelds && rightP.openMelds.length > 0) {
    rightEl.appendChild(renderOpenMelds(rightP.openMelds, 'xs', showLabels));
  }
  const rightBonus = renderBonusTiles(rightP.bonusTiles, rightP.seatWind, 'xs', showLabels);
  if (rightBonus) rightEl.appendChild(rightBonus);
  container.appendChild(rightEl);

  // Center rivers + compass
  const center = document.createElement('div');
  center.className = 'seat-center';
  const isLatestFrom = (seat) =>
    Boolean(
      gameView.lastDiscard &&
        gameView.lastDiscard.fromSeat === seat &&
        gameView.phase !== 'round_over'
    );

  center.appendChild(renderDiscardRiver(topP, { extraClass: 'discard-river--top', isLastDiscardFromSeat: isLatestFrom(topSeat), showLabels }));
  center.appendChild(renderDiscardRiver(leftP, { extraClass: 'discard-river--left', isLastDiscardFromSeat: isLatestFrom(leftSeat), showLabels }));
  center.appendChild(renderDiscardRiver(rightP, { extraClass: 'discard-river--right', isLastDiscardFromSeat: isLatestFrom(rightSeat), showLabels }));
  center.appendChild(renderDiscardRiver(gameView.players[bottomSeat], { extraClass: 'discard-river--bottom', isLastDiscardFromSeat: isLatestFrom(bottomSeat), showLabels }));

  const compass = document.createElement('div');
  compass.className = 'table-compass';
  const isSG = gameView.variant === 'singapore';
  const wallText = isSG
    ? `${gameView.playableWallCount ?? gameView.wallCount} left (${gameView.wallReserve ?? 15} res.)`
    : `${gameView.wallCount} left`;
  compass.innerHTML = `
    ${isSG ? `<div class="compass-variant">Singapore · 1–5 Tai</div>` : ''}
    <div class="compass-meta">
      <span>${WIND_NAMES[gameView.roundWind]} R${gameView.roundNumber}</span>
      <span>${wallText}</span>
    </div>
    <div class="compass-banner">${gameView.eventBanner || ''}</div>
  `;
  center.appendChild(compass);
  container.appendChild(center);

  // Bottom seat (perspective player)
  const me = gameView.players[bottomSeat];
  const myHandInfo = getHandArrayOrCount(me.hand);
  const bottom = document.createElement('div');
  bottom.className = 'seat-bottom';

  // Claim / Special action bars
  if (pendingClaims && gameView.phase === 'claim_window') {
    const claimBar = document.createElement('div');
    claimBar.className = 'claim-bar';
    claimBar.innerHTML = `<span class="claim-bar__label">Claim ${formatTileName(gameView.lastDiscard.tile.type)}?</span>`;

    const addBtn = (label, cls, action, chowOpt = null) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn--sm ${cls}`;
      b.textContent = label;
      b.addEventListener('click', () => onClaim && onClaim(action, chowOpt));
      claimBar.appendChild(b);
    };
    if (pendingClaims.win) addBtn('WIN (Hu)!', 'btn--primary', 'win');
    if (pendingClaims.kong) addBtn('Kong (4)', 'btn--emerald', 'kong');
    if (pendingClaims.pong) addBtn('Pong (3)', 'btn--emerald', 'pong');
    (pendingClaims.chows || []).forEach((chow) => {
      addBtn(`Chow ${chow.map(formatShortName).join('-')}`, 'btn--toggle is-on', 'chow', chow);
    });
    addBtn('Pass', 'btn--ghost', 'pass');
    bottom.appendChild(claimBar);
  } else if (
    isMyTurn &&
    (selfActions.canWin || (selfActions.concealedKongs || []).length > 0 || (selfActions.addedKongs || []).length > 0)
  ) {
    const bar = document.createElement('div');
    bar.className = 'claim-bar';
    bar.innerHTML = `<span class="claim-bar__label">Special Move!</span>`;
    if (selfActions.canWin) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn--primary btn--sm';
      b.textContent = 'Self-Draw Win (Hu)!';
      b.addEventListener('click', () => onSelfWin && onSelfWin());
      bar.appendChild(b);
    }
    (selfActions.concealedKongs || []).forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn--emerald btn--sm';
      b.textContent = `Concealed Kong (${formatShortName(t)})`;
      b.addEventListener('click', () => onConcealedKong && onConcealedKong(t));
      bar.appendChild(b);
    });
    (selfActions.addedKongs || []).forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn--emerald btn--sm';
      b.textContent = `Add to Pong → Kong (${formatShortName(k.type)})`;
      b.addEventListener('click', () => onAddedKong && onAddedKong(k.type));
      bar.appendChild(b);
    });
    bottom.appendChild(bar);
  } else if (gameView.phase === 'claim_window' && waitingOnClaimsFrom.length > 0) {
    const waitBar = document.createElement('div');
    waitBar.className = 'claim-bar claim-bar--subtle';
    waitBar.innerHTML = `<span class="small muted">Waiting for <strong>${waitingOnClaimsFrom.join(' & ')}</strong> to decide on claiming ${formatTileName(gameView.lastDiscard.tile.type)}…</span>`;
    bottom.appendChild(waitBar);
  }

  // Pickup banner showing clearly which tile you just drew
  if (isMyTurn && gameView.drawnTile && !pendingClaims) {
    const pickup = document.createElement('div');
    pickup.className = 'pickup-banner';
    const mini = createTileElement(gameView.drawnTile, { size: 'xs', showLabel: showLabels });
    const labelText = gameView.lastDrawWasReplacement ? 'Replacement draw' : 'You picked up';
    const textSpan = document.createElement('span');
    textSpan.innerHTML = `${labelText}: <strong>${formatTileName(gameView.drawnTile.type)}</strong>`;
    pickup.appendChild(mini);
    pickup.appendChild(textSpan);
    bottom.appendChild(pickup);
  }

  const handArea = document.createElement('div');
  handArea.className = 'human-hand-area';
  const handTilesWrap = document.createElement('div');
  handTilesWrap.className = 'human-hand-tiles';

  const drawnId = gameView.drawnTile ? gameView.drawnTile.id : null;
  let displayHand = myHandInfo.tiles.slice();
  if (autoSort) {
    const drawn = drawnId !== null ? displayHand.find((t) => t.id === drawnId) : null;
    const rest = displayHand.filter((t) => t.id !== drawnId).sort((a, b) => a.type - b.type || a.id - b.id);
    displayHand = drawn ? [...rest, drawn] : rest;
  }

  let starredOne = false;
  displayHand.forEach((tile) => {
    const isDrawn = isMyTurn && tile.id === drawnId;
    const isTutorBest = isMyTurn && bestDiscardType !== null && tile.type === bestDiscardType && !starredOne;
    if (isTutorBest) starredOne = true;

    const el = createTileElement(tile, {
      size: 'md',
      showLabel: showLabels,
      selectable: isMyTurn,
      isDrawn,
      isTutorBest,
    });

    if (isMyTurn) {
      el.addEventListener('mouseenter', () => onHoverTile && onHoverTile(tile.type));
      el.addEventListener('mouseleave', () => onHoverTile && onHoverTile(null));
      el.addEventListener('click', () => onDiscard && onDiscard(tile));
    }

    if (isDrawn) {
      const slot = document.createElement('div');
      slot.className = 'drawn-tile-slot';
      const tag = document.createElement('span');
      tag.className = `drawn-tile-tag ${gameView.lastDrawWasReplacement ? 'drawn-tile-tag--bonus' : ''}`;
      tag.textContent = gameView.lastDrawWasReplacement ? 'BONUS' : 'NEW';
      slot.appendChild(tag);
      slot.appendChild(el);
      handTilesWrap.appendChild(slot);
    } else {
      handTilesWrap.appendChild(el);
    }
  });

  handArea.appendChild(handTilesWrap);
  if (me.openMelds && me.openMelds.length > 0) {
    handArea.appendChild(renderOpenMelds(me.openMelds, 'sm', showLabels));
  }
  const myBonus = renderBonusTiles(me.bonusTiles, me.seatWind, 'sm', showLabels);
  if (myBonus) {
    const bonusWrap = document.createElement('div');
    bonusWrap.className = 'my-bonus-wrap';
    bonusWrap.innerHTML = `<span class="my-bonus-label">Bonus</span>`;
    bonusWrap.appendChild(myBonus);
    handArea.appendChild(bonusWrap);
  }
  bottom.appendChild(handArea);

  const statusLine = document.createElement('div');
  statusLine.className = 'hand-hint-line';
  statusLine.style.cssText = 'display:flex; align-items:center; gap:10px; flex-wrap:wrap; justify-content:center;';
  statusLine.appendChild(
    renderSeatBadge(me, {
      score: gameView.scores[bottomSeat],
      isTurn: isMyTurn,
      showRoleBadge: showRoleBadges,
    })
  );
  const msg = document.createElement('span');
  const currentActor = gameView.players[gameView.currentPlayer];
  msg.textContent = isMyTurn
    ? caps.showHoverCompare
      ? 'Your turn: hover to preview a discard, click a tile to play it.'
      : 'Your turn: click a tile to discard it.'
    : pendingClaims
      ? 'Choose a claim above or Pass.'
      : gameView.phase === 'round_over'
        ? 'Hand finished!'
        : !currentActor.isHuman
          ? `${currentActor.name} is thinking…`
          : `Waiting for ${currentActor.name}...`;
  statusLine.appendChild(msg);
  bottom.appendChild(statusLine);

  container.appendChild(bottom);
}

export function renderHoverPreviewSlot(tutorPanel, { analysis, tutorLevel, revealedOnDemand, hoveredTileType }) {
  const slot = tutorPanel.querySelector('#tutor-hover-slot');
  if (!slot) return;
  const caps = getTutorCapabilities(tutorLevel, { revealedOnDemand });
  if (!caps.showHoverCompare || !analysis || analysis.mode !== 'turn' || !analysis.discardEval) {
    slot.innerHTML = '';
    return;
  }
  if (hoveredTileType === null) {
    slot.innerHTML = `<div class="small muted">Hover any tile in your hand to compare what happens if you discard it.</div>`;
    return;
  }
  const opt = analysis.discardEval.recommendations.find((r) => r.type === hoveredTileType);
  if (!opt) return;
  const tag = caps.showHoverBestTag
    ? opt.isBest
      ? `<span style="color:#7df2b8; font-weight:800;">★ Best Pick</span>`
      : `<span style="color:var(--text-muted); font-weight:700;">Compare</span>`
    : `<span style="color:var(--text-muted); font-weight:700;">Preview</span>`;
  const body = caps.showHoverBestTag
    ? opt.reason
    : `Leaves you ${describeShanten(opt.shanten)} with ${opt.ukeire} live improving draw${opt.ukeire === 1 ? '' : 's'}.`;
  slot.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
      <strong>Discard ${opt.name}</strong>
      ${tag}
    </div>
    <div class="small" style="line-height:1.4;">${body}</div>
    <div class="small muted" style="margin-top:4px;">After discard: <strong>${describeShanten(opt.shanten)}</strong> · ${opt.ukeire} live draws</div>
  `;
}

export function renderTutorSidebar(container, opts) {
  const {
    tutorLevel = 'full',
    revealedOnDemand = false,
    analysis = null,
    openMeldsCount = 0,
    hoveredTileType = null,
    onRevealHint,
    extraNote = '',
  } = opts;

  const caps = getTutorCapabilities(tutorLevel, { revealedOnDemand });
  const meta = getTutorLevelMeta(tutorLevel);
  container.innerHTML = '';

  if (tutorLevel === 'off' || !analysis) {
    const card = document.createElement('div');
    card.className = 'tutor-card';
    card.innerHTML = `
      <div class="tutor-card__title"><span>AI Tutor</span><span>${meta.badge}</span></div>
      <p class="small muted" style="margin:0;">Tutor assistance is turned <strong>Off</strong> for this seat. You'll still see full scoring and an efficiency recap after the hand ends.</p>
      ${extraNote ? `<p class="small muted" style="margin:8px 0 0;">${extraNote}</p>` : ''}
    `;
    container.appendChild(card);
    return;
  }

  // 1. Hand Status (shanten + waits)
  if (caps.showShanten) {
    const shanten = analysis.shantenInfo.shanten;
    const progressSteps = Math.max(1, Math.min(6, 5 - Math.max(0, shanten)));
    const statusCard = document.createElement('div');
    statusCard.className = 'tutor-card';
    statusCard.innerHTML = `
      <div class="tutor-card__title">
        <span>Hand Status</span>
        <span class="muted">${analysis.shantenInfo.mode === 'seven_pairs' ? '7 Pairs path' : '4 Melds + Pair'}</span>
      </div>
      <div class="shanten-status">
        <span class="shanten-pill ${shanten <= 0 ? 'shanten-pill--ready' : ''}">${describeShanten(shanten)}</span>
        <span class="small muted">${openMeldsCount} open meld${openMeldsCount === 1 ? '' : 's'}</span>
      </div>
      <div class="shanten-meter">
        ${[1, 2, 3, 4, 5].map((i) => `<div class="shanten-step ${i <= progressSteps ? 'is-filled' : ''}"></div>`).join('')}
      </div>
    `;
    if (caps.showWaits && analysis.mode === 'waiting' && (analysis.waits || []).length > 0) {
      const waitHeader = document.createElement('div');
      waitHeader.className = 'small';
      waitHeader.style.cssText = 'margin-top:10px; font-weight:700; color:#7df2b8;';
      waitHeader.textContent = 'Winning tiles you are waiting on:';
      statusCard.appendChild(waitHeader);
      const grid = document.createElement('div');
      grid.className = 'waits-grid';
      analysis.waits.forEach((w) => {
        const chip = document.createElement('div');
        chip.className = 'wait-chip';
        chip.appendChild(createTileElement(w.type, { size: 'xs', showLabel: true }));
        const cnt = document.createElement('span');
        cnt.textContent = `${w.remaining} left`;
        chip.appendChild(cnt);
        grid.appendChild(chip);
      });
      statusCard.appendChild(grid);
    }

    // Expandable "More hand details" drawer
    if (analysis.handDetails) {
      const d = analysis.handDetails;
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'hand-details-toggle';
      toggleBtn.setAttribute('aria-expanded', String(handDetailsOpen));
      toggleBtn.innerHTML = `<span>${handDetailsOpen ? 'Hide hand details' : 'More hand details'}</span><span>${handDetailsOpen ? '▴' : '▾'}</span>`;

      const drawer = document.createElement('div');
      drawer.className = `hand-details-drawer ${handDetailsOpen ? '' : 'hidden'}`;

      const sc = d.suitCounts;
      const total = Math.max(1, sc.total);
      const pct = (n) => `${Math.round((n / total) * 100)}%`;

      const statusLabels = { locked: 'Locked', close: 'Close', possible: 'Path' };
      const pathsHtml =
        d.patterns.length > 0
          ? d.patterns
              .map(
                (p) => `
                  <div class="path-item">
                    <div class="path-item__top">
                      <span class="path-status path-status--${p.status}">${statusLabels[p.status] || p.status}</span>
                      <strong class="path-name">${p.name}</strong>
                      <span class="path-reward">${p.reward}</span>
                    </div>
                    <div class="path-detail">${p.detail}</div>
                  </div>
                `
              )
              .join('')
          : `<div class="small muted">Keep collecting connected tiles — paths will light up as your hand takes shape.</div>`;

      drawer.innerHTML = `
        <p class="small" style="margin:0 0 8px; line-height:1.42;">${d.progressSummary}</p>
        <div class="detail-stats-row">
          <div class="detail-stat"><strong>${d.counts.completeMelds}/4</strong><span>Melds</span></div>
          <div class="detail-stat"><strong>${d.counts.pairs}</strong><span>Pairs</span></div>
          <div class="detail-stat"><strong>${d.counts.protoMelds}</strong><span>Almost</span></div>
          <div class="detail-stat"><strong>${d.counts.isolated}</strong><span>Singles</span></div>
        </div>
        <div class="detail-section-label">Suit Mix (${sc.total} tiles)</div>
        <div class="suit-bar" title="Dots / Bamboo / Characters / Honors">
          ${sc.dots > 0 ? `<div class="suit-seg suit-seg--dots" style="width:${pct(sc.dots)}"></div>` : ''}
          ${sc.bamboo > 0 ? `<div class="suit-seg suit-seg--bamboo" style="width:${pct(sc.bamboo)}"></div>` : ''}
          ${sc.chars > 0 ? `<div class="suit-seg suit-seg--chars" style="width:${pct(sc.chars)}"></div>` : ''}
          ${sc.honors > 0 ? `<div class="suit-seg suit-seg--honors" style="width:${pct(sc.honors)}"></div>` : ''}
        </div>
        <div class="suit-legend">
          <span><i class="suit-dot suit-seg--dots"></i>Dots ${sc.dots}</span>
          <span><i class="suit-dot suit-seg--bamboo"></i>Bamboo ${sc.bamboo}</span>
          <span><i class="suit-dot suit-seg--chars"></i>Chars ${sc.chars}</span>
          <span><i class="suit-dot suit-seg--honors"></i>Honors ${sc.honors}</span>
        </div>
        <div class="detail-section-label">Hand Paths &amp; Scoring Potential</div>
        <div class="path-list">${pathsHtml}</div>
      `;

      // Helpful tiles to watch for (hidden in minimal/status-only mode to avoid giving discard hints)
      const tilesSection = document.createElement('div');
      if (tutorLevel === 'minimal') {
        tilesSection.innerHTML = `<div class="detail-section-label">Tiles to Watch For</div><div class="small muted">Hidden in Status Only mode to avoid giving move hints.</div>`;
      } else if (d.helpfulTiles && d.helpfulTiles.length > 0) {
        tilesSection.innerHTML = `<div class="detail-section-label">${d.helpfulLabel}</div>`;
        const grid = document.createElement('div');
        grid.className = 'waits-grid';
        d.helpfulTiles.forEach((w) => {
          const chip = document.createElement('div');
          chip.className = 'wait-chip';
          chip.appendChild(createTileElement(w.type, { size: 'xs', showLabel: true }));
          const cnt = document.createElement('span');
          cnt.textContent = `${w.remaining} left`;
          chip.appendChild(cnt);
          grid.appendChild(chip);
        });
        tilesSection.appendChild(grid);
      }
      if (tilesSection.innerHTML) drawer.appendChild(tilesSection);

      toggleBtn.addEventListener('click', () => {
        handDetailsOpen = !handDetailsOpen;
        toggleBtn.setAttribute('aria-expanded', String(handDetailsOpen));
        toggleBtn.innerHTML = `<span>${handDetailsOpen ? 'Hide hand details' : 'More hand details'}</span><span>${handDetailsOpen ? '▴' : '▾'}</span>`;
        drawer.classList.toggle('hidden', !handDetailsOpen);
      });

      statusCard.appendChild(toggleBtn);
      statusCard.appendChild(drawer);
    }

    container.appendChild(statusCard);
  }

  // 1b. Singapore Live Tai Tracker Card
  if (analysis.variant === 'singapore' && analysis.singaporeTaiInfo) {
    const ti = analysis.singaporeTaiInfo;
    const taiCard = document.createElement('div');
    taiCard.className = 'tutor-card';
    const eligHtml = ti.meetsMinTai
      ? `<span class="tai-badge tai-badge--ok">✓ Eligible (≥${ti.minTai} Tai)</span>`
      : `<span class="tai-badge tai-badge--warn">Need ${ti.minTai} Tai to win</span>`;
    const sourcesHtml =
      ti.sources.length > 0
        ? ti.sources
            .map(
              (s) =>
                `<div class="tai-source-row"><span>${s.label}</span><strong style="color:var(--gold-bright);">+${s.tai}</strong></div>`
            )
            .join('')
        : `<div class="small muted">No Tai locked yet — aim for a Dragon/Seat Wind pong, Animal, Seat Flower/Season, All Pongs, Flush, or Ping Hu!</div>`;
    taiCard.innerHTML = `
      <div class="tutor-card__title">
        <span>Singapore Tai Tracker</span>
        <span>${ti.liveTai}/${ti.maxTai} Tai</span>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <strong style="font-size:0.95rem;">Live: ${ti.liveTai} Tai</strong>
        ${eligHtml}
      </div>
      <div class="tai-sources-list">${sourcesHtml}</div>
    `;
    container.appendChild(taiCard);
  }

  // 2. AI Tutor Advice Card
  const recCard = document.createElement('div');
  recCard.className = 'tutor-card tutor-card--highlight';
  recCard.innerHTML = `<div class="tutor-card__title"><span>AI Tutor</span><span>${meta.badge}</span></div>`;

  if (tutorLevel === 'minimal') {
    recCard.innerHTML += `<p class="small muted" style="margin:0;">Status-only mode: you can see how close you are to Ready and your winning waits, with no discard or claim suggestions.</p>`;
  } else if (caps.canAskOnDemand && (analysis.mode === 'turn' || analysis.mode === 'claim')) {
    const p = document.createElement('p');
    p.className = 'small muted';
    p.style.margin = '0 0 10px';
    p.textContent = tutorLevel === 'nudge'
      ? 'Hover tiles to check raw draw counts, or ask for the Tutor\'s specific pick.'
      : 'Think of your move first, then reveal the Tutor\'s advice to double-check!';
    const askBtn = document.createElement('button');
    askBtn.type = 'button';
    askBtn.className = 'btn btn--primary btn--sm';
    askBtn.textContent = 'Ask Tutor for Hint';
    askBtn.addEventListener('click', () => onRevealHint && onRevealHint());
    recCard.appendChild(p);
    recCard.appendChild(askBtn);

    if (caps.showHoverCompare && analysis.mode === 'turn') {
      const hoverSlot = document.createElement('div');
      hoverSlot.id = 'tutor-hover-slot';
      hoverSlot.style.cssText = 'margin-top:10px; padding-top:10px; border-top:1px solid var(--border);';
      recCard.appendChild(hoverSlot);
    }
  } else if (caps.showAutoAdvice && analysis.mode === 'claim' && analysis.claimAdvice) {
    const advice = analysis.claimAdvice;
    const actionLabel =
      advice.recommendedAction === 'win'
        ? 'WIN (Hu)!'
        : advice.recommendedAction === 'chow'
          ? `Chow ${advice.recommendedOption.map(formatShortName).join('-')}`
          : advice.recommendedAction.toUpperCase();
    recCard.innerHTML += `
      <div style="font-size:1.05rem; font-weight:800; color:var(--gold-bright); margin-bottom:6px;">
        Recommended: ${actionLabel}
      </div>
      <div class="tutor-rec-text">${advice.reason}</div>
    `;
  } else if (caps.showAutoAdvice && analysis.mode === 'turn' && analysis.discardEval) {
    const best = analysis.discardEval.bestOption;
    if (analysis.discardEval.currentShanten === -1) {
      recCard.innerHTML += `<div class="tutor-rec-text"><strong>🎉 You have a Winning Hand!</strong> Click <em>Self-Draw Win (Hu)!</em> above your tiles!</div>`;
    } else if (best) {
      const row = document.createElement('div');
      row.className = 'tutor-rec-row';
      row.appendChild(createTileElement(best.type, { size: 'sm', showLabel: true, isTutorBest: true }));
      const txt = document.createElement('div');
      txt.className = 'tutor-rec-text';
      txt.innerHTML = `<div style="font-weight:800; color:var(--gold-bright); margin-bottom:3px;">${analysis.discardEval.summaryHeadline}</div><div>${best.reason}</div>`;
      row.appendChild(txt);
      recCard.appendChild(row);
    }
    const hoverSlot = document.createElement('div');
    hoverSlot.id = 'tutor-hover-slot';
    hoverSlot.style.cssText = 'margin-top:10px; padding-top:10px; border-top:1px solid var(--border);';
    recCard.appendChild(hoverSlot);
  } else {
    recCard.innerHTML += `<p class="small muted" style="margin:0;">Watch the discards! Notice if anyone drops a tile that completes a pair or run you need.</p>`;
  }

  // Gentle Nudge post-discard feedback
  if (caps.showNudgeFeedback && analysis.lastFeedback) {
    const fb = analysis.lastFeedback;
    const fbBox = document.createElement('div');
    fbBox.className = `nudge-feedback ${fb.wasOptimal ? 'nudge-feedback--ok' : 'nudge-feedback--tip'}`;
    fbBox.innerHTML = `
      <div class="small" style="font-weight:800; margin-bottom:2px;">
        ${fb.wasOptimal ? '✓ Last Move Check' : '💡 Gentle Nudge (Last Move)'}
      </div>
      <div class="small" style="line-height:1.38;">${fb.reason}</div>
    `;
    recCard.appendChild(fbBox);
  }

  if (extraNote) {
    const note = document.createElement('div');
    note.className = 'small muted';
    note.style.marginTop = '8px';
    note.textContent = extraNote;
    recCard.appendChild(note);
  }

  container.appendChild(recCard);

  // 3. Hand Breakdown Visualizer
  if (caps.showHandBreakdown && analysis.handGroups) {
    const groups = analysis.handGroups;
    const groupCard = document.createElement('div');
    groupCard.className = 'tutor-card';
    groupCard.innerHTML = `<div class="tutor-card__title"><span>Your Hand Breakdown</span></div>`;

    const addGroupRow = (label, list, isSingles = false) => {
      if (!list || list.length === 0) return;
      const row = document.createElement('div');
      row.className = 'group-row';
      row.innerHTML = `<div class="group-row__label">${label}</div>`;
      const chips = document.createElement('div');
      chips.className = 'group-chips';
      if (isSingles) {
        list.forEach((t) => chips.appendChild(createTileElement(t, { size: 'xs', showLabel: true })));
      } else {
        list.forEach((g) => {
          const box = document.createElement('div');
          box.className = 'group-box';
          box.title = g.label;
          g.tiles.forEach((t) => box.appendChild(createTileElement(t, { size: 'xs', showLabel: true })));
          chips.appendChild(box);
        });
      }
      row.appendChild(chips);
      groupCard.appendChild(row);
    };

    addGroupRow(`Complete Melds (${groups.openMelds.length + groups.completeMelds.length}/4)`, [
      ...groups.openMelds,
      ...groups.completeMelds,
    ]);
    addGroupRow(`Pairs (${groups.pairs.length})`, groups.pairs);
    addGroupRow(`Almost-Melds (${groups.protoMelds.length})`, groups.protoMelds);
    addGroupRow(`Unconnected Singles (${groups.isolated.length})`, groups.isolated, true);
    container.appendChild(groupCard);
  }

  renderHoverPreviewSlot(container, { analysis, tutorLevel, revealedOnDemand, hoveredTileType });
}

export function renderRoundOverModal(modalEl, opts) {
  const {
    gameView,
    perspectiveSeat = 0,
    onClose,
    onNextHand,
    onBackToLobby = null,
    reviewData = null,
    onOpenReview = null,
    nextHandLabel = 'Play Next Hand →',
  } = opts;

  const info = gameView.winnerInfo;
  if (!info || gameView.phase !== 'round_over') {
    modalEl.classList.add('hidden');
    return;
  }

  const winnerName = info.isDraw ? null : gameView.players[info.seat].name;
  const isMyWin = !info.isDraw && info.seat === perspectiveSeat;
  const title = info.isDraw
    ? 'Exhaustive Draw!'
    : isMyWin
      ? 'You Won the Hand! 🎉'
      : `${winnerName} Won the Hand`;
  const subtitle = info.isDraw
    ? 'The wall ran out of tiles. No points changed hands.'
    : info.isSelfDraw
      ? `Won by Self-Draw (Tsumo) on ${formatTileName(info.winTile.type)}.`
      : `Won by claiming ${formatTileName(info.winTile.type)} from ${gameView.players[info.fromSeat].name}.`;

  modalEl.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-header">
        <div>
          <h2>${title}</h2>
          <p class="muted">${subtitle}</p>
        </div>
        <button class="btn btn--ghost btn--icon" id="round-close" aria-label="Close">✕</button>
      </div>
      <div class="modal-body" id="round-modal-body"></div>
      <div class="modal-footer">
        ${onBackToLobby ? `<button class="btn btn--ghost" id="round-lobby">Back to Lobby</button>` : ''}
        ${onOpenReview && reviewData && reviewData.moves?.length > 0 ? `<button class="btn btn--emerald" id="round-review">📊 Game Review</button>` : ''}
        <button class="btn" id="round-inspect">Inspect Table</button>
        <button class="btn btn--primary" id="round-next">${nextHandLabel}</button>
      </div>
    </div>
  `;

  const body = modalEl.querySelector('#round-modal-body');

  if (!info.isDraw && info.scoreResult) {
    const winner = gameView.players[info.seat];
    const unit = info.scoreResult.unitLabel || 'Fan';
    const handWrap = document.createElement('div');
    handWrap.className = 'group-chips';
    handWrap.style.marginBottom = '12px';

    const d = info.scoreResult.decomposition;
    if (d && d.type === 'standard') {
      [...(winner.openMelds || []), ...d.melds].forEach((m) => {
        const box = document.createElement('div');
        box.className = 'group-box';
        m.tiles.forEach((t) => box.appendChild(createTileElement(t, { size: 'sm', showLabel: true })));
        handWrap.appendChild(box);
      });
      if (d.pair) {
        const box = document.createElement('div');
        box.className = 'group-box';
        d.pair.forEach((t) => box.appendChild(createTileElement(t, { size: 'sm', showLabel: true })));
        handWrap.appendChild(box);
      }
    } else if (Array.isArray(winner.hand)) {
      winner.hand.forEach((t) => handWrap.appendChild(createTileElement(t, { size: 'sm', showLabel: true })));
    }
    body.appendChild(handWrap);

    if (winner.bonusTiles && winner.bonusTiles.length > 0) {
      const bTitle = document.createElement('div');
      bTitle.className = 'small muted';
      bTitle.style.cssText = 'margin:4px 0 4px; font-weight:700;';
      bTitle.textContent = 'Winner’s Bonus Tiles (Flowers / Seasons / Animals):';
      body.appendChild(bTitle);
      const bRow = renderBonusTiles(winner.bonusTiles, winner.seatWind, 'xs', true);
      if (bRow) {
        bRow.style.marginBottom = '10px';
        body.appendChild(bRow);
      }
    }

    const patternsEl = document.createElement('div');
    patternsEl.className = 'pattern-list';
    info.scoreResult.patterns.forEach((pat) => {
      const val = pat.tai !== undefined ? pat.tai : pat.fan;
      const row = document.createElement('div');
      row.className = 'pattern-row';
      row.innerHTML = `
        <div><strong>${pat.name}</strong><div class="small muted">${pat.description}</div></div>
        <div class="pattern-fan">${val > 0 ? `+${val} ${unit}` : 'Cap'}</div>
      `;
      patternsEl.appendChild(row);
    });
    body.appendChild(patternsEl);

    const totalVal = info.scoreResult.totalTai !== undefined ? info.scoreResult.totalTai : info.scoreResult.totalFan;
    const capNote = info.scoreResult.capped ? ` (capped from ${info.scoreResult.rawTai})` : '';
    const total = document.createElement('div');
    total.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding:10px 4px; font-size:1.05rem; font-weight:800;';
    total.innerHTML = `<span>Total Value: ${totalVal} ${unit}${capNote}</span><span style="color:var(--gold-bright);">+${info.scoreResult.points} pts</span>`;
    body.appendChild(total);
  }

  if (reviewData && reviewData.accuracy !== null && reviewData.totalMoves > 0) {
    const revChip = document.createElement('div');
    revChip.className = 'round-review-strip';
    const acc = reviewData.accuracy;
    const accColor = acc >= 85 ? '#2ecc71' : acc >= 68 ? '#f4c542' : '#f39c12';
    revChip.innerHTML = `
      <div>
        <strong style="color:${accColor}; font-size:1.05rem;">${acc}% Accuracy</strong>
        <span class="small muted" style="margin-left:6px;">${reviewData.ratingLabel} · ${reviewData.keyMoments.length} key moment${reviewData.keyMoments.length === 1 ? '' : 's'}</span>
      </div>
      <span class="small" style="color:var(--gold-bright);">★ ${reviewData.counts.best} · ? ${reviewData.counts.mistake} · ?? ${reviewData.counts.blunder}</span>
    `;
    body.appendChild(revChip);
  }

  const myTakeaways =
    (info.takeawaysBySeat && info.takeawaysBySeat[perspectiveSeat]) || info.takeaways || [];
  if (myTakeaways.length > 0) {
    const box = document.createElement('div');
    box.className = 'takeaway-box';
    box.innerHTML = `<strong>Your Tutor Recap from This Hand</strong><ul>${myTakeaways.map((t) => `<li>${t}</li>`).join('')}</ul>`;
    body.appendChild(box);
  }

  modalEl.querySelector('#round-close').addEventListener('click', () => onClose && onClose());
  modalEl.querySelector('#round-inspect').addEventListener('click', () => onClose && onClose());
  modalEl.querySelector('#round-next').addEventListener('click', () => onNextHand && onNextHand());
  const reviewBtn = modalEl.querySelector('#round-review');
  if (reviewBtn && onOpenReview && reviewData) {
    reviewBtn.addEventListener('click', () => {
      modalEl.classList.add('hidden');
      onOpenReview(reviewData);
    });
  }
  if (onBackToLobby) {
    modalEl.querySelector('#round-lobby').addEventListener('click', () => onBackToLobby());
  }
  modalEl.classList.remove('hidden');
}

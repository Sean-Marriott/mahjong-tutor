import { MahjongGame } from '../engine/gameState.js';
import { TUTOR_LEVELS } from '../engine/tutorLevels.js';
import { playSound } from './sound.js';
import {
  renderMahjongTable,
  renderTutorSidebar,
  renderHoverPreviewSlot,
  renderRoundOverModal,
} from './tableRenderer.js';

export function createPlayView({
  getBeginnerLabels,
  setBeginnerLabels,
  getSoundEnabled,
  setSoundEnabled,
  onSaveReview = null,
  onOpenReview = null,
}) {
  const root = document.createElement('div');
  const game = new MahjongGame({ variant: 'singapore' });

  let tutorLevel = 'full'; // 'full' | 'nudge' | 'ondemand' | 'minimal' | 'off'
  let revealOnDemand = false;
  let aiSpeedMs = 1650;
  let autoSort = true;
  let hoveredTileType = null;
  let aiTimer = null;
  let roundModalShown = false;

  const toolbar = document.createElement('div');
  toolbar.className = 'play-toolbar';

  const layout = document.createElement('div');
  layout.className = 'play-layout';

  const tableFrame = document.createElement('div');
  tableFrame.className = 'table-frame';
  const tableFelt = document.createElement('div');
  tableFelt.className = 'table-felt';
  tableFrame.appendChild(tableFelt);

  const tutorPanel = document.createElement('aside');
  tutorPanel.className = 'tutor-panel';

  layout.appendChild(tableFrame);
  layout.appendChild(tutorPanel);
  root.appendChild(toolbar);
  root.appendChild(layout);

  const roundModal = document.createElement('div');
  roundModal.className = 'modal-backdrop hidden';
  root.appendChild(roundModal);

  function clearAITimer() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
  }

  function scheduleAIIfNeeded() {
    clearAITimer();
    if (game.state.phase === 'player_turn' && game.isAISeat(game.state.currentPlayer)) {
      // Natural human-like thinking jitter around the chosen pace
      const delay = Math.round(aiSpeedMs * (0.82 + Math.random() * 0.36));
      aiTimer = setTimeout(() => {
        const beforeDiscardSeat = game.state.currentPlayer;
        const ok = game.stepAITurn();
        if (ok) {
          if (game.state.phase === 'round_over') {
            playSound('win', getSoundEnabled());
          } else if (game.state.phase === 'claim_window') {
            playSound('claim', getSoundEnabled());
          } else if (game.state.currentPlayer === 0 && game.state.drawnTile) {
            playSound('draw', getSoundEnabled());
          } else if (beforeDiscardSeat !== game.state.currentPlayer) {
            playSound('clack', getSoundEnabled());
          }
        }
        render();
        scheduleAIIfNeeded();
      }, delay);
    }
  }

  function startNewHand(advanceDealer = true) {
    clearAITimer();
    hoveredTileType = null;
    revealOnDemand = false;
    roundModalShown = false;
    roundModal.classList.add('hidden');
    game.startNewRound({ advanceDealer });
    render();
    scheduleAIIfNeeded();
  }

  function buildGameView() {
    return {
      variant: game.variant,
      wallReserve: game.wallReserve,
      playableWallCount: game.getPlayableWallCount(),
      roundWind: game.roundWind,
      roundNumber: game.roundNumber,
      scores: game.scores,
      wallCount: game.state.wall.length,
      currentPlayer: game.state.currentPlayer,
      drawnTile: game.state.drawnTile,
      lastDrawWasReplacement: Boolean(game.state.lastDrawWasReplacement),
      phase: game.state.phase,
      lastDiscard: game.state.lastDiscard,
      eventBanner: game.state.eventBanner,
      winnerInfo: game.state.winnerInfo,
      players: game.state.players,
    };
  }

  function renderToolbar() {
    const labelsOn = getBeginnerLabels();
    const soundOn = getSoundEnabled();
    const tutorOpts = TUTOR_LEVELS.map(
      (l) => `<option value="${l.id}" ${tutorLevel === l.id ? 'selected' : ''}>${l.label}</option>`
    ).join('');

    toolbar.innerHTML = `
      <div class="toolbar-group">
        <button class="btn btn--primary btn--sm" id="btn-new-hand">New Hand</button>
        <button class="btn btn--sm" id="btn-undo" ${game.canUndo() ? '' : 'disabled'}>↩ Undo</button>
        <label class="small muted" style="display:flex; align-items:center; gap:5px; margin-left:4px;">
          Rules:
          <select class="select-input" id="sel-variant">
            <option value="singapore" ${game.variant === 'singapore' ? 'selected' : ''}>Singapore (148)</option>
            <option value="classic" ${game.variant === 'classic' ? 'selected' : ''}>Classic HK (136)</option>
          </select>
        </label>
        <label class="small muted" style="display:flex; align-items:center; gap:5px;">
          Tutor:
          <select class="select-input" id="sel-tutor">${tutorOpts}</select>
        </label>
        <label class="small muted" style="display:flex; align-items:center; gap:5px;">
          AI Speed:
          <select class="select-input" id="sel-speed">
            <option value="2600" ${aiSpeedMs === 2600 ? 'selected' : ''}>Relaxed (2.6s)</option>
            <option value="1650" ${aiSpeedMs === 1650 ? 'selected' : ''}>Normal (1.6s)</option>
            <option value="700" ${aiSpeedMs === 700 ? 'selected' : ''}>Fast (0.7s)</option>
          </select>
        </label>
      </div>
      <div class="toolbar-group">
        <button class="btn btn--sm btn--toggle ${autoSort ? 'is-on' : ''}" id="btn-autosort">Auto-Sort: ${autoSort ? 'ON' : 'OFF'}</button>
        <button class="btn btn--sm btn--toggle ${labelsOn ? 'is-on' : ''}" id="btn-labels">Labels: ${labelsOn ? 'ON' : 'OFF'}</button>
        <button class="btn btn--sm btn--toggle ${soundOn ? 'is-on' : ''}" id="btn-sound">Sound: ${soundOn ? 'ON' : 'OFF'}</button>
      </div>
    `;

    toolbar.querySelector('#btn-new-hand').addEventListener('click', () => startNewHand(true));
    toolbar.querySelector('#btn-undo').addEventListener('click', () => {
      clearAITimer();
      if (game.undo()) {
        revealOnDemand = false;
        hoveredTileType = null;
        playSound('clack', getSoundEnabled());
        render();
        scheduleAIIfNeeded();
      }
    });
    toolbar.querySelector('#sel-variant').addEventListener('change', (e) => {
      clearAITimer();
      hoveredTileType = null;
      revealOnDemand = false;
      roundModalShown = false;
      roundModal.classList.add('hidden');
      game.setVariant(e.target.value);
      render();
      scheduleAIIfNeeded();
    });
    toolbar.querySelector('#sel-tutor').addEventListener('change', (e) => {
      tutorLevel = e.target.value;
      game.setSeatTutorLevel(0, tutorLevel);
      revealOnDemand = false;
      render();
    });
    toolbar.querySelector('#sel-speed').addEventListener('change', (e) => {
      aiSpeedMs = Number(e.target.value);
    });
    toolbar.querySelector('#btn-autosort').addEventListener('click', () => {
      autoSort = !autoSort;
      render();
    });
    toolbar.querySelector('#btn-labels').addEventListener('click', () => {
      setBeginnerLabels(!labelsOn);
      render();
    });
    toolbar.querySelector('#btn-sound').addEventListener('click', () => {
      setSoundEnabled(!soundOn);
      renderToolbar();
    });
  }

  function render() {
    const analysis = game.getHumanTutorAnalysis();
    const gameView = buildGameView();
    const pendingClaims =
      game.state.phase === 'claim_window' && game.state.pendingClaims
        ? game.state.pendingClaims.humanPending[0] || null
        : null;
    const selfActions =
      game.state.phase === 'player_turn' && game.state.currentPlayer === 0
        ? game.getSelfActions(0)
        : { canWin: false, concealedKongs: [], addedKongs: [] };

    renderToolbar();

    renderMahjongTable(tableFelt, {
      gameView,
      perspectiveSeat: 0,
      tutorLevel,
      revealedOnDemand: revealOnDemand,
      autoSort,
      showLabels: getBeginnerLabels(),
      showRoleBadges: false,
      analysis,
      selfActions,
      pendingClaims,
      onHoverTile(tileType) {
        hoveredTileType = tileType;
        renderHoverPreviewSlot(tutorPanel, {
          analysis,
          tutorLevel,
          revealedOnDemand: revealOnDemand,
          hoveredTileType,
        });
      },
      onDiscard(tile) {
        hoveredTileType = null;
        revealOnDemand = false;
        if (game.discardTile(tile.id, { byId: true, recordTutor: true, expectedSeat: 0 })) {
          if (game.state.phase === 'round_over') playSound('win', getSoundEnabled());
          else if (game.state.phase === 'claim_window') playSound('claim', getSoundEnabled());
          else playSound('clack', getSoundEnabled());
          render();
          scheduleAIIfNeeded();
        }
      },
      onClaim(action, chowOpt) {
        hoveredTileType = null;
        revealOnDemand = false;
        game.resolveHumanClaim(action, chowOpt);
        if (game.state.phase === 'round_over') playSound('win', getSoundEnabled());
        else playSound('claim', getSoundEnabled());
        render();
        scheduleAIIfNeeded();
      },
      onSelfWin() {
        game.declareSelfWin(0);
        playSound('win', getSoundEnabled());
        render();
      },
      onConcealedKong(t) {
        game.declareConcealedKong(t, 0);
        playSound('claim', getSoundEnabled());
        render();
      },
      onAddedKong(t) {
        game.declareAddedKong(t, 0);
        playSound('claim', getSoundEnabled());
        render();
      },
    });

    renderTutorSidebar(tutorPanel, {
      tutorLevel,
      revealedOnDemand: revealOnDemand,
      analysis,
      openMeldsCount: game.state.players[0].openMelds.length,
      hoveredTileType,
      onRevealHint() {
        revealOnDemand = true;
        render();
      },
    });

    if (game.state.phase === 'round_over') {
      if (!roundModalShown) {
        roundModalShown = true;
        const reviewData = game.getGameReviewForSeat(0);
        if (onSaveReview && reviewData && reviewData.moves.length > 0) onSaveReview(reviewData);
        renderRoundOverModal(roundModal, {
          gameView,
          perspectiveSeat: 0,
          reviewData,
          onOpenReview,
          onClose: () => roundModal.classList.add('hidden'),
          onNextHand: () => startNewHand(true),
        });
      }
    } else {
      roundModal.classList.add('hidden');
      roundModalShown = false;
    }
  }

  render();
  scheduleAIIfNeeded();

  return {
    el: root,
    refresh: render,
    getCurrentReview() {
      return game.getGameReviewForSeat(0);
    },
    onShow() {
      render();
      scheduleAIIfNeeded();
    },
    onHide() {
      clearAITimer();
    },
  };
}

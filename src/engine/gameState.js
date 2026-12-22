import {
  createWall,
  sortTiles,
  tilesToCounts,
  isSuitTile,
  isBonusTile,
  formatTileName,
  formatShortName,
  WIND_NAMES,
} from './tiles.js';
import {
  calculateShanten,
  isWinningHand,
  scoreWinningHand,
  scoreSingaporeHand,
  evaluateSingaporeBonusTai,
  getSingaporeLiveTai,
  analyzeHandGroups,
} from './handEval.js';
import {
  evaluateDiscards,
  evaluateClaim,
  getVisibleCounts,
  summarizeHandDetails,
} from './tutor.js';
import {
  classifyDiscardMove,
  classifyClaimMove,
  buildGameReview,
} from './gameReview.js';
import { normalizeTutorLevel } from './tutorLevels.js';

export const SEAT_NAMES = ['You', 'Right', 'Across', 'Left'];

const CLAIM_PRIORITY = { win: 3, kong: 2, pong: 2, chow: 1, pass: 0 };

function cloneState(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function defaultSeatConfig() {
  return [
    { isHuman: true, name: 'You', tutorLevel: 'full' },
    { isHuman: false, name: null, tutorLevel: 'off' },
    { isHuman: false, name: null, tutorLevel: 'off' },
    { isHuman: false, name: null, tutorLevel: 'off' },
  ];
}

export class MahjongGame {
  constructor(options = {}) {
    this.rng = options.rng || Math.random;
    this.variant = options.variant === 'singapore' ? 'singapore' : 'classic';
    this.minTai = options.minTai ?? 1;
    this.maxTai = options.maxTai ?? 5;
    this.wallReserve = this.variant === 'singapore' ? 15 : 0;
    this.roundWind = options.roundWind ?? 0; // 0 = East round
    this.dealer = options.dealer ?? 0; // Seat 0 starts as East/Dealer
    this.scores = options.scores ? options.scores.slice() : [2000, 2000, 2000, 2000];
    this.roundNumber = options.roundNumber ?? 1;
    this.aiSkill = options.aiSkill ?? 0.85; // Slight softness for fun beginner pace
    this.seatConfig = this._normalizeSeatConfig(options.seatConfig);
    this.undoStack = [];
    this.decisionLogBySeat = [[], [], [], []];
    this.decisionLog = this.decisionLogBySeat[0];
    this.reviewLogBySeat = [[], [], [], []];
    this.lastHumanFeedbackBySeat = [null, null, null, null];
    this.startNewRound({ advanceDealer: false });
  }

  getPlayableWallCount() {
    return Math.max(0, this.state.wall.length - this.wallReserve);
  }

  _shantenOptions() {
    return { allowSevenPairs: this.variant !== 'singapore' };
  }

  _unitLabel() {
    return this.variant === 'singapore' ? 'Tai' : 'Fan';
  }

  setVariant(variant) {
    this.variant = variant === 'singapore' ? 'singapore' : 'classic';
    this.wallReserve = this.variant === 'singapore' ? 15 : 0;
    this.startNewRound({ advanceDealer: false });
  }

  _normalizeSeatConfig(cfg) {
    const base = defaultSeatConfig();
    if (!Array.isArray(cfg) || cfg.length !== 4) return base;
    return cfg.map((entry, seat) => {
      const isHuman = Boolean(entry && entry.isHuman);
      const rawName = entry && typeof entry.name === 'string' ? entry.name.trim() : '';
      return {
        isHuman,
        name: rawName || (isHuman ? (seat === 0 ? 'You' : `Player ${seat + 1}`) : null),
        tutorLevel: isHuman ? normalizeTutorLevel(entry.tutorLevel, 'full') : 'off',
      };
    });
  }

  getHumanSeats() {
    return this.state.players.filter((p) => p.isHuman).map((p) => p.seat);
  }

  isAISeat(seat) {
    const p = this.state.players[seat];
    return !p || !p.isHuman;
  }

  setSeatTutorLevel(seat, level) {
    const norm = normalizeTutorLevel(level, 'full');
    if (this.seatConfig[seat]) this.seatConfig[seat].tutorLevel = norm;
    if (this.state && this.state.players[seat]) {
      this.state.players[seat].tutorLevel = norm;
    }
  }

  startNewRound({ advanceDealer = true } = {}) {
    if (advanceDealer) {
      this.dealer = (this.dealer + 1) % 4;
      this.roundNumber += 1;
      if (this.dealer === 0) {
        this.roundWind = (this.roundWind + 1) % 4;
      }
    }

    const wall = createWall(this.rng, { includeSingaporeBonus: this.variant === 'singapore' });
    const players = [];
    for (let seat = 0; seat < 4; seat++) {
      const seatWind = (seat - this.dealer + 4) % 4;
      const cfg = this.seatConfig[seat];
      players.push({
        seat,
        name: cfg.isHuman ? (cfg.name || `Player ${seat + 1}`) : (cfg.name || `${WIND_NAMES[seatWind]} AI`),
        isHuman: cfg.isHuman,
        tutorLevel: cfg.tutorLevel,
        seatWind,
        hand: [],
        openMelds: [],
        bonusTiles: [],
        awardedBites: [],
        discards: [],
      });
    }

    // Deal 13 tiles each
    for (let r = 0; r < 13; r++) {
      for (let seat = 0; seat < 4; seat++) {
        players[seat].hand.push(wall.shift());
      }
    }

    this.state = {
      wall,
      players,
      currentPlayer: this.dealer,
      drawnTile: null,
      lastDrawWasReplacement: false,
      phase: 'player_turn', // 'player_turn' | 'claim_window' | 'round_over'
      lastDiscard: null, // { tile, fromSeat }
      pendingClaims: null, // { humanPending, humanResponses, aiDecisions, humanOptions }
      winnerInfo: null, // { seat, isSelfDraw, winTile, scoreResult, isDraw, takeaways, takeawaysBySeat }
      eventBanner: '',
      turnNumber: 1,
      recentEvents: [],
    };

    this.undoStack = [];
    this.decisionLogBySeat = [[], [], [], []];
    this.decisionLog = this.decisionLogBySeat[0];
    this.reviewLogBySeat = [[], [], [], []];
    this.lastHumanFeedbackBySeat = [null, null, null, null];

    // Replace any Flowers, Seasons, or Animals dealt in initial 13-tile hands (Singapore mode)
    const biteNotices = [];
    if (this.variant === 'singapore') {
      for (let offset = 0; offset < 4; offset++) {
        const seat = (this.dealer + offset) % 4;
        const notes = this._replaceBonusTilesInHand(seat);
        biteNotices.push(...notes);
      }
    }
    for (let seat = 0; seat < 4; seat++) {
      players[seat].hand = sortTiles(players[seat].hand);
    }

    // Dealer draws 14th tile immediately (replacing any bonus tile automatically)
    this._drawTileForCurrent(false);
    const startNote = `${this.state.players[this.dealer].name} is East (Dealer) and starts with 14 tiles${this.variant === 'singapore' ? ' (Singapore 148-tile rules)' : ''}.`;
    this.state.eventBanner = biteNotices.length > 0 ? `${startNote} ${biteNotices[0]}` : startNote;
  }

  _checkInstantBites(seat) {
    if (this.variant !== 'singapore') return [];
    const player = this.state.players[seat];
    const bonusEval = evaluateSingaporeBonusTai(player.bonusTiles, player.seatWind);
    const notices = [];
    for (const bite of bonusEval.instantBites) {
      if (player.awardedBites.includes(bite.id)) continue;
      player.awardedBites.push(bite.id);
      for (let s = 0; s < 4; s++) {
        if (s === seat) continue;
        this.scores[s] -= bite.amountPerOpponent;
        this.scores[seat] += bite.amountPerOpponent;
      }
      notices.push(`Instant Bite! ${player.name}: ${bite.label} (+${bite.amountPerOpponent} from each player)!`);
    }
    return notices;
  }

  _replaceBonusTilesInHand(seat) {
    if (this.variant !== 'singapore') return [];
    const player = this.state.players[seat];
    const notices = [];
    let replacedAny = true;
    while (replacedAny) {
      replacedAny = false;
      const bonusIdx = player.hand.findIndex((t) => isBonusTile(t.type));
      if (bonusIdx !== -1) {
        const [bonus] = player.hand.splice(bonusIdx, 1);
        player.bonusTiles.push(bonus);
        if (this.state.wall.length > 0) {
          const replacement = this.state.wall.pop();
          player.hand.push(replacement);
        }
        replacedAny = true;
      }
    }
    notices.push(...this._checkInstantBites(seat));
    return notices;
  }

  _awardInstantKongPayout(seat, isConcealed) {
    if (this.variant !== 'singapore') return '';
    const amount = isConcealed ? 20 : 10;
    for (let s = 0; s < 4; s++) {
      if (s === seat) continue;
      this.scores[s] -= amount;
      this.scores[seat] += amount;
    }
    return ` (+${amount} Kong bonus from each!)`;
  }

  getSnapshot() {
    return cloneState(this.state);
  }

  saveUndoPoint() {
    this.undoStack.push({
      state: cloneState(this.state),
      decisionLogBySeat: cloneState(this.decisionLogBySeat),
      reviewLogBySeat: cloneState(this.reviewLogBySeat),
      lastHumanFeedbackBySeat: cloneState(this.lastHumanFeedbackBySeat),
    });
    if (this.undoStack.length > 30) {
      this.undoStack.shift();
    }
  }

  canUndo() {
    return (
      this.getHumanSeats().length === 1 &&
      this.undoStack.length > 0 &&
      this.state.phase !== 'round_over'
    );
  }

  undo() {
    if (this.undoStack.length === 0) return false;
    const prev = this.undoStack.pop();
    this.state = prev.state;
    this.decisionLogBySeat = prev.decisionLogBySeat;
    this.decisionLog = this.decisionLogBySeat[0];
    this.reviewLogBySeat = prev.reviewLogBySeat || [[], [], [], []];
    this.lastHumanFeedbackBySeat = prev.lastHumanFeedbackBySeat;
    this.state.eventBanner = 'Undid last move — try another play!';
    return true;
  }

  getVisibleCountsForSeat(seat) {
    const visible = [];
    for (const tile of this.state.players[seat].hand) visible.push(tile);
    for (const p of this.state.players) {
      for (const m of p.openMelds) {
        for (const tile of m.tiles) visible.push(tile);
      }
      for (const tile of p.discards) visible.push(tile);
    }
    return getVisibleCounts(visible);
  }

  _drawTileForCurrent(fromBack = false) {
    // Normal draws respect the 15-tile dead wall reserve in Singapore mode
    if (!fromBack && this.state.wall.length <= this.wallReserve) {
      this._finishAsDraw();
      return false;
    }
    if (fromBack && this.state.wall.length === 0) {
      this._finishAsDraw();
      return false;
    }

    const player = this.state.players[this.state.currentPlayer];
    let tile = fromBack ? this.state.wall.pop() : this.state.wall.shift();
    let usedReplacement = fromBack;
    const bonusNotes = [];

    // Automatically reveal and replace any drawn Flower / Season / Animal tile (Singapore mode)
    while (this.variant === 'singapore' && isBonusTile(tile.type)) {
      player.bonusTiles.push(tile);
      bonusNotes.push(`${player.name} drew ${formatTileName(tile.type)}!`);
      const biteNotes = this._checkInstantBites(player.seat);
      bonusNotes.push(...biteNotes);
      if (this.state.wall.length === 0) {
        this._finishAsDraw();
        return false;
      }
      tile = this.state.wall.pop();
      usedReplacement = true;
    }

    player.hand.push(tile);
    this.state.drawnTile = tile;
    this.state.lastDrawWasReplacement = usedReplacement;
    this.state.phase = 'player_turn';
    this.state.pendingClaims = null;
    if (bonusNotes.length > 0) {
      this.state.eventBanner = bonusNotes[bonusNotes.length - 1];
    }
    return true;
  }

  _buildOutcomeForSeat(seat) {
    const info = this.state.winnerInfo;
    if (!info || this.state.phase !== 'round_over') {
      return { status: 'in_progress', label: 'Current Hand' };
    }
    if (info.isDraw) {
      return { status: 'draw', label: 'Exhaustive Draw' };
    }
    const unit = this._unitLabel();
    const val = info.scoreResult
      ? (info.scoreResult.totalTai !== undefined ? info.scoreResult.totalTai : info.scoreResult.totalFan)
      : 0;
    if (info.seat === seat) {
      return { status: 'won', label: `Won (${val} ${unit})` };
    }
    const winnerName = this.state.players[info.seat]?.name || 'Opponent';
    return { status: 'lost', label: `${winnerName} Won (${val} ${unit})` };
  }

  getGameReviewForSeat(seat = 0) {
    const p = this.state.players[seat];
    if (!p) return null;
    const scoreDelta =
      this.state.winnerInfo && Array.isArray(this.state.winnerInfo.scoreDeltas)
        ? this.state.winnerInfo.scoreDeltas[seat] || 0
        : 0;
    return buildGameReview({
      id: `${this.variant}-r${this.roundNumber}-s${seat}-${Date.now()}`,
      moves: cloneState(this.reviewLogBySeat[seat] || []),
      outcome: this._buildOutcomeForSeat(seat),
      variant: this.variant,
      roundWind: this.roundWind,
      roundNumber: this.roundNumber,
      seatWind: p.seatWind,
      playerName: p.name,
      scoreDelta,
    });
  }

  _finishAsDraw() {
    const takeawaysBySeat = this._buildAllRoundTakeaways();
    this.state.phase = 'round_over';
    this.state.drawnTile = null;
    this.state.pendingClaims = null;
    this.state.winnerInfo = {
      isDraw: true,
      seat: null,
      isSelfDraw: false,
      winTile: null,
      scoreResult: null,
      takeaways: takeawaysBySeat[0],
      takeawaysBySeat,
    };
    this.state.winnerInfo.reviewsBySeat = [0, 1, 2, 3].map((s) => this.getGameReviewForSeat(s));
    this.state.eventBanner = 'Wall is empty — Exhaustive Draw! No winner this hand.';
  }

  _finishAsWin({ winnerSeat, winTile, isSelfDraw, fromSeat = null }) {
    const winner = this.state.players[winnerSeat];
    const isReplacementWin = isSelfDraw && Boolean(this.state.lastDrawWasReplacement);
    const scoreResult =
      this.variant === 'singapore'
        ? scoreSingaporeHand({
            concealedTiles: winner.hand,
            openMelds: winner.openMelds,
            bonusTiles: winner.bonusTiles,
            winTile,
            isSelfDraw,
            isReplacementWin,
            seatWind: winner.seatWind,
            roundWind: this.roundWind,
            maxTai: this.maxTai,
          })
        : scoreWinningHand({
            concealedTiles: winner.hand,
            openMelds: winner.openMelds,
            winTile,
            isSelfDraw,
            seatWind: winner.seatWind,
            roundWind: this.roundWind,
          });

    const points = scoreResult ? scoreResult.points : (this.variant === 'singapore' ? 40 : 100);
    const scoreDeltas = [0, 0, 0, 0];
    if (isSelfDraw) {
      const share = Math.round(points / 2);
      for (let s = 0; s < 4; s++) {
        if (s === winnerSeat) continue;
        scoreDeltas[s] -= share;
        scoreDeltas[winnerSeat] += share;
      }
    } else if (fromSeat !== null) {
      scoreDeltas[fromSeat] -= points;
      scoreDeltas[winnerSeat] += points;
    }
    for (let s = 0; s < 4; s++) {
      this.scores[s] += scoreDeltas[s];
    }

    const takeawaysBySeat = this._buildAllRoundTakeaways();
    this.state.phase = 'round_over';
    this.state.pendingClaims = null;
    this.state.winnerInfo = {
      isDraw: false,
      seat: winnerSeat,
      fromSeat,
      isSelfDraw,
      winTile,
      scoreResult,
      scoreDeltas,
      takeaways: takeawaysBySeat[0],
      takeawaysBySeat,
    };
    this.state.winnerInfo.reviewsBySeat = [0, 1, 2, 3].map((s) => this.getGameReviewForSeat(s));
    const label = this.variant === 'singapore' && scoreResult ? ` (${scoreResult.totalTai} Tai)` : '';
    this.state.eventBanner = `${winner.name} wins by ${isSelfDraw ? 'Self-Draw' : `claiming ${formatTileName(winTile.type)}`}${label} (+${points} pts)!`;
  }

  _buildAllRoundTakeaways() {
    return [0, 1, 2, 3].map((seat) => this._buildRoundTakeaways(seat));
  }

  _buildRoundTakeaways(seat = 0) {
    const log = this.decisionLogBySeat[seat] || [];
    if (log.length === 0) {
      return ['Play a few turns to get personalized coaching feedback after each hand.'];
    }
    const optimal = log.filter((d) => d.wasOptimal).length;
    const pct = Math.round((optimal / log.length) * 100);
    const notes = [`Efficiency score: you matched the Tutor's top discard on ${optimal}/${log.length} turns (${pct}%).`];

    const biggestMiss = log
      .filter((d) => !d.wasOptimal)
      .sort((a, b) => (b.ukeireLoss || 0) - (a.ukeireLoss || 0))[0];
    if (biggestMiss) {
      notes.push(
        `Biggest opportunity: on turn ${biggestMiss.turn}, discarding ${formatShortName(biggestMiss.bestType)} instead of ${formatShortName(biggestMiss.chosenType)} kept ${biggestMiss.bestUkeire} live draws vs. ${biggestMiss.chosenUkeire}.`
      );
    } else {
      notes.push('Awesome consistency — every discard maximized your chances to reach Ready!');
    }
    return notes;
  }

  canSeatWin(seat, extraTile = null, { isSelfDraw = false } = {}) {
    const player = this.state.players[seat];
    const tiles = extraTile ? [...player.hand, extraTile] : player.hand;
    if (this.variant === 'singapore') {
      if (!isWinningHand(tiles, player.openMelds, { allowSevenPairs: false })) return false;
      const scored = scoreSingaporeHand({
        concealedTiles: tiles,
        openMelds: player.openMelds,
        bonusTiles: player.bonusTiles,
        winTile: extraTile || this.state.drawnTile,
        isSelfDraw,
        isReplacementWin: isSelfDraw && Boolean(this.state.lastDrawWasReplacement),
        seatWind: player.seatWind,
        roundWind: this.roundWind,
        maxTai: this.maxTai,
      });
      return Boolean(scored && scored.rawTai >= this.minTai);
    }
    return isWinningHand(tiles, player.openMelds);
  }

  // Legal self-turn actions (win, concealed kong, added kong)
  getSelfActions(seat = this.state.currentPlayer) {
    if (this.state.phase !== 'player_turn' || seat !== this.state.currentPlayer) {
      return { canWin: false, concealedKongs: [], addedKongs: [] };
    }
    const player = this.state.players[seat];
    const canWin = this.canSeatWin(seat, null, { isSelfDraw: true });

    const counts = tilesToCounts(player.hand);
    const concealedKongs = [];
    for (let t = 0; t < 34; t++) {
      if (counts[t] === 4) concealedKongs.push(t);
    }

    const addedKongs = [];
    for (let i = 0; i < player.openMelds.length; i++) {
      const m = player.openMelds[i];
      if (m.type === 'pong') {
        const pongType = m.tiles[0].type;
        if (counts[pongType] >= 1) {
          addedKongs.push({ meldIndex: i, type: pongType });
        }
      }
    }

    return {
      canWin,
      concealedKongs: this.state.wall.length > 0 ? concealedKongs : [],
      addedKongs: this.state.wall.length > 0 ? addedKongs : [],
    };
  }

  declareSelfWin(seat = this.state.currentPlayer) {
    const actions = this.getSelfActions(seat);
    if (!actions.canWin) return false;
    const player = this.state.players[seat];
    const winTile = this.state.drawnTile || player.hand[player.hand.length - 1];
    if (player.isHuman) {
      this.reviewLogBySeat[seat].push({
        kind: 'self_win',
        turn: this.state.turnNumber,
        shortLabel: `WIN ${formatShortName(winTile.type)}`,
        grade: 'best',
        accuracy: 100,
        shantenAfter: -1,
        headline: `Self-Draw Win on ${formatTileName(winTile.type)}!`,
        coachNote: 'Declared Self-Draw Win (Zimo) right on time!',
        hand: player.hand.map((t) => ({ id: t.id, type: t.type })),
        drawnTileId: winTile.id,
        openMelds: cloneState(player.openMelds),
        bonusTiles: cloneState(player.bonusTiles),
        chosenTileId: winTile.id,
        chosenType: winTile.type,
        bestType: winTile.type,
      });
    }
    this._finishAsWin({ winnerSeat: seat, winTile, isSelfDraw: true });
    return true;
  }

  declareConcealedKong(tileType, seat = this.state.currentPlayer) {
    const actions = this.getSelfActions(seat);
    if (!actions.concealedKongs.includes(tileType)) return false;
    if (this.state.players[seat].isHuman && this.getHumanSeats().length === 1) {
      this.saveUndoPoint();
    }
    const player = this.state.players[seat];
    const tiles = [];
    const remaining = [];
    for (const tile of player.hand) {
      if (tile.type === tileType && tiles.length < 4) tiles.push(tile);
      else remaining.push(tile);
    }
    player.hand = remaining;
    player.openMelds.push({ type: 'kong', tiles, concealed: true, fromSeat: seat });
    const bonusNote = this._awardInstantKongPayout(seat, true);
    this.state.eventBanner = `${player.name} declared a Concealed Kong of ${formatTileName(tileType)}!${bonusNote} Drawing replacement tile.`;
    this._drawTileForCurrent(true);
    return true;
  }

  declareAddedKong(tileType, seat = this.state.currentPlayer) {
    const actions = this.getSelfActions(seat);
    const target = actions.addedKongs.find((k) => k.type === tileType);
    if (!target) return false;
    if (this.state.players[seat].isHuman && this.getHumanSeats().length === 1) {
      this.saveUndoPoint();
    }
    const player = this.state.players[seat];
    const idx = player.hand.findIndex((t) => t.type === tileType);
    if (idx === -1) return false;
    const [added] = player.hand.splice(idx, 1);
    player.openMelds[target.meldIndex].type = 'kong';
    player.openMelds[target.meldIndex].tiles.push(added);
    const bonusNote = this._awardInstantKongPayout(seat, false);
    this.state.eventBanner = `${player.name} upgraded ${formatTileName(tileType)} Pong to a Kong!${bonusNote} Drawing replacement tile.`;
    this._drawTileForCurrent(true);
    return true;
  }

  // Compute legal claims for `seat` against `discardTile` from `fromSeat`
  getLegalClaimsForSeat(seat, discardTile, fromSeat) {
    if (seat === fromSeat) return { hasAny: false, win: false, kong: false, pong: false, chows: [] };
    const player = this.state.players[seat];
    const t = discardTile.type;
    const counts = tilesToCounts(player.hand);

    const win = this.canSeatWin(seat, discardTile, { isSelfDraw: false });
    const pong = counts[t] >= 2;
    const kong = counts[t] >= 3 && this.state.wall.length > 0;

    // Chow is strictly ONLY allowed from the player to your left ((fromSeat + 1) % 4 === seat)
    const chows = [];
    if ((fromSeat + 1) % 4 === seat && isSuitTile(t)) {
      const suitStart = Math.floor(t / 9) * 9;
      const r = t - suitStart;
      // [t-2, t-1, t]
      if (r >= 2 && counts[t - 2] >= 1 && counts[t - 1] >= 1) {
        chows.push([t - 2, t - 1, t]);
      }
      // [t-1, t, t+1]
      if (r >= 1 && r <= 7 && counts[t - 1] >= 1 && counts[t + 1] >= 1) {
        chows.push([t - 1, t, t + 1]);
      }
      // [t, t+1, t+2]
      if (r <= 6 && counts[t + 1] >= 1 && counts[t + 2] >= 1) {
        chows.push([t, t + 1, t + 2]);
      }
    }

    const hasAny = win || kong || pong || chows.length > 0;
    return { hasAny, win, kong, pong, chows };
  }

  discardTile(tileIdOrType, { byId = true, recordTutor = true, expectedSeat = null } = {}) {
    if (this.state.phase !== 'player_turn') return false;
    const seat = this.state.currentPlayer;
    if (expectedSeat !== null && expectedSeat !== seat) return false;
    const player = this.state.players[seat];

    const idx = byId
      ? player.hand.findIndex((t) => t.id === tileIdOrType)
      : player.hand.findIndex((t) => t.type === tileIdOrType);
    if (idx === -1) return false;

    const discarded = player.hand[idx];

    // Record human efficiency before mutating hand
    if (player.isHuman && recordTutor) {
      if (this.getHumanSeats().length === 1) {
        this.saveUndoPoint();
      }
      const vis = this.getVisibleCountsForSeat(seat);
      const evalRes = evaluateDiscards(player.hand, player.openMelds, vis, this._shantenOptions());
      const chosen = evalRes.recommendations.find((r) => r.type === discarded.type);
      const best = evalRes.bestOption;
      if (chosen && best) {
        const shantenLoss = Math.max(0, chosen.shanten - best.shanten);
        const ukeireLoss = (shantenLoss > 0 ? 20 * shantenLoss : 0) + Math.max(0, best.ukeire - chosen.ukeire);
        this.decisionLogBySeat[seat].push({
          turn: this.state.turnNumber,
          chosenType: chosen.type,
          bestType: best.type,
          chosenUkeire: chosen.ukeire,
          bestUkeire: best.ukeire,
          wasOptimal: chosen.isBest,
          ukeireLoss,
        });
        this.lastHumanFeedbackBySeat[seat] = {
          turn: this.state.turnNumber,
          wasOptimal: chosen.isBest,
          chosenType: chosen.type,
          chosenName: chosen.name,
          bestType: best.type,
          bestName: best.name,
          chosenUkeire: chosen.ukeire,
          bestUkeire: best.ukeire,
          shantenLoss,
          ukeireDiff: Math.max(0, best.ukeire - chosen.ukeire),
          reason: chosen.isBest
            ? `Nice discard! ${chosen.name} matched the Tutor's top pick.`
            : shantenLoss > 0
              ? `Discarding ${chosen.name} stepped back ${shantenLoss} tile away compared to ${best.name} (${best.ukeire} live draws).`
              : `Discarding ${chosen.name} kept ${chosen.ukeire} live draws vs. ${best.name} (${best.ukeire} live draws).`,
        };
        const reviewClass = classifyDiscardMove({
          chosenType: chosen.type,
          chosenShanten: chosen.shanten,
          chosenUkeire: chosen.ukeire,
          bestType: best.type,
          bestShanten: best.shanten,
          bestUkeire: best.ukeire,
          bestReason: best.reason,
        });
        this.reviewLogBySeat[seat].push({
          kind: 'discard',
          turn: this.state.turnNumber,
          shortLabel: `Discard ${formatShortName(chosen.type)}`,
          ...reviewClass,
          shantenAfter: chosen.shanten,
          hand: player.hand.map((t) => ({ id: t.id, type: t.type })),
          drawnTileId: this.state.drawnTile ? this.state.drawnTile.id : null,
          openMelds: cloneState(player.openMelds),
          bonusTiles: cloneState(player.bonusTiles),
          chosenTileId: discarded.id,
          chosenType: chosen.type,
          chosenShanten: chosen.shanten,
          chosenUkeire: chosen.ukeire,
          chosenImproving: chosen.improvingTiles.slice(0, 8),
          bestType: best.type,
          bestShanten: best.shanten,
          bestUkeire: best.ukeire,
          bestImproving: best.improvingTiles.slice(0, 8),
        });
      }
    }

    player.hand.splice(idx, 1);
    player.hand = sortTiles(player.hand);
    player.discards.push(discarded);
    this.state.drawnTile = null;
    this.state.lastDiscard = { tile: discarded, fromSeat: seat };
    this.state.turnNumber += 1;

    this._openClaimWindow(discarded, seat);
    return true;
  }

  _maxPriorityForLegal(legal) {
    if (!legal || !legal.hasAny) return 0;
    if (legal.win) return CLAIM_PRIORITY.win;
    if (legal.kong || legal.pong) return CLAIM_PRIORITY.pong;
    return CLAIM_PRIORITY.chow;
  }

  _openClaimWindow(discardTile, fromSeat) {
    const aiDecisions = [];
    const rawHumanPending = {};

    for (let offset = 1; offset <= 3; offset++) {
      const seat = (fromSeat + offset) % 4;
      const legal = this.getLegalClaimsForSeat(seat, discardTile, fromSeat);
      if (!legal.hasAny) continue;

      if (this.state.players[seat].isHuman) {
        rawHumanPending[seat] = legal;
        continue;
      }

      const vis = this.getVisibleCountsForSeat(seat);
      const advice = evaluateClaim({
        concealedTiles: this.state.players[seat].hand,
        openMelds: this.state.players[seat].openMelds,
        discardTile,
        claimOptions: legal,
        visibleCounts: vis,
        seatWind: this.state.players[seat].seatWind,
        roundWind: this.roundWind,
        allowSevenPairs: this.variant !== 'singapore',
        unitLabel: this._unitLabel(),
      });

      if (advice.recommendedAction !== 'pass') {
        aiDecisions.push({
          seat,
          action: advice.recommendedAction,
          option: advice.recommendedOption,
          offset,
        });
      }
    }

    aiDecisions.sort((a, b) => {
      if (CLAIM_PRIORITY[b.action] !== CLAIM_PRIORITY[a.action]) {
        return CLAIM_PRIORITY[b.action] - CLAIM_PRIORITY[a.action];
      }
      return a.offset - b.offset;
    });

    const topAI = aiDecisions[0] || null;
    const topAIPriority = topAI ? CLAIM_PRIORITY[topAI.action] : 0;

    // Only ask humans whose best legal claim is at or above the highest AI claim priority
    const humanPending = {};
    const preemptedHumans = [];
    for (const [seatStr, legal] of Object.entries(rawHumanPending)) {
      const seat = Number(seatStr);
      const maxP = this._maxPriorityForLegal(legal);
      if (!topAI || maxP >= topAIPriority) {
        humanPending[seat] = legal;
      } else {
        preemptedHumans.push(seat);
      }
    }

    const pendingSeats = Object.keys(humanPending).map(Number);
    if (pendingSeats.length > 0) {
      this.state.phase = 'claim_window';
      this.state.pendingClaims = {
        humanPending,
        humanResponses: {},
        aiDecisions,
        humanOptions: humanPending[0] || null, // back-compat helper
      };
      const names = pendingSeats.map((s) => this.state.players[s].name).join(' & ');
      this.state.eventBanner = `${this.state.players[fromSeat].name} discarded ${formatTileName(discardTile.type)} — waiting on ${names} to claim!`;
      return;
    }

    if (topAI) {
      let note = '';
      if (preemptedHumans.length > 0) {
        note = ` (${this.state.players[topAI.seat].name}'s ${topAI.action.toUpperCase()} outranks a lower claim!)`;
      }
      this._executeClaim(topAI.seat, topAI.action, topAI.option, note);
    } else {
      this._advanceTurnAfterPass(fromSeat);
    }
  }

  getPendingClaimSeats() {
    if (this.state.phase !== 'claim_window' || !this.state.pendingClaims) return [];
    const { humanPending, humanResponses } = this.state.pendingClaims;
    const fromSeat = this.state.lastDiscard.fromSeat;
    return Object.keys(humanPending)
      .map(Number)
      .filter((seat) => !(seat in humanResponses))
      .sort((a, b) => ((a - fromSeat + 4) % 4) - ((b - fromSeat + 4) % 4));
  }

  _canUndecidedBeat(bestClaim, undecidedSeats, humanPending, fromSeat) {
    if (undecidedSeats.length === 0) return false;
    const bestPrio = bestClaim ? CLAIM_PRIORITY[bestClaim.action] : 0;
    const bestOffset = bestClaim ? bestClaim.offset : 99;
    for (const seat of undecidedSeats) {
      const maxP = this._maxPriorityForLegal(humanPending[seat]);
      const offset = (seat - fromSeat + 4) % 4;
      if (maxP > bestPrio) return true;
      if (maxP === bestPrio && maxP > 0 && offset < bestOffset) return true;
    }
    return false;
  }

  submitClaimResponse(seat, action, chowOption = null) {
    if (this.state.phase !== 'claim_window' || !this.state.pendingClaims) return false;
    const { humanPending, humanResponses, aiDecisions } = this.state.pendingClaims;
    const legal = humanPending[seat];
    if (!legal || seat in humanResponses) return false;

    if (action !== 'pass') {
      if (action === 'win' && !legal.win) return false;
      if (action === 'kong' && !legal.kong) return false;
      if (action === 'pong' && !legal.pong) return false;
      if (action === 'chow') {
        const match = legal.chows.find(
          (c) => chowOption && c.length === 3 && c[0] === chowOption[0] && c[1] === chowOption[1] && c[2] === chowOption[2]
        );
        if (!match) return false;
        chowOption = match;
      } else {
        chowOption = null;
      }
    }

    if (this.getHumanSeats().length === 1) {
      this.saveUndoPoint();
    }

    const claimPlayer = this.state.players[seat];
    if (claimPlayer && claimPlayer.isHuman) {
      const vis = this.getVisibleCountsForSeat(seat);
      const advice = evaluateClaim({
        concealedTiles: claimPlayer.hand,
        openMelds: claimPlayer.openMelds,
        discardTile: this.state.lastDiscard.tile,
        claimOptions: legal,
        visibleCounts: vis,
        seatWind: claimPlayer.seatWind,
        roundWind: this.roundWind,
        allowSevenPairs: this.variant !== 'singapore',
        unitLabel: this._unitLabel(),
      });
      const discardType = this.state.lastDiscard.tile.type;
      const cls = classifyClaimMove({
        chosenAction: action,
        chosenOption: chowOption,
        legal,
        advice,
        discardType,
      });
      const curShanten = calculateShanten(claimPlayer.hand, claimPlayer.openMelds.length, this._shantenOptions()).shanten;
      this.reviewLogBySeat[seat].push({
        kind: 'claim',
        turn: this.state.turnNumber,
        shortLabel: `Call ${action === 'win' ? 'WIN' : action.toUpperCase()} ${formatShortName(discardType)}`,
        ...cls,
        shantenAfter: action === 'win' ? -1 : curShanten,
        hand: claimPlayer.hand.map((t) => ({ id: t.id, type: t.type })),
        openMelds: cloneState(claimPlayer.openMelds),
        bonusTiles: cloneState(claimPlayer.bonusTiles),
        discardTile: { id: this.state.lastDiscard.tile.id, type: discardType },
        fromPlayerName: this.state.players[this.state.lastDiscard.fromSeat]?.name || 'Opponent',
        chosenAction: action,
        chosenOption: chowOption ? chowOption.slice() : null,
        recommendedAction: advice.recommendedAction,
        recommendedOption: advice.recommendedOption ? advice.recommendedOption.slice() : null,
      });
    }

    const fromSeat = this.state.lastDiscard.fromSeat;
    const offset = (seat - fromSeat + 4) % 4;
    humanResponses[seat] = { seat, action, option: chowOption, offset };

    // Build list of all decided non-pass claims so far (humans + AIs)
    const decidedClaims = [
      ...aiDecisions,
      ...Object.values(humanResponses).filter((r) => r.action !== 'pass'),
    ].sort((a, b) => {
      if (CLAIM_PRIORITY[b.action] !== CLAIM_PRIORITY[a.action]) {
        return CLAIM_PRIORITY[b.action] - CLAIM_PRIORITY[a.action];
      }
      return a.offset - b.offset;
    });

    const bestSoFar = decidedClaims[0] || null;
    const undecidedSeats = this.getPendingClaimSeats();

    // If another undecided human can still outrank or tie-break ahead of bestSoFar, wait!
    if (this._canUndecidedBeat(bestSoFar, undecidedSeats, humanPending, fromSeat)) {
      const waitNames = undecidedSeats.map((s) => this.state.players[s].name).join(' & ');
      this.state.eventBanner = `Waiting on ${waitNames} to respond to ${formatTileName(this.state.lastDiscard.tile.type)}...`;
      return true;
    }

    if (!bestSoFar) {
      this._advanceTurnAfterPass(fromSeat);
      return true;
    }

    // Add educational note if someone's non-pass claim was outranked
    const losers = decidedClaims.slice(1);
    const note = losers.length > 0
      ? ` (${this.state.players[bestSoFar.seat].name}'s ${bestSoFar.action.toUpperCase()} has higher priority!)`
      : '';
    this._executeClaim(bestSoFar.seat, bestSoFar.action, bestSoFar.option, note);
    return true;
  }

  resolveHumanClaim(action, chowOption = null) {
    return this.submitClaimResponse(0, action, chowOption);
  }

  convertSeatToAI(seat) {
    const p = this.state.players[seat];
    if (!p || !p.isHuman) return false;
    p.isHuman = false;
    p.tutorLevel = 'off';
    p.name = `${WIND_NAMES[p.seatWind]} AI`;
    this.seatConfig[seat] = { isHuman: false, name: null, tutorLevel: 'off' };

    // If this seat had an unanswered claim in claim_window, resolve it using AI logic
    if (
      this.state.phase === 'claim_window' &&
      this.state.pendingClaims &&
      this.state.pendingClaims.humanPending[seat] &&
      !(seat in this.state.pendingClaims.humanResponses)
    ) {
      const legal = this.state.pendingClaims.humanPending[seat];
      const vis = this.getVisibleCountsForSeat(seat);
      const advice = evaluateClaim({
        concealedTiles: p.hand,
        openMelds: p.openMelds,
        discardTile: this.state.lastDiscard.tile,
        claimOptions: legal,
        visibleCounts: vis,
        seatWind: p.seatWind,
        roundWind: this.roundWind,
      });
      this.submitClaimResponse(seat, advice.recommendedAction, advice.recommendedOption);
    }
    return true;
  }

  _executeClaim(seat, action, chowOption = null, extraNote = '') {
    const { tile: discardTile, fromSeat } = this.state.lastDiscard;
    const claimer = this.state.players[seat];
    const discarder = this.state.players[fromSeat];

    if (action === 'win') {
      const popped = discarder.discards.pop();
      claimer.hand.push(popped || discardTile);
      this._finishAsWin({ winnerSeat: seat, winTile: popped || discardTile, isSelfDraw: false, fromSeat });
      return;
    }

    const claimedTile = discarder.discards.pop() || discardTile;

    if (action === 'pong') {
      const taken = [];
      const kept = [];
      for (const tile of claimer.hand) {
        if (tile.type === claimedTile.type && taken.length < 2) taken.push(tile);
        else kept.push(tile);
      }
      claimer.hand = sortTiles(kept);
      claimer.openMelds.push({
        type: 'pong',
        tiles: [...taken, claimedTile],
        concealed: false,
        fromSeat,
      });
      this.state.currentPlayer = seat;
      this.state.drawnTile = null;
      this.state.pendingClaims = null;
      this.state.phase = 'player_turn';
      this.state.eventBanner = `${claimer.name} called PONG on ${formatTileName(claimedTile.type)}!${extraNote}`;
      return;
    }

    if (action === 'kong') {
      const taken = [];
      const kept = [];
      for (const tile of claimer.hand) {
        if (tile.type === claimedTile.type && taken.length < 3) taken.push(tile);
        else kept.push(tile);
      }
      claimer.hand = sortTiles(kept);
      claimer.openMelds.push({
        type: 'kong',
        tiles: [...taken, claimedTile],
        concealed: false,
        fromSeat,
      });
      this.state.currentPlayer = seat;
      this.state.pendingClaims = null;
      const bonusNote = this._awardInstantKongPayout(seat, false);
      this.state.eventBanner = `${claimer.name} called KONG on ${formatTileName(claimedTile.type)}!${bonusNote}${extraNote}`;
      this._drawTileForCurrent(true);
      return;
    }

    if (action === 'chow' && Array.isArray(chowOption)) {
      const neededTypes = chowOption.slice();
      const discardIdx = neededTypes.indexOf(claimedTile.type);
      if (discardIdx !== -1) neededTypes.splice(discardIdx, 1);

      const taken = [];
      const kept = [];
      for (const tile of claimer.hand) {
        const matchIdx = neededTypes.indexOf(tile.type);
        if (matchIdx !== -1) {
          neededTypes.splice(matchIdx, 1);
          taken.push(tile);
        } else {
          kept.push(tile);
        }
      }
      const meldTiles = [...taken, claimedTile].sort((a, b) => a.type - b.type);
      claimer.hand = sortTiles(kept);
      claimer.openMelds.push({
        type: 'chow',
        tiles: meldTiles,
        concealed: false,
        fromSeat,
      });
      this.state.currentPlayer = seat;
      this.state.drawnTile = null;
      this.state.pendingClaims = null;
      this.state.phase = 'player_turn';
      this.state.eventBanner = `${claimer.name} called CHOW (${meldTiles.map((t) => formatShortName(t.type)).join('-')})!${extraNote}`;
    }
  }

  _advanceTurnAfterPass(fromSeat) {
    this.state.currentPlayer = (fromSeat + 1) % 4;
    this.state.pendingClaims = null;
    this._drawTileForCurrent(false);
  }

  // Execute one turn for the current AI player
  stepAITurn() {
    if (this.state.phase !== 'player_turn') return false;
    const seat = this.state.currentPlayer;
    if (this.state.players[seat].isHuman) return false;
    const player = this.state.players[seat];
    const selfActions = this.getSelfActions(seat);

    if (selfActions.canWin) {
      return this.declareSelfWin(seat);
    }
    if (selfActions.concealedKongs.length > 0 && this.rng() < 0.65) {
      return this.declareConcealedKong(selfActions.concealedKongs[0], seat);
    }
    if (selfActions.addedKongs.length > 0 && this.rng() < 0.6) {
      return this.declareAddedKong(selfActions.addedKongs[0].type, seat);
    }

    const vis = this.getVisibleCountsForSeat(seat);
    const evalRes = evaluateDiscards(player.hand, player.openMelds, vis, this._shantenOptions());
    let chosenType = evalRes.bestDiscardType;

    // Slight natural variance so beginners enjoy fair games while AI still plays coherently
    if (this.rng() > this.aiSkill && evalRes.recommendations.length > 1) {
      const topSlice = evalRes.recommendations.slice(0, Math.min(3, evalRes.recommendations.length));
      chosenType = topSlice[Math.floor(this.rng() * topSlice.length)].type;
    }

    const idx = player.hand.findIndex((t) => t.type === chosenType);
    const tileToDiscard = idx !== -1 ? player.hand[idx] : player.hand[player.hand.length - 1];
    const prevName = player.name;
    const ok = this.discardTile(tileToDiscard.id, { byId: true, recordTutor: false });
    if (ok && this.state.phase === 'player_turn') {
      this.state.eventBanner = `${prevName} discarded ${formatTileName(tileToDiscard.type)}.`;
    }
    return ok;
  }

  // Count total tiles currently in play (invariant: 136 in classic, 148 in Singapore)
  countAllTiles() {
    let total = this.state.wall.length;
    for (const p of this.state.players) {
      total += p.hand.length;
      total += p.discards.length;
      total += (p.bonusTiles ? p.bonusTiles.length : 0);
      for (const m of p.openMelds) {
        total += m.tiles.length;
      }
    }
    return total;
  }

  getTutorAnalysisForSeat(seat) {
    const player = this.state.players[seat];
    if (!player) return null;
    const vis = this.getVisibleCountsForSeat(seat);
    const shantenOpts = this._shantenOptions();
    const shantenInfo = calculateShanten(player.hand, player.openMelds.length, shantenOpts);
    const handGroups = analyzeHandGroups(player.hand, player.openMelds);
    const lastFeedback = this.lastHumanFeedbackBySeat[seat] || null;
    const singaporeTaiInfo =
      this.variant === 'singapore'
        ? getSingaporeLiveTai({
            openMelds: player.openMelds,
            bonusTiles: player.bonusTiles,
            concealedTiles: player.hand,
            seatWind: player.seatWind,
            roundWind: this.roundWind,
            minTai: this.minTai,
            maxTai: this.maxTai,
          })
        : null;

    if (
      this.state.phase === 'claim_window' &&
      this.state.pendingClaims &&
      this.state.pendingClaims.humanPending[seat] &&
      !(seat in this.state.pendingClaims.humanResponses)
    ) {
      return {
        mode: 'claim',
        variant: this.variant,
        claimAdvice: evaluateClaim({
          concealedTiles: player.hand,
          openMelds: player.openMelds,
          discardTile: this.state.lastDiscard.tile,
          claimOptions: this.state.pendingClaims.humanPending[seat],
          visibleCounts: vis,
          seatWind: player.seatWind,
          roundWind: this.roundWind,
          allowSevenPairs: this.variant !== 'singapore',
          unitLabel: this._unitLabel(),
        }),
        shantenInfo,
        handGroups,
        handDetails: summarizeHandDetails({
          concealedTiles: player.hand,
          openMelds: player.openMelds,
          bonusTiles: player.bonusTiles,
          seatWind: player.seatWind,
          roundWind: this.roundWind,
          variant: this.variant,
          shantenInfo,
          handGroups,
          visibleCounts: vis,
        }),
        lastFeedback,
        singaporeTaiInfo,
        visibleCounts: vis,
      };
    }

    if (this.state.phase === 'player_turn' && this.state.currentPlayer === seat) {
      const discardEval = evaluateDiscards(player.hand, player.openMelds, vis, shantenOpts);
      return {
        mode: 'turn',
        variant: this.variant,
        discardEval,
        shantenInfo,
        handGroups,
        handDetails: summarizeHandDetails({
          concealedTiles: player.hand,
          openMelds: player.openMelds,
          bonusTiles: player.bonusTiles,
          seatWind: player.seatWind,
          roundWind: this.roundWind,
          variant: this.variant,
          shantenInfo,
          handGroups,
          visibleCounts: vis,
          discardEval,
        }),
        lastFeedback,
        singaporeTaiInfo,
        visibleCounts: vis,
      };
    }

    const waits = [];
    if (player.hand.length === (4 - player.openMelds.length) * 3 + 1) {
      const counts = tilesToCounts(player.hand);
      for (let t = 0; t < 34; t++) {
        if (counts[t] >= 4) continue;
        counts[t]++;
        if (calculateShanten(counts, player.openMelds.length, shantenOpts).shanten === -1) {
          waits.push({ type: t, remaining: Math.max(0, 4 - vis[t]) });
        }
        counts[t]--;
      }
    }
    return {
      mode: 'waiting',
      variant: this.variant,
      waits,
      shantenInfo,
      handGroups,
      handDetails: summarizeHandDetails({
        concealedTiles: player.hand,
        openMelds: player.openMelds,
        bonusTiles: player.bonusTiles,
        seatWind: player.seatWind,
        roundWind: this.roundWind,
        variant: this.variant,
        shantenInfo,
        handGroups,
        visibleCounts: vis,
      }),
      lastFeedback,
      singaporeTaiInfo,
      visibleCounts: vis,
    };
  }

  // Convenience for single-player tutor sidebar (Seat 0)
  getHumanTutorAnalysis() {
    return this.getTutorAnalysisForSeat(0);
  }
}

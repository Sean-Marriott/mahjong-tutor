// 5 Granular Tutor Assistance Levels (ordered from most helpful to off in TUTOR_LEVELS)

export const TUTOR_LEVELS = [
  {
    id: 'full',
    label: 'Full Coach',
    shortLabel: 'Full',
    badge: 'Full Coach',
    description: 'Live ★ best-discard star, automatic discard & claim advice, hover comparisons, hand status, and breakdown.',
  },
  {
    id: 'nudge',
    label: 'Gentle Nudge',
    shortLabel: 'Nudge',
    badge: 'Nudge',
    description: 'No ★ spoiler or upfront answer — shows status, breakdown, hover math, optional hint button, and a tip after slips.',
  },
  {
    id: 'ondemand',
    label: 'Ask on Demand',
    shortLabel: 'On Demand',
    badge: 'On Demand',
    description: 'Shows your hand status; hides advice, ★ star, hover comparison, and breakdown until you click Ask Tutor.',
  },
  {
    id: 'minimal',
    label: 'Status Only',
    shortLabel: 'Status',
    badge: 'Status Only',
    description: 'Shows only distance to Ready (shanten) and winning waits when Ready — zero discard or claim advice.',
  },
  {
    id: 'off',
    label: 'Off (Exam)',
    shortLabel: 'Off',
    badge: 'Exam',
    description: 'All live tutor hints disabled during play. Post-hand scoring and efficiency recap only.',
  },
];

// Lowest assistance (0) -> highest assistance (4)
export const TUTOR_LEVEL_ORDER = ['off', 'minimal', 'ondemand', 'nudge', 'full'];

const LEVEL_MAP = new Map(TUTOR_LEVELS.map((l) => [l.id, l]));

export function normalizeTutorLevel(level, fallback = 'full') {
  return LEVEL_MAP.has(level) ? level : fallback;
}

export function getTutorLevelMeta(level) {
  return LEVEL_MAP.get(normalizeTutorLevel(level)) || TUTOR_LEVELS[0];
}

export function clampTutorLevel(requested, maxAllowed = 'full') {
  const req = normalizeTutorLevel(requested, 'full');
  const max = normalizeTutorLevel(maxAllowed, 'full');
  const reqIdx = TUTOR_LEVEL_ORDER.indexOf(req);
  const maxIdx = TUTOR_LEVEL_ORDER.indexOf(max);
  return TUTOR_LEVEL_ORDER[Math.min(reqIdx, maxIdx)];
}

export function getAllowedTutorLevels(maxAllowed = 'full') {
  const max = normalizeTutorLevel(maxAllowed, 'full');
  const maxIdx = TUTOR_LEVEL_ORDER.indexOf(max);
  return TUTOR_LEVELS.filter((lvl) => TUTOR_LEVEL_ORDER.indexOf(lvl.id) <= maxIdx);
}

export function getTutorCapabilities(level, { revealedOnDemand = false } = {}) {
  const norm = normalizeTutorLevel(level, 'full');

  if (norm === 'full') {
    return {
      level: norm,
      showShanten: true,
      showWaits: true,
      showBestStar: true,
      showAutoAdvice: true,
      showHoverCompare: true,
      showNudgeFeedback: false,
      showHandBreakdown: true,
      canAskOnDemand: false,
      showHoverBestTag: true,
    };
  }

  if (norm === 'nudge') {
    return {
      level: norm,
      showShanten: true,
      showWaits: true,
      showBestStar: revealedOnDemand,
      showAutoAdvice: revealedOnDemand,
      showHoverCompare: true,
      showNudgeFeedback: true,
      showHandBreakdown: true,
      canAskOnDemand: !revealedOnDemand,
      showHoverBestTag: revealedOnDemand,
    };
  }

  if (norm === 'ondemand') {
    return {
      level: norm,
      showShanten: true,
      showWaits: true,
      showBestStar: revealedOnDemand,
      showAutoAdvice: revealedOnDemand,
      showHoverCompare: revealedOnDemand,
      showNudgeFeedback: false,
      showHandBreakdown: revealedOnDemand,
      canAskOnDemand: !revealedOnDemand,
      showHoverBestTag: revealedOnDemand,
    };
  }

  if (norm === 'minimal') {
    return {
      level: norm,
      showShanten: true,
      showWaits: true,
      showBestStar: false,
      showAutoAdvice: false,
      showHoverCompare: false,
      showNudgeFeedback: false,
      showHandBreakdown: false,
      canAskOnDemand: false,
      showHoverBestTag: false,
    };
  }

  // 'off'
  return {
    level: 'off',
    showShanten: false,
    showWaits: false,
    showBestStar: false,
    showAutoAdvice: false,
    showHoverCompare: false,
    showNudgeFeedback: false,
    showHandBreakdown: false,
    canAskOnDemand: false,
    showHoverBestTag: false,
  };
}

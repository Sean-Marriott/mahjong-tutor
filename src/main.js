import { createRulesModal } from './ui/rulesModal.js';
import { createLearnView } from './ui/learnView.js';
import { createPlayView } from './ui/playView.js';
import { createMultiplayerView } from './ui/multiplayerView.js';
import { createDrillsView } from './ui/drillsView.js';
import { createReviewView } from './ui/reviewView.js';

const app = document.getElementById('app');

let beginnerLabels = true;
let soundEnabled = true;

const urlParams = new URLSearchParams(window.location.search);
const initialRoomCode = (urlParams.get('room') || '').trim().toUpperCase().slice(0, 4);
let activeTab = initialRoomCode ? 'multiplayer' : 'learn';

const shell = document.createElement('div');
shell.className = 'app-shell';

const topbar = document.createElement('header');
topbar.className = 'topbar';
topbar.innerHTML = `
  <div class="brand">
    <div class="brand-mark">發</div>
    <div>
      <div class="brand-title">Mahjong Tutor</div>
      <div class="brand-subtitle">Singapore Mahjong (148 Tiles) · Learn &amp; Play</div>
    </div>
  </div>
  <nav class="nav-tabs" role="tablist">
    <button class="nav-tab" data-tab="learn" role="tab">Learn</button>
    <button class="nav-tab" data-tab="play" role="tab">Play vs AI</button>
    <button class="nav-tab" data-tab="multiplayer" role="tab">Multiplayer</button>
    <button class="nav-tab" data-tab="drills" role="tab">Drills</button>
    <button class="nav-tab" data-tab="review" role="tab">Review</button>
  </nav>
  <div class="topbar-actions">
    <button class="btn btn--sm" id="btn-rules">Rules &amp; Cheat Sheet</button>
  </div>
`;

const main = document.createElement('main');
main.className = 'main-container';

shell.appendChild(topbar);
shell.appendChild(main);
app.appendChild(shell);

const rulesModal = createRulesModal();
app.appendChild(rulesModal.el);

const getBeginnerLabels = () => beginnerLabels;
const setBeginnerLabels = (val) => { beginnerLabels = val; };
const getSoundEnabled = () => soundEnabled;
const setSoundEnabled = (val) => { soundEnabled = val; };

const reviewView = createReviewView({
  getBeginnerLabels,
  onGoToPlay: () => switchTab('play'),
});

const handleSaveReview = (review) => reviewView.addReview(review);
const handleOpenReview = (review) => {
  reviewView.openReview(review);
  switchTab('review');
};

const playView = createPlayView({
  getBeginnerLabels,
  setBeginnerLabels,
  getSoundEnabled,
  setSoundEnabled,
  onSaveReview: handleSaveReview,
  onOpenReview: handleOpenReview,
});

reviewView.setLiveReviewProvider(() => playView.getCurrentReview());

const multiplayerView = createMultiplayerView({
  getBeginnerLabels,
  setBeginnerLabels,
  getSoundEnabled,
  setSoundEnabled,
  initialRoomCode,
  onSaveReview: handleSaveReview,
  onOpenReview: handleOpenReview,
});

const drillsView = createDrillsView({
  getSoundEnabled,
  getBeginnerLabels,
});

const learnView = createLearnView({
  onGoToPlay: () => switchTab('play'),
  getSoundEnabled,
});

const views = {
  learn: learnView,
  play: playView,
  multiplayer: multiplayerView,
  drills: drillsView,
  review: reviewView,
};

Object.values(views).forEach((v) => {
  v.el.classList.add('hidden');
  main.appendChild(v.el);
});

function switchTab(tab) {
  if (!views[tab]) return;
  if (activeTab === 'play' && tab !== 'play') playView.onHide();
  if (activeTab === 'multiplayer' && tab !== 'multiplayer') multiplayerView.onHide();
  activeTab = tab;
  topbar.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === tab);
  });
  Object.entries(views).forEach(([key, view]) => {
    view.el.classList.toggle('hidden', key !== tab);
  });
  if (tab === 'play') playView.onShow();
  else if (tab === 'multiplayer') multiplayerView.onShow();
  else views[tab].refresh();
}

topbar.querySelectorAll('.nav-tab').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

topbar.querySelector('#btn-rules').addEventListener('click', () => rulesModal.open());

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    rulesModal.close();
  } else if (activeTab === 'review' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    reviewView.handleKey(e.key);
  }
});

// Show initial tab
switchTab(activeTab);

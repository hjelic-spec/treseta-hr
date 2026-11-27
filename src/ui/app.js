import { GameController } from '../core/game-controller.js';
import { SEATS, SEATS_5, VARIANT_CONFIG, SUIT_DISPLAY } from '../core/constants.js';
import { AIPlayer } from '../ai/ai-player.js';
import { CardMemory } from '../ai/memory.js';
import { analyzeHand, rateMove } from '../ai/advisor.js';
import { createLobby } from './lobby.js';
import { createTable, updatePlayerLabels, updateScores, showInfo, clearTrickArea } from './table-renderer.js';
import { renderHand, createPlayedCard, getCardMetrics } from './card-renderer.js';
import { renderCardBack } from './card-sprites.js';
import { showSignalButtons, hideSignalButtons, showSignalIndicator } from './signal-ui.js';
import { showHandEndOverlay, showGameEndOverlay, highlightCurrentPlayer } from './hud.js';
import { MESSAGES, getSeatName } from './locale.js';
import { playCardSound, playTrickWonSound } from './audio.js';
import { cardId, cardDisplayName } from '../core/card.js';
import { plural } from '../core/grammar.js';

let game = null;
let aiPlayers = {};
let playerMemory = null;
let skolaEnabled = false;
let prePlayHand = null;
let handHistory = [];

let currentScreen = null;

export function init() {
  wireMenu();
  showLobby();
}

function updateBackButton() {
  const btn = document.getElementById('back-btn');
  if (!btn) return;
  btn.style.display = currentScreen === 'lobby' ? 'none' : 'flex';
}

function wireMenu() {
  const btn = document.getElementById('hamburger-btn');
  const drawer = document.getElementById('menu-drawer');
  const backdrop = document.getElementById('menu-backdrop');
  const backBtn = document.getElementById('back-btn');

  backBtn.addEventListener('click', () => navigateTo('lobby'));

  function toggleMenu() {
    const open = drawer.classList.toggle('open');
    btn.classList.toggle('open', open);
    backdrop.classList.toggle('open', open);
  }

  function closeMenu() {
    drawer.classList.remove('open');
    btn.classList.remove('open');
    backdrop.classList.remove('open');
  }

  btn.addEventListener('click', toggleMenu);
  backdrop.addEventListener('click', closeMenu);

  document.querySelectorAll('.menu-item').forEach(item => {
    item.addEventListener('click', () => {
      const screen = item.dataset.screen;
      closeMenu();
      navigateTo(screen);
    });
  });
}

function navigateTo(screen) {
  if (screen === currentScreen) return;
  const screens = { lobby: showLobby, pravila: showPravila, about: showAbout };
  const show = screens[screen];
  if (!show) return;

  if (game && game.state.phase !== 'game_end') {
    showConfirmDialog('Napustiti igru?', 'Ova partija se neće spremiti.', show, 'Napusti', 'Igraj dalje');
  } else {
    show();
  }
}

function clearGame() {
  if (game) {
    game.destroy();
    game = null;
  }
  aiPlayers = {};
  playerMemory = null;
  handHistory = [];
}

function showLobby() {
  const root = document.getElementById('app');
  root.innerHTML = '';
  clearGame();
  currentScreen = 'lobby';
  updateBackButton();
  root.appendChild(createLobby(startGame));
}

function showPravila() {
  const root = document.getElementById('app');
  root.innerHTML = '';
  clearGame();
  currentScreen = 'pravila';
  updateBackButton();

  const page = document.createElement('div');
  page.className = 'page-screen';
  page.innerHTML = `
    <div class="page-content">
      <h1 class="page-title">Pravila</h1>

      <div class="rule-section">
        <h2>Karte</h2>
        <p>Igra se s talijanskim kartama Triestine (40 karata). Četiri boje: Kupe, Bate, Špade, Dinari. Rang po snazi: Trica, Duja, As, Kralj, Konj, Fanat, 7, 6, 5, 4.</p>
      </div>

      <div class="rule-section">
        <h2>Igrači i timovi</h2>
        <p>Četiri igrača u dva tima. Partneri sjede nasuprot: ja i partner protiv Lijevog i Desnog.</p>
      </div>

      <div class="rule-section">
        <h2>Dijeljenje</h2>
        <p>Svaki igrač dobije 10 karata. Sljedeće dijeljenje dijeli igrač desno od prethodnog djelitelja.</p>
      </div>

      <div class="rule-section">
        <h2>Tijek igre</h2>
        <p>Igrač desno od djelitelja otvara. Svaki igrač baca jednu kartu. Mora se pratiti boja ako je moguće; tko nema boju, škartira (baca bilo koju kartu). Ruku odnosi najjača karta otvorene boje.</p>
      </div>

      <div class="rule-section">
        <h2>Vrijednosti karata</h2>
        <p>As = 1 ponat. Trica, Duja, Kralj, Konj, Fanat = 1 bela (3 bele = 1 ponat). Karte 4–7 su lišo i ne nose ništa. Zadnja ruka (ultima) nosi 1 ponat. U jednom dijeljenju ima ukupno 11 ponata.</p>
      </div>

      <div class="rule-section">
        <h2>Bodovanje</h2>
        <p>Igra se do 41 ponat. Svake 3 bele su 1 ponat. Ako jedan tim odnese sve ruke u dijeljenju — to je <strong>kaput</strong> (11 ponata).</p>
      </div>

      <div class="rule-section">
        <h2>Signali</h2>
        <p>Partneru se može signalizirati riječima: <strong>Tučem</strong> — ubij najjačom kartom te boje i vrati mi istu boju. <strong>Strišo</strong> — nemam više karata ove boje. Signali su vidljivi svima.</p>
      </div>

      <div class="rule-section">
        <h2>Dančarski horor</h2>
        <p>Igra se u petero, svatko za sebe, s istim kartama. Svaki igrač dobije 8 karata. Cilj je skupiti <strong>što manje ponata</strong>. As bata vrijedi 11 ponata.</p>
        <p>Igra završava kad netko dođe do 101 ponat; pobjeđuje igrač s najmanje ponata.</p>
        <p><strong>Kaput:</strong> tko odnese sve ruke u dijeljenju, dobije 0 ponata, a svi ostali dobiju po 21 ponat.</p>
      </div>
    </div>
  `;
  root.appendChild(page);
}

function showAbout() {
  const root = document.getElementById('app');
  root.innerHTML = '';
  clearGame();
  currentScreen = 'about';
  updateBackButton();

  const page = document.createElement('div');
  page.className = 'page-screen';
  page.innerHTML = `
    <div class="page-content">
      <h1 class="page-title">O igri</h1>
      <p class="about-text">Treseta je igra na karata popularna u Dalmaciji, posebno u Dubrovniku. Igra se u parovima s talijanskim kartama Triestine.</p>
      <p class="about-text">Ova verzija donosi dubrovačka pravila igre u digitalni format, uključujući škola mod za učenje.</p>
      <div class="about-info">
        <p>Verzija: 1.0</p>
        <p>Grb Dubrovačke Republike na poleđini karata: <a href="https://commons.wikimedia.org/wiki/File:Dubrovnik_grb_varijanta.png" target="_blank" rel="noopener">Berto456</a>, licenca <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.hr" target="_blank" rel="noopener">CC BY-SA 4.0</a>, bez izmjena.</p>
      </div>
    </div>
  `;
  root.appendChild(page);
}

function showConfirmDialog(title, message, onConfirm, yesLabel, noLabel) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay confirm-overlay';
  overlay.innerHTML = `
    <div class="overlay-content">
      <h2>${title}</h2>
      <p>${message}</p>
      <div class="confirm-buttons">
        <button class="btn btn-primary" id="confirm-yes">${yesLabel}</button>
        <button class="btn btn-secondary" id="confirm-no">${noLabel}</button>
      </div>
    </div>
  `;

  document.getElementById('app').appendChild(overlay);
  setTimeout(() => overlay.classList.add('visible'), 50);

  overlay.querySelector('#confirm-yes').addEventListener('click', () => {
    overlay.remove();
    onConfirm();
  });
  overlay.querySelector('#confirm-no').addEventListener('click', () => {
    overlay.classList.remove('visible');
    setTimeout(() => overlay.remove(), 300);
  });
}

function startGame({ mode, variant }) {
  const root = document.getElementById('app');
  root.innerHTML = '';

  game = new GameController(variant);
  const config = VARIANT_CONFIG[variant];
  playerMemory = new CardMemory(config.playerCount);
  const seats = config.playerCount === 5 ? SEATS_5 : SEATS;

  const playerTypes = {};
  seats.forEach(seat => {
    playerTypes[seat] = seat === 'south' ? 'human' : 'ai';
  });

  game.configure(playerTypes);

  seats.forEach(seat => {
    if (seat !== 'south') {
      aiPlayers[seat] = new AIPlayer(seat, config.playerCount);
    }
  });

  const table = createTable(config);
  root.appendChild(table);

  currentScreen = 'game';
  updateBackButton();
  handHistory = [];
  document.getElementById('hint-btn').addEventListener('click', toggleSkola);
  document.getElementById('score-panel').addEventListener('click', showScoreHistory);
  window.addEventListener('resize', onResize);

  wireEvents();
  game.startGame();
}

function placePlayedCard(cardEl, seat, area, startRect, animate = true) {
  const areaW = window.innerWidth;
  const areaH = window.innerHeight;
  const w = window.innerWidth;
  const pw = w <= 480 ? 70 : w <= 768 ? 84 : 110;
  const ph = Math.round(pw * 1.8);
  const cx = areaW / 2;
  const cy = areaH * 0.45;
  const gap = 6;

  let x, y;
  switch (seat) {
    case 'south':     x = cx - pw / 2;      y = cy + gap;                   break;
    case 'north':     x = cx - pw / 2;      y = cy - ph - gap;              break;
    case 'east':      x = cx + gap;          y = cy - ph / 2;               break;
    case 'west':      x = cx - pw - gap;     y = cy - ph / 2;               break;
    case 'southeast': x = cx + gap;          y = cy + gap;                   break;
    case 'northeast': x = cx + gap;          y = cy - ph - gap;              break;
    default:          x = cx - pw / 2;      y = cy - ph / 2;
  }

  cardEl.style.left = x + 'px';
  cardEl.style.top = y + 'px';
  if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const areaRect = area.getBoundingClientRect();
  let startX, startY;

  if (startRect) {
    startX = startRect.left + startRect.width / 2 - areaRect.left - pw / 2;
    startY = startRect.top + startRect.height / 2 - areaRect.top - ph / 2;
  } else {
    const handEl = document.getElementById(`hand-${seat}`);
    if (!handEl) return;
    const handRect = handEl.getBoundingClientRect();
    startX = handRect.left + handRect.width / 2 - areaRect.left - pw / 2;
    startY = handRect.top + handRect.height / 2 - areaRect.top - ph / 2;
  }

  const dx = startX - x;
  const dy = startY - y;

  cardEl.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(0.85)`, opacity: 0.8 },
    { transform: 'translate(0, 0) scale(1)', opacity: 1 }
  ], { duration: 400, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
}

function wireEvents() {
  game.on('game-started', (data) => {
    updatePlayerLabels(game.playerTypes, game.state.dealerSeat, game.state.config);
    updateScores(game.state.scores, game.state.config);
    const target = game.state.config.targetScore;
    showInfo(MESSAGES.playTo(target), 3000);
  });

  game.on('hand-started', (data) => {
    clearTrickArea();
    updatePlayerLabels(game.playerTypes, data.dealerSeat, game.state.config);

    Object.values(aiPlayers).forEach(ai => ai.resetHand());
    playerMemory.reset();

    renderAllHands();
    showInfo(MESSAGES.newHand, 1500);
    hideHint();
    hideMoveRating();
  });

  game.on('turn-changed', (data) => {
    highlightCurrentPlayer(data.seat);

    if (data.isHuman) {
      const signalContainer = document.getElementById('signals-south');
      if (game.state.config.teamPlay && data.isLeading && data.trickNumber > 0) {
        showSignalButtons(signalContainer, (type) => {
          game.makeSignal(data.seat, type);
        });
      } else {
        hideSignalButtons(signalContainer);
      }
      hideMoveRating();
      renderSouthHand(data.legalPlays);
      if (skolaEnabled) showHintPanel();
      showInfo(MESSAGES.yourTurn, 0);
    } else {
      const signalContainer = document.getElementById('signals-south');
      hideSignalButtons(signalContainer);

      const g = game;
      setTimeout(() => { if (game === g) doAITurn(data.seat, data.trickNumber); }, 600 + Math.random() * 400);
    }
  });

  game.on('signal-made', (signal) => {
    showSignalIndicator(signal.seat, signal.type);

    Object.values(aiPlayers).forEach(ai => ai.recordSignal(signal));
  });

  game.on('card-played', (data) => {
    Object.values(aiPlayers).forEach(ai => {
      ai.recordCard(data.seat, data.card, game.state.ledSuit || data.card.suit, data.trickSize === 1);
    });

    if (data.seat === 'south' && skolaEnabled && prePlayHand) {
      const rating = rateMove(data.card, 'south', prePlayHand, game.state, playerMemory);
      if (rating) showMoveRating(rating);
      prePlayHand = null;
    }

    playerMemory.recordPlay(data.seat, data.card, game.state.ledSuit || data.card.suit);

    let startRect = null;
    const handCardEl = document.querySelector(`#hand-${data.seat} .card[data-card-id="${cardId(data.card)}"]`);
    if (handCardEl) {
      startRect = handCardEl.getBoundingClientRect();
    }

    renderAllHands();
    renderHand(document.getElementById('hand-south'), game.state.hands.south, true);

    const area = document.getElementById('trick-area');
    if (data.trickSize === 1) {
      area.innerHTML = '';
    }

    const seatLabel = getSeatName(data.seat, game.state.config);
    const cardEl = createPlayedCard(data.card, data.seat, seatLabel);
    area.appendChild(cardEl);
    placePlayedCard(cardEl, data.seat, area, startRect);

    playCardSound();
  });

  game.on('trick-won', (data) => {
    const name = getSeatName(data.winner, game.state.config);
    showInfo(MESSAGES.trickWon(name), 1200);
    playTrickWonSound();

    setTimeout(() => clearTrickArea(), 300);
  });

  game.on('hand-ended', (data) => {
    handHistory.push({ handScores: data.handScores, totalScores: data.totalScores });
    updateScores(data.totalScores, game.state.config);
    showHandEndOverlay(data.handScores, data.totalScores, data.kapotTeam, data.lastTrickWinner, game.state.config, data.kapotSeat, data.breakdown);
  });

  game.on('game-ended', (data) => {
    showGameEndOverlay(data, (action) => {
      if (action === 'lobby') {
        showLobby();
      } else {
        const variant = game.state.config.variant;
        game.destroy();
        startGame({ mode: 'solo', variant });
      }
    });
  });
}

let resizeTimer = null;
function onResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (currentScreen !== 'game' || !game) return;
    const phase = game.state.phase;
    if (phase !== 'playing' && phase !== 'trick_resolve') return;
    const area = document.getElementById('trick-area');
    area.innerHTML = '';
    for (const { seat, card } of game.state.currentTrick) {
      const el = createPlayedCard(card, seat, getSeatName(seat, game.state.config));
      area.appendChild(el);
      placePlayedCard(el, seat, area, null, false);
    }
    renderAllHands();
    if (phase === 'playing' && game.state.currentSeat === 'south') {
      renderSouthHand(game.getLegalPlaysForCurrentSeat());
    } else {
      renderHand(document.getElementById('hand-south'), game.state.hands.south, true);
    }
  }, 150);
}

function renderAllHands() {
  const state = game.state;

  if (state.config.playerCount === 5) {
    renderBotHand('hand-north', state.hands.north, false);
    renderBotHand('hand-southeast', state.hands.southeast, true);
    renderBotHand('hand-northeast', state.hands.northeast, true);
    renderBotHand('hand-west', state.hands.west, true);
  } else {
    renderBotHand('hand-north', state.hands.north, false);
    renderBotHand('hand-east', state.hands.east, true);
    renderBotHand('hand-west', state.hands.west, true);
  }
}

function renderSouthHand(legalPlays = null) {
  const state = game.state;
  const container = document.getElementById('hand-south');
  const hand = state.hands.south;

  let qualityMap = null;
  if (skolaEnabled && legalPlays) {
    qualityMap = new Map();
    if (legalPlays.length > 1) {
      for (const a of analyzeHand('south', hand, state, playerMemory)) {
        qualityMap.set(cardId(a.card), a.quality);
      }
    }
  }

  renderHand(container, hand, true, legalPlays, (card) => {
    prePlayHand = [...hand];
    const signalContainer = document.getElementById('signals-south');
    hideSignalButtons(signalContainer);
    hideHint();
    game.playCard('south', card);
  }, qualityMap);
}

function renderBotHand(containerId, cards, vertical = false) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  const m = getCardMetrics();
  const spacing = Math.round(m.backSpacing / 2);
  container.setAttribute('role', 'img');
  container.setAttribute('aria-label', `${cards.length} ${plural(cards.length, 'karta', 'karte', 'karata')}`);
  cards.forEach((_, i) => {
    const el = document.createElement('div');
    el.className = 'card';
    el.style.position = 'absolute';
    el.innerHTML = renderCardBack(m.cardW, m.cardH);
    if (vertical) {
      el.style.top = (i * spacing) + 'px';
      el.style.left = '0';
    } else {
      el.style.left = (i * spacing) + 'px';
      el.style.top = '0';
    }
    el.style.zIndex = i;
    container.appendChild(el);
  });
  if (vertical) {
    container.style.width = m.cardW + 'px';
    container.style.height = ((cards.length - 1) * spacing + m.cardH) + 'px';
  } else {
    container.style.width = ((cards.length - 1) * spacing + m.cardW) + 'px';
    container.style.height = m.cardH + 'px';
  }
}

function doAITurn(seat, trickNumber) {
  const ai = aiPlayers[seat];
  if (!ai) return;

  const state = game.state;
  const hand = state.hands[seat];
  if (hand.length === 0) return;

  const isLeading = state.currentTrick.length === 0;

  if (isLeading) {
    const cardToPlay = ai.decidePlay(hand, state);
    const signalType = state.config.teamPlay && trickNumber > 0 ? ai.decideSignal(hand, cardToPlay) : null;
    if (signalType) {
      game.makeSignal(seat, signalType);
      const g = game;
      setTimeout(() => { if (game === g) g.playCard(seat, cardToPlay); }, 400);
    } else {
      game.playCard(seat, cardToPlay);
    }
  } else {
    const card = ai.decidePlay(hand, state);
    game.playCard(seat, card);
  }
}

export function toggleSkola() {
  skolaEnabled = !skolaEnabled;
  const hintBtn = document.getElementById('hint-btn');
  if (hintBtn) hintBtn.classList.toggle('skola-active', skolaEnabled);
  hideHint();
  hideMoveRating();
  if (game && game.state.phase === 'playing' && game.state.currentSeat === 'south') {
    const legalPlays = game.getLegalPlaysForCurrentSeat();
    renderSouthHand(legalPlays);
    if (skolaEnabled) showHintPanel();
  }
}

function showHintPanel() {
  const state = game.state;
  const hand = state.hands.south;
  if (hand.length === 0) return;

  const analyses = analyzeHand('south', hand, state, playerMemory);
  if (analyses.length === 0) return;

  const best = analyses[0];

  const panel = document.getElementById('hint-panel');
  if (!panel) return;

  const qualityLabels = { best: 'Najbolji', good: 'Dobar', ok: 'Prihvatljiv', bad: 'Loš' };

  const isLeading = state.currentTrick.length === 0;
  const situation = isLeading
    ? 'Ti vodiš — biraš boju za ovu ruku.'
    : `Vođena boja: ${SUIT_DISPLAY[state.ledSuit] || '?'}`;

  let html = `<button type="button" class="hint-header" aria-expanded="${!hintCollapsed}">
    <span class="hint-title">? Savjet</span>
    <span class="hint-toggle" aria-hidden="true">${hintCollapsed ? '▾' : '▴'}</span>
  </button>`;
  html += `<div class="hint-card-name">★ Odigraj: ${cardDisplayName(best.card)}</div>`;
  html += `<div class="hint-body">`;
  html += `<div class="hint-situation">${situation}</div>`;
  html += `<div class="hint-reason">${best.reason}</div>`;

  if (analyses.length > 1) {
    const others = analyses.slice(1, 4);
    html += `<details class="hint-others"><summary>Ostale opcije (${others.length})</summary>`;
    for (const a of others) {
      const ql = qualityLabels[a.quality] || a.quality;
      html += `<div class="hint-other-card quality-${a.quality}">
        <span>${cardDisplayName(a.card)}</span>
        <span class="hint-quality">${ql}</span>
        <div class="hint-other-reason">${a.reason}</div>
      </div>`;
    }
    html += `</details>`;
  }
  html += `</div>`;

  panel.innerHTML = html;
  panel.classList.toggle('collapsed', hintCollapsed);
  panel.querySelector('.hint-header').addEventListener('click', () => {
    hintCollapsed = !hintCollapsed;
    showHintPanel();
  });
  panel.classList.add('visible');
  document.getElementById('game-table')?.classList.add('hint-open');
}

let hintCollapsed = false;

function hideHint() {
  const panel = document.getElementById('hint-panel');
  if (panel) {
    panel.classList.remove('visible');
    panel.innerHTML = '';
  }
  document.getElementById('game-table')?.classList.remove('hint-open');
}

function showMoveRating(rating) {
  const el = document.getElementById('move-rating');
  if (!el) return;

  const labels = { best: 'Odličan potez!', good: 'Dobar potez', ok: 'Prosječan potez', bad: 'Loš potez' };
  const label = labels[rating.quality] || '';

  let html = `<div class="rating-label quality-${rating.quality}">${label}</div>`;
  if (!rating.wasBest) {
    html += `<div class="rating-better">Bolje: ${cardDisplayName(rating.bestCard)}</div>`;
    html += `<div class="rating-why">${rating.bestReason}</div>`;
  }

  el.innerHTML = html;
  el.classList.add('visible');
}

function hideMoveRating() {
  const el = document.getElementById('move-rating');
  if (el) {
    el.classList.remove('visible');
    el.innerHTML = '';
  }
}

function showScoreHistory() {
  if (handHistory.length === 0) return;

  const existing = document.querySelector('.score-history-overlay');
  if (existing) { existing.remove(); return; }

  const isTeam = Array.isArray(handHistory[0].handScores);
  let rows = '';

  if (isTeam) {
    rows = `<tr class="sh-header"><th>#</th><th>Mi</th><th>Vi</th><th>Σ Mi</th><th>Σ Vi</th></tr>`;
    handHistory.forEach((h, i) => {
      rows += `<tr>
        <td>${i + 1}</td>
        <td>${h.handScores[0]}</td>
        <td>${h.handScores[1]}</td>
        <td class="sh-total">${h.totalScores[0]}</td>
        <td class="sh-total">${h.totalScores[1]}</td>
      </tr>`;
    });
  } else {
    const seats = Object.keys(handHistory[0].handScores);
    const names = seats.map(s => getSeatName(s, game.state.config));
    rows = `<tr class="sh-header"><th>#</th>${names.map(n => `<th>${n}</th>`).join('')}</tr>`;
    handHistory.forEach((h, i) => {
      rows += `<tr><td>${i + 1}</td>${seats.map(s =>
        `<td>${h.handScores[s]} <span class="sh-total">(${h.totalScores[s]})</span></td>`
      ).join('')}</tr>`;
    });
  }

  const overlay = document.createElement('div');
  overlay.className = 'overlay score-history-overlay';
  overlay.innerHTML = `
    <div class="overlay-content score-history">
      <h2>Rezultati po dijeljenjima</h2>
      <table class="sh-table">${rows}</table>
    </div>
  `;

  document.getElementById('game-table').appendChild(overlay);
  setTimeout(() => overlay.classList.add('visible'), 50);
  overlay.addEventListener('click', () => {
    overlay.classList.remove('visible');
    setTimeout(() => overlay.remove(), 300);
  });
}


import { MESSAGES, getSeatName, ponti } from './locale.js';

function breakdownTable(b, handScores) {
  const row = (label, a, c) => `<tr><th scope="row">${label}</th><td>${a}</td><td>${c}</td></tr>`;
  const bele = x => `${x.bele} → ${Math.floor(x.bele / 3)}`;
  return `<table class="hand-breakdown">
    <thead><tr><th></th><th scope="col">Mi</th><th scope="col">Vi</th></tr></thead>
    <tbody>
      ${row('Asovi', b[0].ponti, b[1].ponti)}
      ${row('Bele (3 = 1 ponat)', bele(b[0]), bele(b[1]))}
      ${row('Zadnja ruka', b[0].ultima, b[1].ultima)}
      ${row('Odnesene ruke', b[0].tricks, b[1].tricks)}
    </tbody>
    <tfoot>${row('Ponata', handScores[0], handScores[1])}</tfoot>
  </table>`;
}

export function showHandEndOverlay(handScores, totalScores, kapotTeam, lastTrickWinner, config = null, kapotSeat = null, breakdown = null) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay hand-end-overlay';

  let kapotText = '';
  if (kapotTeam >= 0) {
    kapotText = `<div class="kapot-banner">${MESSAGES.kapot}</div>`;
  }

  let scoreHtml;
  if (Array.isArray(handScores)) {
    scoreHtml = `
      ${kapotText}
      <h2>${MESSAGES.handScore(handScores[0], handScores[1])}</h2>
      ${breakdown ? breakdownTable(breakdown, handScores) : ''}
      <p>Ukupno u igri — ${MESSAGES.score(totalScores[0], totalScores[1])}</p>
    `;
  } else {
    const entries = Object.entries(handScores).sort((a, b) => a[1] - b[1]);
    const kapotSeatText = kapotSeat
      ? `<div class="kapot-banner">${MESSAGES.kapot}</div><p>Kaput: ${getSeatName(kapotSeat, config)} — 0 ponata, ostali po ${ponti(Math.max(...Object.values(handScores)))}.</p>`
      : '';
    scoreHtml = `
      ${kapotSeatText}
      <h2>Rezultat dijeljenja</h2>
      <div class="individual-scores">
        ${entries.map(([seat, pts]) => {
          const name = getSeatName(seat, config);
          const total = totalScores[seat];
          return `<div class="ind-score-row"><span>${name}</span><span>+${pts} (${total})</span></div>`;
        }).join('')}
      </div>
    `;
  }

  scoreHtml += `<p class="overlay-dismiss">Dodirni za nastavak</p>`;
  overlay.innerHTML = `<div class="overlay-content">${scoreHtml}</div>`;

  document.getElementById('game-table').appendChild(overlay);
  setTimeout(() => overlay.classList.add('visible'), 50);

  overlay.addEventListener('click', () => {
    overlay.classList.remove('visible');
    setTimeout(() => overlay.remove(), 300);
  });
}

export function showGameEndOverlay(data, onPlayAgain) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay game-end-overlay';

  let contentHtml;

  if (data.winnerTeam !== undefined) {
    const msg = data.winnerTeam === 0 ? MESSAGES.weWin : MESSAGES.theyWin;
    contentHtml = `
      <h1>${MESSAGES.gameOver}</h1>
      <h2>${msg}</h2>
      <p class="final-score">${MESSAGES.score(data.finalScores[0], data.finalScores[1])}</p>
    `;
  } else {
    const winnerName = getSeatName(data.winnerSeat, data.config);
    const isMe = data.winnerSeat === 'south';
    const msg = isMe ? 'Pobjeda!' : `Pobjednik: ${winnerName}`;
    const entries = Object.entries(data.finalScores).sort((a, b) => a[1] - b[1]);

    contentHtml = `
      <h1>${MESSAGES.gameOver}</h1>
      <h2>${msg}</h2>
      <div class="individual-scores final-individual">
        ${entries.map(([seat, score], i) => {
          const name = getSeatName(seat, data.config);
          const cls = i === 0 ? 'ind-winner' : '';
          return `<div class="ind-score-row ${cls}"><span>${i + 1}. ${name}</span><span>${score}</span></div>`;
        }).join('')}
      </div>
    `;
  }

  overlay.innerHTML = `
    <div class="overlay-content">
      ${contentHtml}
      <button class="btn btn-primary" id="btn-play-again">Nova igra</button>
      <button class="btn btn-secondary" id="btn-back-lobby">Promijeni igru</button>
    </div>
  `;

  document.getElementById('game-table').appendChild(overlay);
  setTimeout(() => overlay.classList.add('visible'), 50);

  overlay.querySelector('#btn-play-again').addEventListener('click', () => {
    overlay.remove();
    onPlayAgain('restart');
  });
  overlay.querySelector('#btn-back-lobby').addEventListener('click', () => {
    overlay.remove();
    onPlayAgain('lobby');
  });
}

export function highlightCurrentPlayer(seat) {
  document.querySelectorAll('.player-zone').forEach(el => el.classList.remove('active-turn'));
  const zone = document.querySelector(`.player-${seat}`);
  if (zone) zone.classList.add('active-turn');
}

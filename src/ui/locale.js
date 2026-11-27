import { plural } from '../core/grammar.js';

export const SEAT_NAMES = {
  south: 'Ja',
  east: 'Desno',
  north: 'Partner',
  west: 'Lijevo',
  southeast: 'Desno 1',
  northeast: 'Desno 2'
};

export const SIGNAL_LABELS = {
  tucem: 'Tučem',
  striso: 'Strišo'
};

export function getSeatName(seat, config) {
  if (config && !config.teamPlay && seat === 'north') return 'Gore';
  return SEAT_NAMES[seat] || seat;
}

export const ponti = (n) => `${n} ${plural(n, 'ponat', 'ponta', 'ponata')}`;

export const MESSAGES = {
  yourTurn: 'Tvoj potez',
  dealing: 'Dijelim karte…',
  gameOver: 'Kraj igre!',
  weWin: 'Mi smo pobijedili!',
  theyWin: 'Oni su pobijedili!',
  kapot: 'KAPUT!',
  newHand: 'Novo dijeljenje',
  trickWon: (name) => `${name} uzima ruku`,
  score: (mi, vi) => `Mi: ${mi} | Vi: ${vi}`,
  handScore: (mi, vi) => `Ovo dijeljenje: Mi ${ponti(mi)} – Vi ${ponti(vi)}`,
  playTo: (n) => `Igra se do ${ponti(n)}`
};

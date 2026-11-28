import { RANK_POWER, CARD_POINTS, teamOf, getNextSeat, getSeats } from '../core/constants.js';
import { getLegalPlays } from '../core/rules.js';
import { countTrickPoints } from '../core/scoring.js';

const MAX_NODES = 2_000_000;
function filterDiscards(legal, ledSuit, trick, seat) {
  if (!ledSuit || legal.length < 2 || legal[0].suit === ledSuit) return legal;
  const partnerWins = trick.length > 0 && teamOf(winnerEntry(trick).seat) === teamOf(seat);
  const safe = legal.filter(c => c.rank !== 3 && c.rank !== 2 && (c.rank !== 1 || partnerWins));
  return safe.length > 0 ? safe : legal;
}

export function perfectChooseCard(seat, allHands, gameState, coop = null) {
  const config = gameState.config;
  const allLegal = getLegalPlays(allHands[seat], gameState.ledSuit);
  if (allLegal.length === 1) return allLegal[0];

  if (config.uManje) {
    return chooseUManje(seat, allHands, gameState, allLegal);
  }
  const legalPlays = filterDiscards(allLegal, gameState.ledSuit, gameState.currentTrick, seat);
  if (legalPlays.length === 1) return legalPlays[0];
  return chooseTeam(seat, allHands, gameState, legalPlays, coop);
}

// The human partner does not play like a full-information minimax player, so the
// bot gives up at most COOP_TOLERANCE ponat of theoretical value to play along with them.
const COOP_TOLERANCE = 1;

function chooseTeam(seat, allHands, gameState, legalPlays, coop) {
  const config = gameState.config;
  const isMax = teamOf(seat) === 0;
  const sign = isMax ? 1 : -1;
  const hands = cloneHands(allHands, config);
  const acc = buildAcc(gameState);
  const trick = gameState.currentTrick.map(e => ({ seat: e.seat, card: e.card }));
  const counter = { n: 0 };
  const tol = coop ? COOP_TOLERANCE : 0;

  const isLeading = trick.length === 0;
  const ordered = isLeading
    ? sortLeadMoves(legalPlays, allHands, seat, isMax)
    : sortFollowMoves(legalPlays, gameState.currentTrick, gameState.ledSuit, isMax);

  const partnerWins = !isLeading && teamOf(winnerEntry(trick).seat) === teamOf(seat);
  const results = [];
  let best = -100;

  for (const card of ordered) {
    const idx = rmCard(hands[seat], card);
    trick.push({ seat, card });
    const led = trick.length === 1 ? card.suit : gameState.ledSuit;

    // Window kept just below best - tol so every candidate inside the tolerance gets an exact value.
    const floor = best - tol - 1;
    const alpha = isMax ? floor : -100;
    const beta = isMax ? 100 : -floor;

    let val;
    if (trick.length === config.playerCount) {
      val = solveTrick(hands, trick, gameState.trickNumber, config, acc, alpha, beta, counter);
    } else {
      val = ab(hands, trick, led, getNextSeat(seat, config), gameState.trickNumber, config, acc, alpha, beta, counter);
    }

    trick.pop();
    hands[seat].splice(idx, 0, card);

    const score = val * sign;
    results.push({ card, score });
    if (score > best) best = score;
    if (counter.n > MAX_NODES) break;
  }

  const candidates = results.filter(r => r.score >= best - tol);
  const rank = coop ? (c => coopRank(c, trick, gameState.ledSuit, isLeading, partnerWins, allHands, coop)) : () => 0;

  candidates.sort((a, b) => {
    const r = rank(a.card) - rank(b.card);
    if (r !== 0) return r;
    if (a.score !== b.score) return b.score - a.score;
    return partnerWins ? cVal(b.card) - cVal(a.card) : cVal(a.card) - cVal(b.card);
  });

  return candidates[0].card;
}

function coopRank(card, trick, ledSuit, isLeading, partnerWins, allHands, coop) {
  if (!isLeading) {
    if (!partnerWins) return 0;
    const beatsPartner = card.suit === ledSuit && RANK_POWER[card.rank] > RANK_POWER[winnerEntry(trick).card.rank];
    return beatsPartner ? 1 : 0;
  }
  const partnerHas = allHands[coop.partner].some(c => c.suit === card.suit);
  const signal = coop.signals[card.suit];
  if (signal === 'striso' || !partnerHas) return 3;
  if (signal === 'tucem') return 0;
  if (coop.leads.includes(card.suit)) return 1;
  return 2;
}

function ab(hands, trick, ledSuit, seat, trickNum, config, acc, alpha, beta, counter) {
  if (++counter.n > MAX_NODES) return qEval(acc);

  const legal = filterDiscards(getLegalPlays(hands[seat], ledSuit), ledSuit, trick, seat);
  const isMax = teamOf(seat) === 0;
  const isLeading = trick.length === 0;
  const moves = legal.length > 1
    ? (isLeading ? sortLeadMoves(legal, hands, seat, isMax) : sortFollowMoves(legal, trick, ledSuit, isMax))
    : legal;

  let best = isMax ? -100 : 100;

  for (const card of moves) {
    const idx = rmCard(hands[seat], card);
    trick.push({ seat, card });
    const led = trick.length === 1 ? card.suit : ledSuit;

    let val;
    if (trick.length === config.playerCount) {
      val = solveTrick(hands, trick, trickNum, config, acc, alpha, beta, counter);
    } else {
      val = ab(hands, trick, led, getNextSeat(seat, config), trickNum, config, acc, alpha, beta, counter);
    }

    trick.pop();
    hands[seat].splice(idx, 0, card);

    if (counter.n > MAX_NODES) return best === (isMax ? -100 : 100) ? val : best;

    if (isMax) {
      if (val > best) best = val;
      if (val > alpha) alpha = val;
    } else {
      if (val < best) best = val;
      if (val < beta) beta = val;
    }
    if (alpha >= beta) break;
  }

  return best;
}

function solveTrick(hands, trick, trickNum, config, acc, alpha, beta, counter) {
  const winner = winnerOf(trick);
  const pts = countTrickPoints(trick.map(e => e.card), false);
  const tm = teamOf(winner);

  acc.p[tm] += pts.ponti;
  acc.t[tm] += pts.terzi;
  acc.tc[tm]++;

  const next = trickNum + 1;
  let val;

  if (next >= 10) {
    val = fEval(acc, winner);
  } else {
    const saved = trick.splice(0);
    val = ab(hands, trick, null, winner, next, config, acc, alpha, beta, counter);
    trick.push(...saved);
  }

  acc.p[tm] -= pts.ponti;
  acc.t[tm] -= pts.terzi;
  acc.tc[tm]--;

  return val;
}

function fEval(acc, lastWinner) {
  const lt = teamOf(lastWinner);
  const s0 = acc.p[0] + Math.floor(acc.t[0] / 3) + (lt === 0 ? 1 : 0);
  const s1 = acc.p[1] + Math.floor(acc.t[1] / 3) + (lt === 1 ? 1 : 0);
  return s0 - s1;
}

function qEval(acc) {
  return (acc.p[0] + Math.floor(acc.t[0] / 3)) - (acc.p[1] + Math.floor(acc.t[1] / 3));
}

// --- U manje: guaranteed kaput, otherwise greedy with full information ---

const KAPUT_NODES = 500_000;

function findKaputMove(seat, allHands, gameState, legalPlays) {
  const config = gameState.config;
  const seats = getSeats(config);
  if (seats.some(s => s !== seat && gameState.trickCounts[s] > 0)) return null;

  const hands = cloneHands(allHands, config);
  const trick = gameState.currentTrick.map(e => ({ seat: e.seat, card: e.card }));
  const counter = { n: 0 };
  const ordered = [...legalPlays].sort((a, b) => RANK_POWER[b.rank] - RANK_POWER[a.rank]);

  for (const card of ordered) {
    if (kaputAfter(hands, trick, gameState.ledSuit, seat, card, seat, config, counter)) return card;
    if (counter.n > KAPUT_NODES) return null;
  }
  return null;
}

function kaputAfter(hands, trick, ledSuit, seat, card, target, config, counter) {
  const idx = rmCard(hands[seat], card);
  trick.push({ seat, card });
  const led = trick.length === 1 ? card.suit : ledSuit;

  let ok;
  if (trick.length === config.playerCount) {
    if (winnerOf(trick) !== target) {
      ok = false;
    } else if (hands[target].length === 0) {
      ok = true;
    } else {
      const saved = trick.splice(0);
      ok = canForceKaput(hands, trick, null, target, target, config, counter);
      trick.push(...saved);
    }
  } else {
    ok = canForceKaput(hands, trick, led, getNextSeat(seat, config), target, config, counter);
  }

  trick.pop();
  hands[seat].splice(idx, 0, card);
  return ok;
}

// True only when `target` takes every remaining trick against any defence; running out of budget counts as false.
function canForceKaput(hands, trick, ledSuit, seat, target, config, counter) {
  if (++counter.n > KAPUT_NODES) return false;
  const legal = getLegalPlays(hands[seat], ledSuit);

  if (seat === target) {
    const moves = [...legal].sort((a, b) => RANK_POWER[b.rank] - RANK_POWER[a.rank]);
    for (const card of moves) {
      if (kaputAfter(hands, trick, ledSuit, seat, card, target, config, counter)) return true;
      if (counter.n > KAPUT_NODES) return false;
    }
    return false;
  }

  const moves = [...legal].sort((a, b) => RANK_POWER[b.rank] - RANK_POWER[a.rank]);
  for (const card of moves) {
    if (!kaputAfter(hands, trick, ledSuit, seat, card, target, config, counter)) return false;
  }
  return true;
}

function chooseUManje(seat, allHands, gameState, legalPlays) {
  const kaputCard = findKaputMove(seat, allHands, gameState, legalPlays);
  if (kaputCard) return kaputCard;

  const config = gameState.config;
  const { currentTrick, ledSuit } = gameState;

  // A card that cannot win this trick is a free chance to hand ponte to whoever takes it.
  if (currentTrick.length > 0) {
    const winPower = RANK_POWER[winnerEntry(currentTrick).card.rank];
    const safe = legalPlays.filter(c => c.suit !== ledSuit || RANK_POWER[c.rank] < winPower);
    if (safe.length > 0) {
      return safe.reduce((a, b) => {
        const d = umVal(b) - umVal(a);
        if (d !== 0) return d > 0 ? b : a;
        return RANK_POWER[b.rank] > RANK_POWER[a.rank] ? b : a;
      });
    }
  }

  let bestCard = legalPlays[0];
  let bestScore = Infinity;

  for (const card of legalPlays) {
    const simTrick = [...currentTrick, { seat, card }];
    const simLed = currentTrick.length === 0 ? card.suit : ledSuit;

    const tmp = cloneHands(allHands, config);
    rmCard(tmp[seat], card);

    let next = getNextSeat(seat, config);
    while (simTrick.length < config.playerCount) {
      const plays = getLegalPlays(tmp[next], simLed);
      const pick = greedyUM(plays, simTrick, simLed);
      rmCard(tmp[next], pick);
      simTrick.push({ seat: next, card: pick });
      next = getNextSeat(next, config);
    }

    const winner = winnerOf(simTrick);
    let score = 0;
    if (winner === seat) {
      const pts = countTrickPoints(simTrick.map(e => e.card), true);
      score = pts.ponti * 3 + pts.terzi;
    }

    if (score < bestScore || (score === bestScore && umVal(card) < umVal(bestCard))) {
      bestScore = score;
      bestCard = card;
    }
  }

  return bestCard;
}

// Ponte in thirds, with the Ace of bate worth 11 ponte as in Dančarski horor scoring.
function umVal(card) {
  return card.rank === 1 && card.suit === 'bate' ? 33 : cVal(card);
}

function greedyUM(legalPlays, trick, ledSuit) {
  if (legalPlays.length === 1) return legalPlays[0];

  const follow = legalPlays[0].suit === ledSuit;
  if (!follow) {
    return legalPlays.reduce((a, b) => umVal(a) > umVal(b) ? a : b);
  }

  const w = winnerEntry(trick);
  const losers = legalPlays.filter(c => RANK_POWER[c.rank] < RANK_POWER[w.card.rank]);
  if (losers.length > 0) {
    return losers.reduce((a, b) => umVal(a) > umVal(b) ? a : b);
  }
  return legalPlays.reduce((a, b) => RANK_POWER[a.rank] < RANK_POWER[b.rank] ? a : b);
}

// --- Helpers ---

function winnerOf(trick) {
  return winnerEntry(trick).seat;
}

function winnerEntry(trick) {
  const led = trick[0].card.suit;
  let w = trick[0];
  for (let i = 1; i < trick.length; i++) {
    if (trick[i].card.suit === led && RANK_POWER[trick[i].card.rank] > RANK_POWER[w.card.rank]) {
      w = trick[i];
    }
  }
  return w;
}

function cloneHands(hands, config) {
  const h = {};
  for (const s of getSeats(config)) h[s] = [...hands[s]];
  return h;
}

function buildAcc(gs) {
  const acc = { p: { 0: 0, 1: 0 }, t: { 0: 0, 1: 0 }, tc: { 0: 0, 1: 0 } };
  for (let tm = 0; tm < 2; tm++) {
    acc.tc[tm] = gs.trickCounts[tm] || 0;
    if (gs.tricksWon[tm]) {
      for (const cards of gs.tricksWon[tm]) {
        const pts = countTrickPoints(cards, false);
        acc.p[tm] += pts.ponti;
        acc.t[tm] += pts.terzi;
      }
    }
  }
  return acc;
}

function rmCard(hand, card) {
  const i = hand.findIndex(c => c.suit === card.suit && c.rank === card.rank);
  if (i >= 0) hand.splice(i, 1);
  return i;
}

function cVal(card) {
  const p = CARD_POINTS[card.rank];
  return p.ponti * 3 + p.terzi;
}

function sortLeadMoves(plays, allHands, seat, isMax) {
  const myTeam = isMax ? 0 : 1;
  return [...plays].sort((a, b) => {
    const aExposed = isExposedAce(a, allHands, seat, myTeam);
    const bExposed = isExposedAce(b, allHands, seat, myTeam);
    if (aExposed !== bExposed) return aExposed ? 1 : -1;
    const d = cVal(b) - cVal(a);
    if (d !== 0) return isMax ? d : -d;
    return isMax ? RANK_POWER[b.rank] - RANK_POWER[a.rank] : RANK_POWER[a.rank] - RANK_POWER[b.rank];
  });
}

function isExposedAce(card, allHands, seat, myTeam) {
  if (card.rank !== 1) return false;
  for (const s in allHands) {
    if (teamOf(s) === myTeam) continue;
    for (const c of allHands[s]) {
      if (c.suit === card.suit && RANK_POWER[c.rank] > RANK_POWER[1]) return true;
    }
  }
  return false;
}

function sortFollowMoves(plays, trick, ledSuit, isMax) {
  const w = winnerEntry(trick);
  const winPower = RANK_POWER[w.card.rank];
  const winTeam = teamOf(w.seat);
  const partnerWins = winTeam === (isMax ? 0 : 1);
  return [...plays].sort((a, b) => {
    const aFollow = a.suit === ledSuit;
    const bFollow = b.suit === ledSuit;
    const aBeats = aFollow && RANK_POWER[a.rank] > winPower;
    const bBeats = bFollow && RANK_POWER[b.rank] > winPower;

    if (partnerWins) {
      if (aBeats !== bBeats) return aBeats ? 1 : -1;
      return cVal(b) - cVal(a);
    }

    if (aBeats !== bBeats) return aBeats ? -1 : 1;
    if (aBeats && bBeats) {
      return RANK_POWER[a.rank] - RANK_POWER[b.rank];
    }
    if (aFollow !== bFollow) {
      return aFollow ? -1 : 1;
    }
    return cVal(a) - cVal(b);
  });
}

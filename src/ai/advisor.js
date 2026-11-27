import { RANK_POWER, CARD_POINTS, teamOf, partnerSeat, RANK_DISPLAY, SUIT_DISPLAY } from '../core/constants.js';
import { getLegalPlays } from '../core/rules.js';
import { TOP_RANKS, isMaster, getOpponents, findCurrentWinner, cardValue } from './ai-utils.js';
import { plural } from '../core/grammar.js';

function cName(card) {
  return `${RANK_DISPLAY[card.rank]} ${SUIT_DISPLAY[card.suit]}`;
}

function inSuit(suit) {
  return `u boji ${SUIT_DISPLAY[suit]}`;
}

function pointDesc(card) {
  const p = CARD_POINTS[card.rank];
  if (p.ponti > 0) return 'nosi ponat';
  if (p.terzi > 0) return 'nosi belu (3 bele = 1 ponat)';
  return 'ne nosi ništa (lišo)';
}

function isTricaOrDuja(card) {
  return card.rank === 3 || card.rank === 2;
}

export function analyzeHand(seat, hand, gameState, memory) {
  const { currentTrick, ledSuit } = gameState;
  const legalPlays = getLegalPlays(hand, ledSuit);

  if (legalPlays.length <= 1) {
    return legalPlays.map(c => ({ card: c, score: 100, reason: 'Jedina karta koju možeš odigrati.' }));
  }

  const isLeading = currentTrick.length === 0;
  const analyses = [];

  const uManje = gameState.config.uManje;
  for (const card of legalPlays) {
    let result;
    if (uManje) {
      result = isLeading
        ? evaluateLeadUManje(card, hand, memory)
        : evaluateFollowUManje(card, gameState);
    } else {
      result = isLeading
        ? evaluateLead(card, seat, hand, legalPlays, memory, gameState)
        : evaluateFollow(card, seat, hand, legalPlays, gameState, memory);
    }
    analyses.push({ card, ...result });
  }

  const maxScore = Math.max(...analyses.map(a => a.score));
  for (const a of analyses) {
    if (a.score === maxScore) a.quality = 'best';
    else if (a.score >= maxScore - 15) a.quality = 'good';
    else if (a.score >= maxScore - 35) a.quality = 'ok';
    else a.quality = 'bad';
  }

  analyses.sort((a, b) => b.score - a.score);
  return analyses;
}

export function rateMove(card, seat, hand, gameState, memory) {
  const analyses = analyzeHand(seat, hand, gameState, memory);
  if (analyses.length <= 1) return null;
  const played = analyses.find(a => a.card.suit === card.suit && a.card.rank === card.rank);
  if (!played) return null;

  const best = analyses[0];
  return {
    quality: played.quality,
    score: played.score,
    bestScore: best.score,
    reason: played.reason,
    wasBest: played.quality === 'best',
    bestCard: best.card,
    bestReason: best.reason
  };
}

function finish(score, reasons, card) {
  if (reasons.length === 0) reasons.push(`${cName(card)} ${pointDesc(card)}`);
  return { score, reason: reasons.join('. ') + '.' };
}

function evaluateLead(card, seat, hand, legalPlays, memory, gameState) {
  let score = 50;
  const reasons = [];
  const suit = card.suit;
  const suitCards = hand.filter(c => c.suit === suit);
  const topInSuit = suitCards.filter(c => TOP_RANKS.includes(c.rank));
  const master = isMaster(card, memory, hand);

  if (master) {
    score += 30;
    reasons.push(`Najjača preostala karta ${inSuit(suit)} — sigurno uzima ruku`);
    if (CARD_POINTS[card.rank].ponti > 0) {
      score += 10;
      reasons.push('Donosi siguran ponat jer je nitko ne može prebiti');
    }
  }

  if (topInSuit.length >= 2 && TOP_RANKS.includes(card.rank)) {
    score += 20;
    reasons.push(`Imaš ${topInSuit.length} vrha ${inSuit(suit)} — izvlačiš protivniku jake karte`);
  }

  if (suitCards.length >= 3 && !TOP_RANKS.includes(card.rank) && topInSuit.length >= 1) {
    score += 5;
    const n = suitCards.length;
    reasons.push(`Duga boja (${n} ${plural(n, 'karta', 'karte', 'karata')}) s vrhom — možeš izvlačiti karte protivniku`);
  }

  if (suitCards.length === 1 && !TOP_RANKS.includes(card.rank)) {
    score -= 10;
    reasons.push('Sama niska karta — lako je prebiju, bolje pričekaj');
  }

  if (!TOP_RANKS.includes(card.rank) && !master) {
    const remaining = memory.getRemainingInSuit(suit);
    const higherOut = remaining.filter(c => RANK_POWER[c.rank] > RANK_POWER[card.rank]).length;
    if (higherOut >= 2) {
      score -= 15;
      reasons.push(`Još ${higherOut} ${plural(higherOut, 'jača karta', 'jače karte', 'jačih karata')} u igri — lako gubiš ruku`);
    }
  }

  const isTeamPlay = gameState.config.teamPlay;
  const opponents = getOpponents(seat, isTeamPlay, gameState.config.playerCount);
  const allVoid = opponents.every(o => memory.isVoidIn(o, suit));
  if (allVoid && suitCards.length > 0) {
    score -= 20;
    reasons.push(`Protivnici nemaju ${SUIT_DISPLAY[suit]} — tu mogu škartirati. Vodi drugu boju`);
  }

  if (isTeamPlay) {
    const partnerVoid = memory.isVoidIn(partnerSeat(seat), suit);
    if (partnerVoid && !master) {
      score -= 10;
      reasons.push('Partner nema ovu boju pa ti ne može pomoći');
    }
  }

  if (CARD_POINTS[card.rank].ponti > 0 && !master) {
    score -= 10;
    reasons.push('As bez zaštite — trica ili duja ga lako odnesu');
  }

  if (!TOP_RANKS.includes(card.rank) && CARD_POINTS[card.rank].terzi === 0 && CARD_POINTS[card.rank].ponti === 0) {
    if (suitCards.length === 1) {
      score -= 5;
      reasons.push('Sama lišo karta — ne nosi ništa');
    }
  }

  return finish(score, reasons, card);
}

function evaluateFollow(card, seat, hand, legalPlays, gameState, memory) {
  const { currentTrick, ledSuit } = gameState;
  let score = 50;
  const reasons = [];

  const isTeamPlay = gameState.config.teamPlay;
  const trickSize = gameState.config.playerCount;
  const currentWinner = findCurrentWinner(currentTrick, ledSuit);

  const partnerIsWinning = isTeamPlay && teamOf(currentWinner.seat) === teamOf(seat);
  const isLastToPlay = currentTrick.length === trickSize - 1;
  const followingSuit = card.suit === ledSuit;
  const pts = cardValue(card);
  const winnerName = cName(currentWinner.card);

  // Škartavanje: never throw away a trica or duja while another card can go.
  if (!followingSuit && isTricaOrDuja(card) && legalPlays.some(c => !isTricaOrDuja(c))) {
    score -= 30;
    reasons.push('Ne škartiraj tricu ni duju — čuvaj ih za svoju boju');
    return finish(score, reasons, card);
  }

  if (partnerIsWinning) {
    if (followingSuit) {
      if (isLastToPlay && pts > 0) {
        score += 20 + pts * 5;
        reasons.push('Naša ruka — dodaj partneru ponte i bele');
        reasons.push(`${cName(card)} ${pointDesc(card)}`);
      } else if (isLastToPlay) {
        score += 10;
        reasons.push('Naša ruka, ti si zadnji — slobodno baci nižu kartu');
      }
      if (RANK_POWER[card.rank] < RANK_POWER[currentWinner.card.rank]) {
        score += 10;
        reasons.push('Čuvaj jaču kartu za kasnije — partner već drži ruku');
      } else {
        score -= 5;
        reasons.push('Ne troši jaču kartu kad partner već drži ruku');
      }
    } else if (pts > 0) {
      score += 20 + pts * 5;
      reasons.push('Naša ruka — baci ponte i bele, i bez boje se broje');
      reasons.push(`${cName(card)} ${pointDesc(card)}`);
    } else {
      score += 5;
      reasons.push('Nemaš tu boju — lišo karta partneru ne donosi ništa');
    }
    return finish(score, reasons, card);
  }

  if (followingSuit) {
    const canBeat = RANK_POWER[card.rank] > RANK_POWER[currentWinner.card.rank];
    if (canBeat) {
      score += 25;
      reasons.push(`Jača od ${winnerName} — uzimaš ruku protivniku`);
      if (isMaster(card, memory, hand)) {
        score += 10;
        reasons.push(`Najjača preostala ${inSuit(card.suit)} — sigurno uzimanje`);
      }
      const legalBeaters = legalPlays.filter(c =>
        c.suit === ledSuit && RANK_POWER[c.rank] > RANK_POWER[currentWinner.card.rank]
      );
      if (legalBeaters.length > 1 && legalBeaters.every(c => RANK_POWER[card.rank] <= RANK_POWER[c.rank])) {
        score += 5;
        reasons.push('Najmanja karta koja pobjeđuje — jaču čuvaš za kasnije');
      }
    } else if (pts === 0) {
      score += 10;
      reasons.push(`Slabija od ${winnerName} — baci lišo da ne pokloniš ponte`);
    } else if (RANK_POWER[card.rank] <= 4) {
      score += 5;
      reasons.push('Ne možeš prebiti — barem baci nižu kartu');
    } else {
      score -= 15;
      reasons.push(`Ne možeš prebiti ${winnerName}, a ova karta ${pointDesc(card)} — pokloniš ponte protivniku`);
    }
  } else if (pts === 0) {
    score += 15;
    reasons.push('Nemaš tu boju — škartiraj lišo kartu');
  } else {
    score -= 15;
    reasons.push(`Nemaš tu boju, a ova karta ${pointDesc(card)} — pokloniš ponte protivniku`);
  }

  return finish(score, reasons, card);
}

// --- Dančarski horor: the goal is to collect as few ponte as possible ---

function isAsBata(card) {
  return card.rank === 1 && card.suit === 'bate';
}

// Ace of bate is worth 11 ponte in this variant; bele count a third of a ponat.
function uManjeValue(card) {
  return isAsBata(card) ? 33 : cardValue(card);
}

function uManjeDesc(card) {
  return isAsBata(card) ? 'nosi 11 ponata' : pointDesc(card);
}

function evaluateLeadUManje(card, hand, memory) {
  let score = 50;
  const reasons = [];
  const higherOut = memory.getRemainingInSuit(card.suit)
    .filter(c => RANK_POWER[c.rank] > RANK_POWER[card.rank] && !hand.some(h => h.suit === c.suit && h.rank === c.rank)).length;

  if (higherOut === 0) {
    score -= 25;
    reasons.push(`Najjača preostala karta ${inSuit(card.suit)} — sigurno uzimaš ruku i ponte`);
  } else if (RANK_POWER[card.rank] <= 4) {
    score += 15;
    reasons.push('Niska karta — ruku će vjerojatno uzeti netko drugi');
  }

  const v = uManjeValue(card);
  if (v > 0) {
    score -= 5 + v;
    reasons.push(`Ako ruka ostane tebi, nosiš i ovu kartu: ${cName(card)} ${uManjeDesc(card)}`);
  }

  return finish(score, reasons, card);
}

function evaluateFollowUManje(card, gameState) {
  const { currentTrick, ledSuit } = gameState;
  let score = 50;
  const reasons = [];
  const winner = findCurrentWinner(currentTrick, ledSuit);
  const isLast = currentTrick.length === gameState.config.playerCount - 1;
  const trickValue = currentTrick.reduce((n, e) => n + uManjeValue(e.card), 0);
  const v = uManjeValue(card);
  const beats = card.suit === ledSuit && RANK_POWER[card.rank] > RANK_POWER[winner.card.rank];

  if (beats) {
    score -= 15 + trickValue + v;
    reasons.push(isLast
      ? 'Uzimaš ruku sa svim pontima u njoj — cilj je skupiti što manje'
      : 'Trenutno uzimaš ruku — netko te još može prebiti, ali riskiraš ponte');
  } else {
    score += 15 + v;
    reasons.push(card.suit === ledSuit
      ? `Slabija od ${cName(winner.card)} — ruka nije tvoja`
      : 'Nemaš tu boju — ruka nije tvoja');
    if (v > 0) reasons.push(`Riješi se ponata dok ruku nosi drugi: ${cName(card)} ${uManjeDesc(card)}`);
  }

  return finish(score, reasons, card);
}

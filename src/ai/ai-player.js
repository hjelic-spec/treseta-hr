import { CardMemory } from './memory.js';
import { perfectChooseCard } from './perfect-strategy.js';
import { shouldSignal } from './signal-logic.js';
import { partnerSeat } from '../core/constants.js';

const HUMAN_SEAT = 'south';

export class AIPlayer {
  constructor(seat, playerCount = 4) {
    this.seat = seat;
    this.playerCount = playerCount;
    this.memory = new CardMemory(playerCount);
    this.resetHand();
  }

  resetHand() {
    this.memory.reset();
    this.lastPartnerSignal = null;
    this.partnerSignals = {};
    this.partnerLeads = [];
  }

  isPartner(seat) {
    return this.playerCount === 4 && seat === partnerSeat(this.seat);
  }

  recordCard(seat, card, ledSuit, isLead = false) {
    this.memory.recordPlay(seat, card, ledSuit);
    if (!this.isPartner(seat)) return;
    if (isLead) this.partnerLeads.push(card.suit);
    if (this.lastPartnerSignal && !this.lastPartnerSignal.suit) {
      this.partnerSignals[card.suit] = this.lastPartnerSignal.type;
      this.lastPartnerSignal = null;
    }
  }

  recordSignal(signal) {
    if (this.isPartner(signal.seat)) {
      this.lastPartnerSignal = { ...signal, suit: null };
    }
  }

  decidePlay(hand, gameState) {
    const coop = this.isPartner(HUMAN_SEAT)
      ? { partner: HUMAN_SEAT, signals: this.partnerSignals, leads: this.partnerLeads }
      : null;
    return perfectChooseCard(this.seat, gameState.hands, gameState, coop);
  }

  decideSignal(hand, cardToPlay) {
    if (!cardToPlay) return null;
    return shouldSignal(hand, cardToPlay);
  }
}

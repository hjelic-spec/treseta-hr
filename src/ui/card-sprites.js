import { cardDisplayName } from '../core/card.js';

const CARD_BASE_PATH = 'assets/cards';
// "Dubrovnik grb varijanta" by Berto456, CC BY-SA 4.0 (Wikimedia Commons); credited on the "O igri" page.
const COAT_OF_ARMS = 'assets/grb-dubrovnik.png';

export function renderCardSVG(card, width = 140, height = 252) {
  const src = `${CARD_BASE_PATH}/${card.suit}_${card.rank}.png`;
  return `<img src="${src}" width="${width}" height="${height}" alt="${cardDisplayName(card)}" draggable="false" style="border-radius:4px;">`;
}

export function renderCardBack(width = 140, height = 252) {
  return `<svg viewBox="0 0 70 126" width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="dbk-back-pattern" width="8" height="8" patternUnits="userSpaceOnUse">
        <path d="M0,4 L4,0 L8,4 L4,8 Z" fill="none" stroke="#ffffff" stroke-width="0.35" opacity="0.12"/>
      </pattern>
      <radialGradient id="dbk-back-glow" cx="50%" cy="50%" r="60%">
        <stop offset="0%" stop-color="#c3c7cc"/>
        <stop offset="100%" stop-color="#8f959c"/>
      </radialGradient>
      <radialGradient id="dbk-back-halo" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.35"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect x="1" y="1" width="68" height="124" rx="4" fill="#9ca1a7" stroke="#6c7278" stroke-width="1.2"/>
    <rect x="4.5" y="4.5" width="61" height="117" rx="3" fill="url(#dbk-back-glow)"/>
    <rect x="4.5" y="4.5" width="61" height="117" rx="3" fill="url(#dbk-back-pattern)"/>
    <rect x="4.5" y="4.5" width="61" height="117" rx="3" fill="none" stroke="#eef0f2" stroke-width="0.5" opacity="0.7"/>
    <rect x="8" y="8" width="54" height="110" rx="2" fill="none" stroke="#6c7278" stroke-width="0.35" opacity="0.6"/>
    <ellipse cx="35" cy="63" rx="24" ry="36" fill="url(#dbk-back-halo)"/>
    <image href="${COAT_OF_ARMS}" x="16.8" y="33" width="36.4" height="60" preserveAspectRatio="xMidYMid meet"/>
  </svg>`;
}


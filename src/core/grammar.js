// Croatian noun agreement: 1, 21, 41 ponat; 2–4, 22–24 ponta; otherwise ponata.
export function plural(n, one, few, many) {
  const d = Math.abs(n) % 10, h = Math.abs(n) % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}

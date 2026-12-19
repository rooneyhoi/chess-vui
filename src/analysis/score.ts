import type { Score } from '../engine/uci';

/** "+0.4", "−1.2", "0.0", "M3", "−M3". The sign is the caller's point of view; no language involved. */
export function formatScore(score: Score): string {
  if (score.kind === 'mate') {
    if (score.value === 0) return '#';
    return `${score.value < 0 ? '−' : ''}M${Math.abs(score.value)}`;
  }
  const pawns = Math.abs(score.value) / 100;
  const shown = pawns >= 10 ? Math.min(pawns, 99).toFixed(0) : pawns.toFixed(1);
  return shown === '0.0' ? '0.0' : `${score.value < 0 ? '−' : '+'}${shown}`;
}

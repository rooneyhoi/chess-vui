import type { Color } from '../core/types';
import type { Score } from '../engine/uci';
import { t } from '../i18n';

export interface WhiteEval {
  /** Share of the bar that belongs to White, 0 to 1. */
  share: number;
  /** "+0.4", "−1.2", "M3", "−M3", or "1–0" / "0–1" once the game is decided. */
  label: string;
  whiteAhead: boolean;
  /** True when the position is within a fifth of a pawn of equal. */
  even: boolean;
}

/** Engine scores are from the side to move; the bar always shows White's point of view. */
export function describeEval(score: Score, turn: Color): WhiteEval {
  if (score.kind === 'mate') {
    // A positive mate is a win for the side to move; zero means that side is already checkmated.
    const whiteWins = score.value > 0 ? turn === 'white' : turn === 'black';
    const moves = Math.abs(score.value);
    const label = moves === 0 ? (whiteWins ? '1–0' : '0–1') : `${whiteWins ? '' : '−'}M${moves}`;
    return { share: whiteWins ? 1 : 0, label, whiteAhead: whiteWins, even: false };
  }
  const cp = turn === 'white' ? score.value : -score.value;
  // Same curve as Lichess's evaluation bar: even stays near the middle, a rook up is mostly full.
  const share = 1 / (1 + Math.exp(-0.004 * cp));
  const pawns = Math.abs(cp) / 100;
  const shown = pawns >= 10 ? Math.min(pawns, 99).toFixed(0) : pawns.toFixed(1);
  const label = shown === '0.0' ? '0.0' : `${cp < 0 ? '−' : '+'}${shown}`;
  return { share, label, whiteAhead: cp >= 0, even: Math.abs(cp) < 20 };
}

/** The advantage bar beside the board. White fills from the side the White pieces start on. */
export class EvalBar {
  private readonly fill = document.createElement('div');
  private readonly label = document.createElement('span');
  private current: WhiteEval | null = null;
  private flipped = false;

  constructor(private readonly host: HTMLElement) {
    this.fill.className = 'eval-fill';
    this.label.className = 'eval-label';
    this.host.classList.add('eval-bar');
    this.host.setAttribute('role', 'img');
    this.host.replaceChildren(this.fill, this.label);
    this.render();
  }

  /** The player's side is at the bottom of the board, so the bar flips with it. */
  setOrientation(color: Color): void {
    this.flipped = color === 'black';
    this.render();
  }

  set(score: Score, turn: Color): void {
    this.current = describeEval(score, turn);
    this.render();
  }

  /** Back to "not calculated yet" (new game). */
  clear(): void {
    this.current = null;
    this.render();
  }

  /** Re-draws text after the language changed. */
  render(): void {
    const cur = this.current;
    this.host.classList.toggle('flipped', this.flipped);
    this.fill.style.height = `${(cur ? cur.share : 0.5) * 100}%`;
    this.label.textContent = cur ? cur.label : '';

    // The number sits at the end of the side that is ahead, in a colour that reads on that side.
    const whiteAtBottom = !this.flipped;
    const atBottom = cur ? cur.whiteAhead === whiteAtBottom : false;
    this.label.dataset.pos = atBottom ? 'bottom' : 'top';
    this.label.dataset.tone = !cur || cur.whiteAhead ? 'dark' : 'light';
    this.label.hidden = !cur;

    const text = !cur
      ? t('evalbar.unknown')
      : t(cur.even ? 'evalbar.even' : cur.whiteAhead ? 'evalbar.white' : 'evalbar.black', {
          value: cur.label,
        });
    this.host.title = text;
    this.host.setAttribute('aria-label', `${t('evalbar.label')}: ${text}`);
  }
}

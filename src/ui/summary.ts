import type { Key } from '@lichess-org/chessground/types';
import type { Grade } from '../analysis/grade';
import { gradeCounts, judgePuzzleMove, worstMistakes } from '../analysis/summary';
import type { MoveAnalysis } from '../analysis/types';
import { ChessGame } from '../core/game';
import type { Color, PromotionPiece, Square } from '../core/types';
import { t } from '../i18n';
import { noteSentences } from '../i18n/note';
import { localizeSan } from '../i18n/notation';
import { BoardView } from './board';
import { formatDelta } from './notes';
import { el, openModal, type Modal } from './modal';

export interface SummarySource {
  playerColor(): Color;
  /** Text for the headline: the result of the game, or "not over yet". */
  headline(): string;
  /** Graded moves of the user. */
  analyses(): MoveAnalysis[];
  /** Moves of the user that are waiting for a grade, and ones that could not be graded. */
  counts(): { pending: number; failed: number };
}

const GRADES: Grade[] = ['good', 'inaccuracy', 'mistake', 'blunder'];

/** Full-move number of a half-move: plies 1 and 2 are move 1. */
function moveNumber(ply: number): number {
  return Math.ceil(ply / 2);
}

/**
 * End-of-game dialog: grade counts, and the user's three costliest moves as little puzzles ("find
 * a better move") on a board set up before the mistake (spec section 3, step 4).
 */
export class SummaryDialog {
  private modal: Modal | null = null;
  private countsEl: HTMLElement | null = null;
  private puzzlesEl: HTMLElement | null = null;
  private board: BoardView | null = null;
  private puzzleKey = '';
  private index = 0;

  constructor(private readonly source: SummarySource) {}

  isOpen(): boolean {
    return this.modal !== null;
  }

  open(): void {
    if (this.modal) return;
    this.modal = openModal(t('summary.title'), () => {
      this.board?.destroy();
      this.board = null;
      this.modal = null;
      this.puzzleKey = '';
      this.index = 0;
    });
    this.countsEl = el('div', 'summary-counts');
    this.puzzlesEl = el('div', 'summary-puzzles');
    this.modal.body.append(this.countsEl, this.puzzlesEl);
    this.refresh();
  }

  /** Redraws after new grades arrive; a puzzle in progress is left alone unless the list changed. */
  refresh(): void {
    if (!this.modal || !this.countsEl || !this.puzzlesEl) return;
    const analyses = this.source.analyses();
    const { pending, failed } = this.source.counts();

    const counts = gradeCounts(analyses);
    const line = el('p', 'counts-line');
    for (const grade of GRADES) {
      const badge = el('span', `count grade-${grade}`, `${t(`grade.${grade}`)}: ${counts[grade]}`);
      line.append(badge, ' ');
    }
    this.countsEl.replaceChildren(
      el('p', 'headline', this.source.headline()),
      el('p', undefined, t('summary.counts', { count: analyses.length })),
      line,
      ...(pending > 0 ? [el('p', 'muted', t('summary.pending', { count: pending }))] : []),
      ...(failed > 0 ? [el('p', 'muted', t('summary.failed', { count: failed }))] : []),
    );

    const worst = worstMistakes(analyses);
    const key = worst.map((m) => m.ply).join(',');
    if (key === this.puzzleKey) return;
    this.puzzleKey = key;
    this.index = 0;
    this.renderPuzzle(worst);
  }

  private renderPuzzle(worst: MoveAnalysis[]): void {
    const host = this.puzzlesEl;
    if (!host) return;
    this.board?.destroy();
    this.board = null;

    if (worst.length === 0) {
      const { pending } = this.source.counts();
      const message =
        this.source.analyses().length === 0 && pending === 0
          ? t('summary.noMoves')
          : pending > 0
            ? ''
            : t('summary.noMistakes');
      host.replaceChildren(el('p', undefined, message));
      return;
    }

    const analysis = worst[this.index] ?? worst[0];
    if (!analysis) return;
    const color = this.source.playerColor();
    const game = new ChessGame(analysis.fenBefore);

    const task = el(
      'p',
      'puzzle-task',
      t('summary.task', {
        number: moveNumber(analysis.ply),
        played: localizeSan(analysis.san),
        delta: formatDelta(analysis.delta),
      }),
    );
    const result = el('div', 'puzzle-result');
    result.setAttribute('role', 'status');
    const boardHost = el('div', 'puzzle-board');
    const frame = el('div', 'puzzle-frame');
    frame.append(boardHost);

    const retry = el('button', undefined, t('summary.retry'));
    const answer = el('button', undefined, t('summary.showAnswer'));
    const prev = el('button', undefined, t('summary.prev'));
    const next = el('button', undefined, t('summary.next'));
    for (const b of [retry, answer, prev, next]) b.type = 'button';
    retry.classList.add('puzzle-retry');
    answer.classList.add('puzzle-answer');
    prev.disabled = this.index === 0;
    next.disabled = this.index >= worst.length - 1;
    retry.hidden = true;

    const go = (delta: number): void => {
      this.index += delta;
      this.renderPuzzle(worst);
    };
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));

    const board = new BoardView(boardHost, {
      onMove: (from: Square, to: Square, promotion?: PromotionPiece) => {
        const played = game.play(from, to, promotion);
        if (!played) {
          board.sync(game, { movableColor: color });
          return;
        }
        const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
        const verdict = judgePuzzleMove(analysis, uci);
        if (verdict === 'correct') {
          board.sync(game, { movableColor: null });
          result.className = 'puzzle-result ok';
          result.replaceChildren(
            el('p', undefined, t('summary.correct', { move: localizeSan(played.san) })),
          );
          retry.hidden = true;
          answer.hidden = true;
        } else {
          game.undo();
          board.sync(game, { movableColor: color });
          result.className = 'puzzle-result bad';
          result.replaceChildren(
            el('p', undefined, t(verdict === 'same' ? 'summary.samePlayed' : 'summary.wrong')),
          );
        }
      },
    });
    board.setOrientation(color);
    board.sync(game, { movableColor: color });
    this.board = board;

    retry.addEventListener('click', () => this.renderPuzzle(worst));
    answer.addEventListener('click', () => {
      if (analysis.bestMove) {
        board.setShapes([
          {
            orig: analysis.bestMove.slice(0, 2) as Key,
            dest: analysis.bestMove.slice(2, 4) as Key,
            brush: 'green',
          },
        ]);
      }
      board.sync(game, { movableColor: null });
      result.className = 'puzzle-result shown';
      result.replaceChildren(...noteSentences(analysis).map((s) => el('p', undefined, s)));
      answer.hidden = true;
      retry.hidden = false;
    });

    const nav = el('div', 'puzzle-nav');
    nav.append(
      prev,
      el('span', 'puzzle-count', t('summary.puzzle', { n: this.index + 1, total: worst.length })),
      next,
    );
    const actions = el('div', 'puzzle-actions');
    actions.append(answer, retry);
    host.replaceChildren(
      el('h3', undefined, t('summary.worst')),
      nav,
      task,
      frame,
      actions,
      result,
    );
  }
}

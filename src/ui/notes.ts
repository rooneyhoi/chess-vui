import type { Grade } from '../analysis/grade';
import type { MoveAnalysis } from '../analysis/types';
import type { Color, PlayedMove } from '../core/types';
import { t } from '../i18n';
import { noteSentences } from '../i18n/note';
import { localizeSan } from '../i18n/notation';

const GRADE_ICON: Record<Grade, string> = {
  good: '✅',
  inaccuracy: '⚠️',
  mistake: '❗',
  blunder: '❌',
};
const GRADE_MARK: Record<Grade, string> = {
  good: '✓',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

/** "−3.1" / "+0.4" with a real minus sign, as in the spec's example note. */
export function formatDelta(delta: number): string {
  const rounded = Math.round(Math.abs(delta) * 10) / 10;
  if (rounded === 0) return '0.0';
  return `${delta < 0 ? '−' : '+'}${rounded.toFixed(1)}`;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** The note for the user's latest move: a grade, the score change, and the better move. */
export type NoteState = 'pending' | 'failed' | 'none';

export function renderNoteCard(
  container: HTMLElement,
  analysis: MoveAnalysis | null,
  state: NoteState,
): void {
  if (!analysis) {
    container.className = 'note-card';
    const message =
      state === 'pending' ? t('note.pending') : state === 'failed' ? t('note.failed') : '';
    container.replaceChildren(message ? el('p', 'note-pending', message) : '');
    return;
  }
  container.className = `note-card grade-${analysis.grade}`;

  const head = el('p', 'note-head');
  head.append(
    el('strong', undefined, `${GRADE_ICON[analysis.grade]} ${t(`grade.${analysis.grade}`)}`),
    el('span', 'note-delta', ` (${formatDelta(analysis.delta)})`),
  );
  container.replaceChildren(
    head,
    ...noteSentences(analysis).map((line) => el('p', undefined, line)),
  );
}

/** Only the latest rows are shown: the full game is kept, the list is for the moves in play. */
export const MOVE_LIST_ROWS = 10;

/** Move pairs ("12. e4 e5"), with a grade mark after each of the user's moves. */
export function renderMoveList(
  container: HTMLElement,
  moves: PlayedMove[],
  analyses: Map<number, MoveAnalysis>,
  playerColor: Color,
): void {
  const item = (move: PlayedMove | undefined): (HTMLElement | string)[] => {
    if (!move) return [];
    const san = el('span', 'san', localizeSan(move.san));
    if (move.san.endsWith('#')) san.title = t('move.mate');
    else if (move.san.endsWith('+')) san.title = t('move.check');
    const nodes: (HTMLElement | string)[] = [san];
    const analysis = move.color === playerColor ? analyses.get(move.ply) : undefined;
    if (analysis) {
      const mark = el('span', `mark grade-${analysis.grade}`, GRADE_MARK[analysis.grade]);
      mark.title = `${t(`grade.${analysis.grade}`)} (${formatDelta(analysis.delta)})`;
      nodes.push(mark);
    }
    return nodes;
  };

  const rows = Math.ceil(moves.length / 2);
  const first = Math.max(0, rows - MOVE_LIST_ROWS);
  const items = Array.from({ length: rows - first }, (_, k) => {
    const i = first + k;
    const li = el('li');
    li.value = i + 1; // numbering follows the real move number, not the position in the list
    const white = item(moves[i * 2]);
    const black = item(moves[i * 2 + 1]);
    li.append(...white, ...(black.length ? [' ', ...black] : []));
    return li;
  });
  if (first > 0) items.unshift(el('li', 'more', '…'));
  container.replaceChildren(...items);
}

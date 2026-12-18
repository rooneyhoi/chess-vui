import type { Grade } from '../analysis/grade';
import type { MoveAnalysis } from '../analysis/types';
import type { Color, PlayedMove } from '../core/types';

// Vietnamese only for now; milestone M6 moves these into the i18n files and M5 adds the reasons.
const GRADE_TEXT: Record<Grade, { icon: string; label: string; mark: string }> = {
  good: { icon: '✅', label: 'Tốt', mark: '✓' },
  inaccuracy: { icon: '⚠️', label: 'Thiếu chính xác', mark: '?!' },
  mistake: { icon: '❗', label: 'Sai lầm', mark: '?' },
  blunder: { icon: '❌', label: 'Sai lầm nghiêm trọng', mark: '??' },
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
      state === 'pending'
        ? 'Đang chấm nước đi…'
        : state === 'failed'
          ? 'Không chấm được nước này.'
          : '';
    container.replaceChildren(message ? el('p', 'note-pending', message) : '');
    return;
  }
  const text = GRADE_TEXT[analysis.grade];
  container.className = `note-card grade-${analysis.grade}`;

  const head = el('p', 'note-head');
  head.append(
    el('strong', undefined, `${text.icon} ${text.label}`),
    el('span', 'note-delta', ` (${formatDelta(analysis.delta)})`),
  );
  const lines: HTMLElement[] = [head];
  if (analysis.allowedMate) lines.push(el('p', undefined, 'Đối thủ có thể chiếu hết bạn.'));
  if (analysis.missedMate) lines.push(el('p', undefined, 'Bạn đã bỏ lỡ nước chiếu hết.'));
  if (!analysis.playedBest && analysis.bestSan) {
    lines.push(el('p', undefined, `Nên đi: ${analysis.bestSan}`));
  }
  container.replaceChildren(...lines);
}

/** Move pairs ("12. e4 e5"), with a grade mark after each of the user's moves. */
export function renderMoveList(
  container: HTMLElement,
  moves: PlayedMove[],
  analyses: Map<number, MoveAnalysis>,
  playerColor: Color,
): void {
  const item = (move: PlayedMove | undefined): (HTMLElement | string)[] => {
    if (!move) return [];
    const nodes: (HTMLElement | string)[] = [el('span', 'san', move.san)];
    const analysis = move.color === playerColor ? analyses.get(move.ply) : undefined;
    if (analysis) {
      const mark = el('span', `mark grade-${analysis.grade}`, GRADE_TEXT[analysis.grade].mark);
      mark.title = `${GRADE_TEXT[analysis.grade].label} (${formatDelta(analysis.delta)})`;
      nodes.push(mark);
    }
    return nodes;
  };

  container.replaceChildren(
    ...Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => {
      const li = el('li');
      li.value = i + 1;
      const white = item(moves[i * 2]);
      const black = item(moves[i * 2 + 1]);
      li.append(...white, ...(black.length ? [' ', ...black] : []));
      return li;
    }),
  );
}

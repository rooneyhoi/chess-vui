import type { MoveAnalysis } from '../analysis/types';
import type { PieceLetter, PieceOn, Reason } from '../analysis/reasons';
import { t } from './index';

const upperFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function pieceName(letter: PieceLetter | undefined): string {
  return letter ? t(`piece.${letter}`) : '';
}

/** Parameters for the sentence template: names in lower case, plus `Piece`/`By` for sentence starts. */
function reasonParams(reason: Reason): Record<string, unknown> {
  const on = (p: PieceOn | undefined, name: string): Record<string, string> =>
    p ? { [name]: pieceName(p.piece), [`${name}Square`]: p.square } : {};
  const [a, b] = reason.targets ?? [];
  const piece = pieceName(reason.piece);
  const by = pieceName(reason.by?.piece);
  return {
    piece,
    Piece: upperFirst(piece),
    square: reason.square,
    by,
    By: upperFirst(by),
    bySquare: reason.by?.square,
    ...on(reason.targets?.[0], 'back'),
    ...on(a, 'a'),
    ...on(b, 'b'),
    gave: pieceName(reason.gave),
    got: pieceName(reason.got),
    count: reason.mateIn ?? 1,
  };
}

/** The sentence for a reason. Mate reasons use plural keys; the rest have a single form. */
export function reasonText(reason: Reason): string {
  return t(`reason.${reason.id}`, reasonParams(reason));
}

/**
 * "12. Be2 Nc6 13. O-O" / "12… Be7 13. O-O". `ply` is the half-move the first SAN is played at.
 * A line is only as long as the engine gave, cut to `maxPlies`.
 */
export function formatLine(ply: number, sans: string[], maxPlies = 4): string {
  const parts: string[] = [];
  sans.slice(0, maxPlies).forEach((san, i) => {
    const current = ply + i;
    const number = Math.ceil(current / 2);
    const white = current % 2 === 1;
    if (white) parts.push(`${number}.`);
    else if (i === 0) parts.push(`${number}…`);
    parts.push(san);
  });
  return parts.join(' ');
}

/** The opponent's reply, with "…" in front when the opponent plays Black (as in "…Qxf3"). */
function threatMove(analysis: MoveAnalysis, san: string): string {
  return analysis.color === 'white' ? `…${san}` : san;
}

/** Sentences of the note for one analysed move, after the grade headline. Empty for good moves. */
export function noteSentences(analysis: MoveAnalysis): string[] {
  if (analysis.grade === 'good') return [];
  const lines: string[] = [];
  const { reason } = analysis;
  if (reason) {
    lines.push(reasonText(reason));
    if (reason.threat && reason.id !== 'missed_mate') {
      lines.push(t('note.threat', { move: threatMove(analysis, reason.threat) }));
    }
  }
  if (!analysis.playedBest && analysis.bestSan) {
    lines.push(t('note.best', { move: analysis.bestSan }));
    if (!reason && analysis.bestLine.length > 1) {
      lines.push(t('note.line', { line: formatLine(analysis.ply, analysis.bestLine) }));
    }
  }
  return lines;
}

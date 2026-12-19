import { Chess } from 'chess.js';
import { consequence } from '../analysis/consequence';
import { describeMoves } from '../analysis/hints';
import type { MoveAnalysis } from '../analysis/types';
import type { Color } from '../core/types';
import type { PieceOn, Reason } from '../analysis/reasons';
import { describeStep, lineItem } from './hint';
import { t } from './index';
import { localizeSan } from './notation';
import { pieceParams, squareName, upperFirst } from './pieces';

export { pieceParams, squareName };

function squareParam(role: string, on: PieceOn | undefined): Record<string, string> {
  return on ? { [`${role}Square`]: squareName(on.square) } : {};
}

/**
 * Whose piece each role is, from the point of view of the player whose move was graded. The
 * detectors always use the roles this way: the mover's pieces are the ones in danger (piece, back,
 * a, b, gave), the opponent's are the ones doing the damage (by) or the ones won (got); only a
 * missed capture is about an opponent piece in the `piece` role.
 */
function reasonParams(reason: Reason, mover: Color): Record<string, unknown> {
  const opponent: Color = mover === 'white' ? 'black' : 'white';
  const [a, b] = reason.targets ?? [];
  const back = reason.targets?.[0];
  return {
    ...pieceParams('piece', reason.piece, reason.id === 'missed_capture' ? opponent : mover),
    ...pieceParams('by', reason.by?.piece, opponent),
    ...pieceParams('back', back?.piece, mover),
    ...pieceParams('a', a?.piece, mover),
    ...pieceParams('b', b?.piece, mover),
    ...pieceParams('gave', reason.gave, mover),
    ...pieceParams('got', reason.got, opponent),
    square: reason.square ? squareName(reason.square) : undefined,
    ...squareParam('by', reason.by),
    ...squareParam('back', back),
    ...squareParam('a', a),
    ...squareParam('b', b),
    count: reason.mateIn ?? 1,
  };
}

/** The sentence for a reason. Mate reasons use plural keys; the rest have a single form. */
export function reasonText(reason: Reason, mover: Color): string {
  return t(`reason.${reason.id}`, reasonParams(reason, mover));
}

/**
 * "12. Be2 Nc6 13. O-O" / "12… Be7 13. O-O". `ply` is the half-move the first SAN is played at.
 * A line is only as long as the engine gave, cut to `maxPlies`.
 */
export function formatLine(ply: number, sans: string[], maxPlies = 4): string {
  const parts: string[] = [];
  sans.slice(0, maxPlies).forEach((rawSan, i) => {
    const san = localizeSan(rawSan);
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
  const move = localizeSan(san);
  return analysis.color === 'white' ? `…${move}` : move;
}

/** The best line in the note is cut here: "you, your opponent, you" is as far as a learner follows. */
const NOTE_LINE_STEPS = 3;

/** The position after the move that was played, or null when the stored position is unusable. */
function positionAfter(analysis: MoveAnalysis): string | null {
  try {
    const chess = new Chess(analysis.fenBefore);
    chess.move({
      from: analysis.played.slice(0, 2),
      to: analysis.played.slice(2, 4),
      promotion: analysis.played.slice(4, 5) || undefined,
    });
    return chess.fen();
  } catch {
    return null;
  }
}

/** "{what} ({san})" for the first move of a SAN line, spelled out in words. Null when not possible. */
function wordsFor(fen: string, sans: readonly string[], side: 'you' | 'opponent') {
  const step = describeMoves(fen, sans.slice(0, 1), 'san', side)[0];
  if (!step) return null;
  const what = describeStep(step);
  return { what, What: upperFirst(what), san: localizeSan(step.san) };
}

/** The sentence about the opponent's reply, from what the board shows after the move. */
function riskSentence(analysis: MoveAnalysis, fenAfter: string): string | null {
  const reply = analysis.replyLine;
  if (!reply || reply.length === 0) return null;
  const words = wordsFor(fenAfter, reply, 'opponent');
  if (!words) return null;
  const outcome = consequence(fenAfter, reply);
  if (!outcome) {
    return [
      t('note.risk_none', { pawns: Math.abs(analysis.delta).toFixed(1) }),
      t('note.reply', words),
    ].join(' ');
  }
  if (outcome.mate) return t('note.risk_mate', words);
  if (outcome.lost) {
    return t('note.risk_piece', {
      ...words,
      ...pieceParams('piece', outcome.lost.piece, analysis.color),
      square: squareName(outcome.lost.square),
    });
  }
  return t('note.risk_net', { ...words, count: outcome.net });
}

/**
 * Sentences of the note for one analysed move, after the grade headline. Empty for good moves.
 *
 * 1. A detector named the reason: that sentence and the opponent's threat.
 * 2. No reason, but the opponent's reply costs something on the board (material, or mate).
 * 3. Neither: only the score and the opponent's best reply, no invented cause.
 * Then the better move in words and, when no reason was named, the better line. Fields that older
 * stored analyses lack (`replyLine`) or a position that cannot be replayed just leave a sentence out.
 */
export function noteSentences(analysis: MoveAnalysis): string[] {
  if (analysis.grade === 'good') return [];
  const lines: string[] = [];
  const { reason } = analysis;
  const fenAfter = reason ? null : positionAfter(analysis);
  if (reason) {
    lines.push(reasonText(reason, analysis.color));
    if (reason.threat && reason.id !== 'missed_mate') {
      lines.push(t('note.threat', { move: threatMove(analysis, reason.threat) }));
    }
  } else if (fenAfter) {
    const risk = riskSentence(analysis, fenAfter);
    if (risk) lines.push(risk);
  }
  if (!analysis.playedBest && analysis.bestSan) {
    const words = wordsFor(analysis.fenBefore, analysis.bestLine, 'you');
    lines.push(
      words ? t('note.best', words) : t('note.best_plain', { move: localizeSan(analysis.bestSan) }),
    );
    if (!reason && analysis.bestLine.length > 1) {
      const steps = describeMoves(
        analysis.fenBefore,
        analysis.bestLine,
        'san',
        'you',
        NOTE_LINE_STEPS,
      );
      if (steps.length > 1) {
        lines.push(t('note.line_head'), ...steps.map((step) => `• ${lineItem(step)}`));
      } else {
        lines.push(t('note.line', { line: formatLine(analysis.ply, analysis.bestLine) }));
      }
    }
  }
  return lines;
}

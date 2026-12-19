import type { MoveAnalysis } from '../analysis/types';
import type { PieceLetter, PieceOn, Reason } from '../analysis/reasons';
import { hasKey, t } from './index';
import { localizeSan } from './notation';

const upperFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Grammatical forms some languages need (German: der/den/dem/einen). Others use the bare name. */
const FORMS = ['Nom', 'Acc', 'Dat', 'AccInd'] as const;

/**
 * Template parameters for one piece role, e.g. role "by": `by`, `By` (sentence start),
 * `byNom`, `ByNom`, `byAcc`, `byDat`, `byAccInd`. A form missing from the language falls back
 * to the bare piece name, so English and Vietnamese need no extra keys.
 */
function pieceParams(role: string, letter: PieceLetter | undefined): Record<string, string> {
  if (!letter) return {};
  const bare = t(`piece.${letter}`);
  const params: Record<string, string> = { [role]: bare, [upperFirst(role)]: upperFirst(bare) };
  for (const form of FORMS) {
    const key = `pieceForm.${form.charAt(0).toLowerCase()}${form.slice(1)}.${letter}`;
    const word = hasKey(key) ? t(key) : bare;
    params[`${role}${form}`] = word;
    params[`${upperFirst(role)}${form}`] = upperFirst(word);
  }
  return params;
}

function squareParam(role: string, on: PieceOn | undefined): Record<string, string> {
  return on ? { [`${role}Square`]: on.square } : {};
}

function reasonParams(reason: Reason): Record<string, unknown> {
  const [a, b] = reason.targets ?? [];
  const back = reason.targets?.[0];
  return {
    ...pieceParams('piece', reason.piece),
    ...pieceParams('by', reason.by?.piece),
    ...pieceParams('back', back?.piece),
    ...pieceParams('a', a?.piece),
    ...pieceParams('b', b?.piece),
    ...pieceParams('gave', reason.gave),
    ...pieceParams('got', reason.got),
    square: reason.square,
    ...squareParam('by', reason.by),
    ...squareParam('back', back),
    ...squareParam('a', a),
    ...squareParam('b', b),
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
    lines.push(t('note.best', { move: localizeSan(analysis.bestSan) }));
    if (!reason && analysis.bestLine.length > 1) {
      lines.push(t('note.line', { line: formatLine(analysis.ply, analysis.bestLine) }));
    }
  }
  return lines;
}

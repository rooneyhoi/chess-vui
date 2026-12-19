import type { HintData, LineStep } from '../analysis/hints';
import type { Observation } from '../analysis/themes';
import { formatScore } from '../analysis/score';
import type { RankedMove } from '../engine/analyzer';
import { t } from './index';
import { pieceParams, squareName } from './note';
import { localizeSan } from './notation';

export const HINT_STEPS = 4;
/** The fifth step is the list of the best three moves, shown on request after the four steps. */
export const TOP_TIER = HINT_STEPS + 1;

export interface HintSection {
  tier: number;
  title: string;
  lines: string[];
}

const upperFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * One move in words: which piece (with its colour), from where, to where, what it takes, and
 * whether it gives check. "the white pawn on C3 takes the black pawn on D4".
 */
export function describeStep(step: LineStep): string {
  const other = step.color === 'white' ? 'black' : 'white';
  let text: string;
  if (step.castle) {
    text = t(`hint.step.castle_${step.castle}`);
  } else {
    const key = step.enPassant ? 'enpassant' : step.captured ? 'capture' : 'move';
    text = t(`hint.step.${key}`, {
      ...pieceParams('piece', step.piece, step.color),
      ...pieceParams('captured', step.captured, other),
      from: squareName(step.from),
      to: squareName(step.to),
    });
  }
  if (step.promotion) {
    text += t('hint.step.promotion', pieceParams('promo', step.promotion, step.color));
  }
  if (step.mate) text += t('hint.step.mate');
  else if (step.check) text += t('hint.step.check');
  return text;
}

function lineItem(step: LineStep): string {
  const what = describeStep(step);
  return t('hint.step.item', {
    who: t(`hint.step.${step.side}`),
    what,
    What: upperFirst(what),
    san: localizeSan(step.san),
  });
}

function directionText(hint: HintData): string {
  const { direction, mover } = hint;
  // A quiet position with nothing to point at gets its own sentence instead of an empty list.
  const id =
    direction.id === 'quiet' && !direction.observations?.length ? 'quiet_none' : direction.id;
  return t(`hint.direction.${id}`, {
    ...pieceParams('piece', direction.piece, mover),
    square: direction.square ? squareName(direction.square) : undefined,
    count: direction.mateIn ?? 1,
  });
}

function observationText(observation: Observation, mover: HintData['mover']): string {
  return t(`hint.observation.${observation.id}`, {
    ...pieceParams('piece', observation.piece, mover),
    square: observation.square ? squareName(observation.square) : undefined,
    count: observation.count ?? 1,
  });
}

function whyText(hint: HintData): string | null {
  const { why, mover } = hint;
  if (!why) return null;
  return t(`hint.why.${why.id}`, {
    ...pieceParams('piece', why.piece, mover),
    square: why.square ? squareName(why.square) : undefined,
    count: why.mateIn ?? 1,
  });
}

/**
 * The texts for steps 1 to `tier`, in the current language. Steps 1 to 4 come from the hint, step
 * 5 from the ranked moves (null until they have been calculated).
 */
export function hintSections(
  hint: HintData,
  tier: number,
  top: readonly RankedMove[] | null,
): HintSection[] {
  const sections: HintSection[] = [];
  const add = (step: number, lines: (string | null)[]): void => {
    if (tier >= step) {
      sections.push({
        tier: step,
        title: t(`hint.tier.${step}`),
        lines: lines.filter((line): line is string => line !== null),
      });
    }
  };
  add(1, [
    directionText(hint),
    ...(hint.direction.observations ?? []).map((o) => `• ${observationText(o, hint.mover)}`),
  ]);
  add(2, [
    t('hint.piece', {
      ...pieceParams('piece', hint.piece, hint.mover),
      square: squareName(hint.from),
    }),
  ]);
  const first = hint.line[0];
  add(3, [t('hint.move', { move: localizeSan(hint.san), what: first ? describeStep(first) : '' })]);
  add(4, [
    whyText(hint),
    t('hint.line'),
    ...hint.line.map((step, i) => `${i + 1}. ${lineItem(step)}`),
  ]);
  if (tier >= TOP_TIER && top) {
    add(
      TOP_TIER,
      top.map((m, i) => `${i + 1}. ${localizeSan(m.san)} (${formatScore(m.score)})`),
    );
  }
  return sections;
}

import type { HintData } from '../analysis/hints';
import { formatScore } from '../analysis/score';
import type { RankedMove } from '../engine/analyzer';
import { t } from './index';
import { formatLine, pieceParams, squareName } from './note';
import { localizeSan } from './notation';

export const HINT_STEPS = 4;
/** The fifth step is the list of the best three moves, shown on request after the four steps. */
export const TOP_TIER = HINT_STEPS + 1;

export interface HintSection {
  tier: number;
  title: string;
  lines: string[];
}

function directionText(hint: HintData): string {
  const { direction, mover } = hint;
  return t(`hint.direction.${direction.id}`, {
    ...pieceParams('piece', direction.piece, mover),
    square: direction.square ? squareName(direction.square) : undefined,
    count: direction.mateIn ?? 1,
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
  add(1, [directionText(hint)]);
  add(2, [
    t('hint.piece', {
      ...pieceParams('piece', hint.piece, hint.mover),
      square: squareName(hint.from),
    }),
  ]);
  add(3, [t('hint.move', { move: localizeSan(hint.san) })]);
  add(4, [
    whyText(hint),
    t('hint.line', { line: formatLine(hint.ply, hint.line, hint.line.length) }),
  ]);
  if (tier >= TOP_TIER && top) {
    add(
      TOP_TIER,
      top.map((m, i) => `${i + 1}. ${localizeSan(m.san)} (${formatScore(m.score)})`),
    );
  }
  return sections;
}

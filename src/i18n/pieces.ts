import type { Color } from '../core/types';
import type { PieceLetter } from '../analysis/reasons';
import { hasKey, t } from './index';

export const upperFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Grammatical forms some languages need (German: der/den/dem/einen). Others use the bare name. */
const FORMS = ['Nom', 'Acc', 'Dat', 'AccInd'] as const;

/**
 * Template parameters for one piece role, e.g. role "by": `by`, `By` (sentence start),
 * `byNom`, `ByNom`, `byAcc`, `byDat`, `byAccInd`. Names always include the colour ("white knight").
 * A form missing from the language falls back to the bare coloured name, so English and
 * Vietnamese need no extra keys.
 */
export function pieceParams(
  role: string,
  letter: PieceLetter | undefined,
  color: Color,
): Record<string, string> {
  if (!letter) return {};
  const bare = t(`colored.${color}.${letter}`);
  const params: Record<string, string> = { [role]: bare, [upperFirst(role)]: upperFirst(bare) };
  for (const form of FORMS) {
    const key = `pieceForm.${form.charAt(0).toLowerCase()}${form.slice(1)}.${color}.${letter}`;
    const word = hasKey(key) ? t(key) : bare;
    params[`${role}${form}`] = word;
    params[`${upperFirst(role)}${form}`] = upperFirst(word);
  }
  return params;
}

/** Squares are shown as on the board labels: "F3". Moves (SAN) keep their usual lower case. */
export const squareName = (square: string): string => square.toUpperCase();

import type { OpeningMatch } from '../openings';
import { currentLanguage, t } from './index';
import { openingName } from './openingNames';

export interface OpeningLine {
  text: string;
  /** Tooltip with the English name from the database. */
  title: string;
  /** Said when part of the name is still English in a language other than English. */
  notice: string | null;
}

/** The status line for the opening the game is in, or null when there is none to show. */
export function openingLine(match: OpeningMatch | null): OpeningLine | null {
  if (!match) return null;
  const lang = currentLanguage();
  const name = openingName(match.name, lang);
  const text = match.inBook
    ? t('opening.line', { name: name.text, eco: match.eco })
    : t('opening.lineOut', { name: name.text, eco: match.eco, move: Math.ceil(match.ply / 2) });
  return {
    text,
    title: t('opening.title', { english: match.name }),
    notice: name.partial && lang !== 'en' ? t('opening.partial') : null,
  };
}

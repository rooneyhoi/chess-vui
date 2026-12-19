import { effectiveNotation } from './index';

/** German piece letters: König, Dame, Turm, Läufer, Springer. Pawns have no letter in either. */
const GERMAN_LETTER: Record<string, string> = { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' };

/**
 * Turns a SAN string from chess.js (always English letters) into the notation the user chose.
 * Only piece letters change: file letters are lower case, and castling and check marks stay.
 */
export function localizeSan(san: string): string {
  if (effectiveNotation() === 'english') return san;
  return san
    .replace(/^[KQRBN]/, (letter) => GERMAN_LETTER[letter] ?? letter)
    .replace(/=([QRBN])/, (_, letter: string) => `=${GERMAN_LETTER[letter] ?? letter}`);
}

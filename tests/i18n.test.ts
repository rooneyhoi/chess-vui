import { afterEach, describe, expect, it } from 'vitest';
import type { Reason } from '../src/analysis/reasons';
import type { MoveAnalysis } from '../src/analysis/types';
import type { Square } from '../src/core/types';
import {
  LANGUAGES,
  detectLanguage,
  effectiveNotation,
  setLanguage,
  setNotationSetting,
  t,
  type Language,
} from '../src/i18n';
import de from '../src/i18n/locales/de.json';
import en from '../src/i18n/locales/en.json';
import vi from '../src/i18n/locales/vi.json';
import { noteSentences, reasonText } from '../src/i18n/note';
import { localizeSan } from '../src/i18n/notation';

const LOCALES: Record<Language, unknown> = { vi, en, de };

afterEach(() => {
  setLanguage('vi');
  setNotationSetting('auto');
});

/** Flattens nested JSON to "a.b.c" -> string. */
function flatten(value: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'string') out[path] = child;
    else Object.assign(out, flatten(child, path));
  }
  return out;
}

/** "reason.allowed_mate_one" and "_other" are the same message in different plural forms. */
const baseKey = (key: string): string => key.replace(/_(zero|one|two|few|many|other)$/, '');

/** "PieceNom" and "piece" are the same slot: the word form and capital only differ per language. */
function slots(template: string): string[] {
  const names = [...template.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1] as string);
  return [
    ...new Set(
      names.map((name) =>
        name.replace(/(AccInd|Nom|Acc|Dat)$/, '').replace(/^./, (c) => c.toLowerCase()),
      ),
    ),
  ].sort();
}

describe('locale files', () => {
  const flat = Object.fromEntries(LANGUAGES.map((l) => [l, flatten(LOCALES[l])])) as Record<
    Language,
    Record<string, string>
  >;
  // Word-form tables exist only where the grammar needs them (German).
  const messageKeys = (lang: Language): string[] =>
    [
      ...new Set(
        Object.keys(flat[lang])
          .filter((k) => !k.startsWith('pieceForm.'))
          .map(baseKey),
      ),
    ].sort();

  it('have the same messages in every language', () => {
    expect(messageKeys('en')).toEqual(messageKeys('vi'));
    expect(messageKeys('de')).toEqual(messageKeys('vi'));
  });

  it('use the same placeholders for each message', () => {
    for (const lang of ['en', 'de'] as const) {
      for (const [key, template] of Object.entries(flat[lang])) {
        if (key.startsWith('pieceForm.')) continue;
        const viKey = Object.keys(flat.vi).find((k) => baseKey(k) === baseKey(key)) as string;
        expect(slots(template), `${lang} ${key}`).toEqual(slots(flat.vi[viKey] as string));
      }
    }
  });

  it('give German a form of every piece in every case', () => {
    for (const form of ['nom', 'acc', 'dat', 'accInd']) {
      for (const color of ['white', 'black']) {
        for (const letter of ['P', 'N', 'B', 'R', 'Q', 'K']) {
          expect(
            flat.de[`pieceForm.${form}.${color}.${letter}`],
            `${form} ${color} ${letter}`,
          ).toBeTruthy();
        }
      }
    }
  });

  it('have no empty text and no stray braces', () => {
    for (const lang of LANGUAGES) {
      for (const [key, text] of Object.entries(flat[lang])) {
        expect(text.trim(), `${lang} ${key}`).not.toBe('');
        expect(text.replace(/\{\{\w+\}\}/g, ''), `${lang} ${key}`).not.toMatch(/[{}]/);
      }
    }
  });
});

describe('language and notation', () => {
  it('switches the language of t()', () => {
    expect(t('grade.blunder')).toBe('Sai lầm nghiêm trọng');
    setLanguage('en');
    expect(t('grade.blunder')).toBe('Blunder');
    setLanguage('de');
    expect(t('grade.blunder')).toBe('Grober Fehler');
  });

  it('picks the first supported browser language', () => {
    expect(detectLanguage(['fr-FR', 'de-AT', 'en'])).toBe('de');
    expect(detectLanguage(['en-GB'])).toBe('en');
    expect(detectLanguage(['ja', 'fr'])).toBe('vi');
    expect(detectLanguage([])).toBe('vi');
  });

  it('follows the language for piece letters unless the user chose', () => {
    expect(effectiveNotation()).toBe('english');
    setLanguage('de');
    expect(effectiveNotation()).toBe('german');
    setNotationSetting('english');
    expect(effectiveNotation()).toBe('english');
    setLanguage('en');
    setNotationSetting('german');
    expect(effectiveNotation()).toBe('german');
  });

  it('turns SAN into German letters and leaves everything else alone', () => {
    setNotationSetting('german');
    expect(localizeSan('Nf3')).toBe('Sf3');
    expect(localizeSan('Bxe5+')).toBe('Lxe5+');
    expect(localizeSan('Qh5#')).toBe('Dh5#');
    expect(localizeSan('Rae1')).toBe('Tae1');
    expect(localizeSan('Kg2')).toBe('Kg2');
    expect(localizeSan('e8=Q+')).toBe('e8=D+');
    expect(localizeSan('exd5')).toBe('exd5');
    expect(localizeSan('bxc3')).toBe('bxc3');
    expect(localizeSan('O-O-O')).toBe('O-O-O');
  });

  it('keeps English letters when the notation is English', () => {
    setNotationSetting('english');
    expect(localizeSan('Nf3')).toBe('Nf3');
    expect(localizeSan('e8=Q')).toBe('e8=Q');
  });
});

function analysis(reason: Reason | null): MoveAnalysis {
  return {
    ply: 9,
    color: 'white',
    played: 'e2e4',
    san: 'e4',
    bestMove: 'f1e2',
    bestSan: 'Be2',
    bestLine: ['Be2', 'Nc6', 'Nf3'],
    fenBefore: '',
    grade: 'blunder',
    evalBefore: 0,
    evalAfter: -3,
    delta: -3.1,
    allowedMate: false,
    missedMate: false,
    playedBest: false,
    reason,
  };
}

describe('the same analysis in three languages', () => {
  const hanging: Reason = { id: 'hanging_piece', piece: 'N', square: 'f3', threat: 'Qxf3' };

  it('English', () => {
    setLanguage('en');
    expect(noteSentences(analysis(hanging))).toEqual([
      'Your white knight on F3 is no longer protected.',
      'Threat: your opponent plays …Qxf3.',
      'Better was: Be2.',
    ]);
  });

  it('German, with German letters', () => {
    setLanguage('de');
    expect(noteSentences(analysis(hanging))).toEqual([
      'Der weiße Springer auf F3 ist nicht mehr gedeckt.',
      'Drohung: Dein Gegner spielt …Dxf3.',
      'Besser war: Le2.',
    ]);
  });

  it('German text with English letters when the user asks for it', () => {
    setLanguage('de');
    setNotationSetting('english');
    expect(noteSentences(analysis(hanging))[2]).toBe('Besser war: Be2.');
  });

  it('shows the best line with the chosen letters', () => {
    setLanguage('de');
    expect(noteSentences(analysis(null))).toEqual([
      'Besser war: Le2.',
      'Beste Variante: 5. Le2 Sc6 6. Sf3.',
    ]);
  });
});

describe('every reason reads well in every language', () => {
  const on = (piece: 'N' | 'R' | 'K' | 'Q' | 'B' | 'P', square: Square) => ({ piece, square });
  const reasons: Reason[] = [
    { id: 'allowed_mate', mateIn: 1 },
    { id: 'allowed_mate', mateIn: 3 },
    { id: 'back_rank', square: 'g1' },
    { id: 'missed_mate', mateIn: 1 },
    { id: 'missed_mate', mateIn: 2 },
    { id: 'hanging_piece', piece: 'Q', square: 'd8' },
    { id: 'bad_trade', square: 'd5', gave: 'N', got: 'P' },
    { id: 'bad_trade', square: 'd5', gave: 'Q', got: 'Q' },
    { id: 'missed_capture', piece: 'R', square: 'a8' },
    { id: 'fork', by: on('N', 'c7'), targets: [on('K', 'e8'), on('R', 'a8')] },
    { id: 'pin', piece: 'N', square: 'e7', by: on('R', 'e1'), targets: [on('K', 'e8')] },
    { id: 'skewer', piece: 'Q', square: 'e5', by: on('R', 'e1'), targets: [on('R', 'e8')] },
    { id: 'discovered_attack', piece: 'Q', square: 'd8', by: on('B', 'b2') },
  ];

  for (const lang of LANGUAGES) {
    it(lang, () => {
      setLanguage(lang);
      for (const reason of reasons) {
        const text = reasonText(reason, 'white');
        const label = `${lang} ${reason.id} ${reason.mateIn ?? ''}`;
        expect(text, label).not.toMatch(/\{\{|undefined|NaN/);
        expect(text.startsWith(text.charAt(0).toUpperCase()), label).toBe(true);
        expect(text.endsWith('.') || text.endsWith(')'), label).toBe(true);
      }
    });
  }

  it('uses the singular for a mate in one', () => {
    setLanguage('en');
    expect(reasonText({ id: 'missed_mate', mateIn: 1 }, 'white')).toBe(
      'You missed a checkmate in 1 move.',
    );
    expect(reasonText({ id: 'missed_mate', mateIn: 2 }, 'white')).toBe(
      'You missed a checkmate in 2 moves.',
    );
    setLanguage('de');
    expect(reasonText({ id: 'missed_mate', mateIn: 1 }, 'white')).toBe(
      'Du hast ein Matt in 1 Zug verpasst.',
    );
    expect(reasonText({ id: 'missed_mate', mateIn: 3 }, 'white')).toBe(
      'Du hast ein Matt in 3 Zügen verpasst.',
    );
  });

  it('declines German piece names and names the colour', () => {
    setLanguage('de');
    expect(reasonText({ id: 'bad_trade', square: 'd5', gave: 'Q', got: 'N' }, 'white')).toBe(
      'Schlechter Tausch: Die weiße Dame wird auf D5 geschlagen und du bekommst nur einen schwarzen Springer zurück.',
    );
    const pin: Reason = {
      id: 'pin',
      piece: 'N',
      square: 'e7',
      by: on('R', 'e1'),
      targets: [on('K', 'e8')],
    };
    expect(reasonText(pin, 'white')).toBe(
      'Der weiße Springer auf E7 ist von dem schwarzen Turm auf E1 an den weißen König auf E8 gefesselt und kann nicht wegziehen.',
    );
    expect(reasonText(pin, 'black')).toBe(
      'Der schwarze Springer auf E7 ist von dem weißen Turm auf E1 an den schwarzen König auf E8 gefesselt und kann nicht wegziehen.',
    );
  });

  it('names the colour in every language, following who owns the piece', () => {
    const hanging: Reason = { id: 'hanging_piece', piece: 'P', square: 'e3' };
    expect(reasonText(hanging, 'white')).toBe('Tốt trắng ở E3 không còn được bảo vệ.');
    expect(reasonText(hanging, 'black')).toBe('Tốt đen ở E3 không còn được bảo vệ.');
    setLanguage('en');
    expect(reasonText(hanging, 'black')).toBe('Your black pawn on E3 is no longer protected.');
    // A missed capture is about the opponent's piece.
    const missed: Reason = { id: 'missed_capture', piece: 'N', square: 'c6' };
    expect(reasonText(missed, 'white')).toBe(
      'You missed a chance to capture the black knight on C6.',
    );
    setLanguage('vi');
    expect(reasonText(missed, 'white')).toBe('Bạn đã bỏ lỡ cơ hội ăn mã đen ở C6.');
  });
});

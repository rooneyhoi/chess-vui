import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setLanguage, setNotationSetting, applySettings, currentSettings } from '../src/i18n';
import { openingLine } from '../src/i18n/opening';
import { FAMILY_NAMES, openingName } from '../src/i18n/openingNames';
import { loadOpenings, type OpeningDb } from '../src/openings';

let names: string[];
beforeAll(async () => {
  const db: OpeningDb = await loadOpenings();
  names = Object.values(db).map((row) => row[1]);
});

afterEach(() => {
  setLanguage('vi');
  setNotationSetting('auto');
});

describe('the family table', () => {
  it('only names families that exist in the data', () => {
    for (const family of FAMILY_NAMES) {
      const found = names.some(
        (n) =>
          n === family ||
          ['Accepted', 'Declined'].some((w) => n.startsWith(`${family} ${w}`)) ||
          n.startsWith(`${family}:`) ||
          n.startsWith(`${family},`),
      );
      expect(found, family).toBe(true);
    }
  });

  it('translates every family in the data that the table or the suffix rules cover, and nothing breaks for the rest', () => {
    for (const lang of ['vi', 'de'] as const) {
      for (const name of names) {
        const result = openingName(name, lang);
        expect(result.text.length, name).toBeGreaterThan(2);
        expect(result.text, name).not.toMatch(/undefined|\{\{/);
      }
    }
  });
});

describe('openingName', () => {
  it('leaves English alone', () => {
    expect(openingName("Queen's Gambit Declined: Orthodox Defense", 'en')).toEqual({
      text: "Queen's Gambit Declined: Orthodox Defense",
      partial: false,
    });
  });

  it('translates the family and keeps the variation in English, saying so', () => {
    expect(openingName('Sicilian Defense: Najdorf Variation', 'vi')).toEqual({
      text: 'Phòng thủ Sicilia: Biến thể Najdorf',
      partial: true,
    });
    expect(openingName('Sicilian Defense: Najdorf Variation', 'de').text).toBe(
      'Sizilianische Verteidigung: Najdorf-Variante',
    );
  });

  it('moves a trailing Accepted or Declined along with the gambit', () => {
    expect(openingName("Queen's Gambit Declined", 'vi')).toEqual({
      text: 'Gambit Hậu từ chối',
      partial: false,
    });
    expect(openingName("King's Gambit Accepted", 'de').text).toBe('Königsgambit angenommen');
    expect(openingName('Latvian Gambit Accepted', 'vi').text).toBe('Gambit Latvia nhận quân');
  });

  it('uses the suffix rule for a family that is not in the table', () => {
    expect(openingName('Amar Opening', 'vi').text).toBe('Khai cuộc Amar');
    expect(openingName('Amar Opening', 'de').text).toBe('Amar-Eröffnung');
    expect(openingName('Two Knights Defense', 'de').text).toBe('Two-Knights-Verteidigung');
  });

  it('falls back to the whole English name when the family cannot be translated', () => {
    expect(openingName('Barnes Hut', 'vi')).toEqual({ text: 'Barnes Hut', partial: true });
  });

  it('keeps what follows a comma in the head, in English', () => {
    expect(openingName("Queen's Indian Defense, with e3", 'vi')).toEqual({
      text: 'Phòng thủ Ấn Độ Hậu, with e3',
      partial: true,
    });
  });
});

describe('openingLine', () => {
  const inBook = { eco: 'C60', name: 'Ruy Lopez: Morphy Defense', ply: 7, inBook: true };

  it('is null without a match', () => {
    expect(openingLine(null)).toBeNull();
  });

  it('writes the line in three languages', () => {
    setLanguage('vi');
    expect(openingLine(inBook)?.text).toBe(
      'Khai cuộc: Ruy Lopez (Khai cuộc Tây Ban Nha): Phòng thủ Morphy (C60)',
    );
    expect(openingLine(inBook)?.notice).toBe('Tên biến thể giữ tiếng Anh.');
    setLanguage('en');
    expect(openingLine(inBook)).toMatchObject({
      text: 'Opening: Ruy Lopez: Morphy Defense (C60)',
      notice: null,
    });
    setLanguage('de');
    expect(openingLine(inBook)?.text).toBe(
      'Eröffnung: Spanische Partie (Ruy Lopez): Morphy-Verteidigung (C60)',
    );
  });

  it('says until which move the game was in the book', () => {
    setLanguage('en');
    expect(openingLine({ ...inBook, ply: 7, inBook: false })?.text).toBe(
      'Opening: Ruy Lopez: Morphy Defense (C60), until move 4',
    );
  });
});

describe('the setting', () => {
  it('is on by default, and travels through a backup', () => {
    expect(currentSettings().opening).toBe(true);
    applySettings({ opening: false });
    expect(currentSettings().opening).toBe(false);
    applySettings({ opening: true });
    expect(currentSettings().opening).toBe(true);
  });
});

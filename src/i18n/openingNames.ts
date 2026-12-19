import type { Language } from './index';

/**
 * Opening names come from the lichess database in English only. Translation has three layers:
 * the opening family (the part before the colon) from the table below, a suffix rule for the many
 * families "<Name> Defense / Opening / Attack / Gambit / Game / System", and a few generic words
 * for the variations. What is left (most variation names, which are mostly people's names) stays
 * English and is reported through `partial`, so the UI can say so.
 *
 * [Inference] The Vietnamese and German names are written by Claude and need review by a native
 * speaker who plays chess.
 */
type Names = { vi: string; de: string };

const FAMILIES: Record<string, Names> = {
  'Sicilian Defense': { vi: 'Phòng thủ Sicilia', de: 'Sizilianische Verteidigung' },
  'Ruy Lopez': { vi: 'Ruy Lopez (Khai cuộc Tây Ban Nha)', de: 'Spanische Partie (Ruy Lopez)' },
  'French Defense': { vi: 'Phòng thủ Pháp', de: 'Französische Verteidigung' },
  "Queen's Gambit": { vi: 'Gambit Hậu', de: 'Damengambit' },
  "King's Gambit": { vi: 'Gambit Vua', de: 'Königsgambit' },
  'Italian Game': { vi: 'Khai cuộc Ý', de: 'Italienische Partie' },
  'English Opening': { vi: 'Khai cuộc Anh', de: 'Englische Eröffnung' },
  "King's Indian Defense": { vi: 'Phòng thủ Ấn Độ Vua', de: 'Königsindische Verteidigung' },
  'Caro-Kann Defense': { vi: 'Phòng thủ Caro-Kann', de: 'Caro-Kann-Verteidigung' },
  'Nimzo-Indian Defense': { vi: 'Phòng thủ Nimzo-Ấn Độ', de: 'Nimzowitsch-Indische Verteidigung' },
  "Queen's Pawn Game": { vi: 'Khai cuộc Tốt Hậu', de: 'Damenbauernspiel' },
  'Semi-Slav Defense': { vi: 'Phòng thủ Semi-Slav', de: 'Halbslawische Verteidigung' },
  'Dutch Defense': { vi: 'Phòng thủ Hà Lan', de: 'Holländische Verteidigung' },
  'Benoni Defense': { vi: 'Phòng thủ Benoni', de: 'Benoni-Verteidigung' },
  'Grünfeld Defense': { vi: 'Phòng thủ Grünfeld', de: 'Grünfeld-Indische Verteidigung' },
  "Queen's Indian Defense": { vi: 'Phòng thủ Ấn Độ Hậu', de: 'Damenindische Verteidigung' },
  'Alekhine Defense': { vi: 'Phòng thủ Alekhine', de: 'Aljechin-Verteidigung' },
  'Scotch Game': { vi: 'Khai cuộc Scotland', de: 'Schottische Partie' },
  'Indian Defense': { vi: 'Phòng thủ Ấn Độ', de: 'Indische Verteidigung' },
  'Slav Defense': { vi: 'Phòng thủ Slav', de: 'Slawische Verteidigung' },
  "Petrov's Defense": { vi: 'Phòng thủ Petrov', de: 'Russische Verteidigung (Petrow)' },
  'Four Knights Game': { vi: 'Khai cuộc Bốn Mã', de: 'Vierspringerspiel' },
  'Zukertort Opening': { vi: 'Khai cuộc Zukertort', de: 'Zukertort-Eröffnung' },
  'Scandinavian Defense': { vi: 'Phòng thủ Scandinavia', de: 'Skandinavische Verteidigung' },
  'Philidor Defense': { vi: 'Phòng thủ Philidor', de: 'Philidor-Verteidigung' },
  'Réti Opening': { vi: 'Khai cuộc Réti', de: 'Réti-Eröffnung' },
  'Nimzowitsch Defense': { vi: 'Phòng thủ Nimzowitsch', de: 'Nimzowitsch-Verteidigung' },
  'Vienna Game': { vi: 'Khai cuộc Vienna', de: 'Wiener Partie' },
  "Bishop's Opening": { vi: 'Khai cuộc Tượng', de: 'Läuferspiel' },
  'Modern Defense': { vi: 'Phòng thủ Hiện đại', de: 'Moderne Verteidigung' },
  "King's Pawn Game": { vi: 'Khai cuộc Tốt Vua', de: 'Königsbauernspiel' },
  'Catalan Opening': { vi: 'Khai cuộc Catalan', de: 'Katalanische Eröffnung' },
  'Pirc Defense': { vi: 'Phòng thủ Pirc', de: 'Pirc-Verteidigung' },
  'Bird Opening': { vi: 'Khai cuộc Bird', de: 'Bird-Eröffnung' },
  'Tarrasch Defense': { vi: 'Phòng thủ Tarrasch', de: 'Tarrasch-Verteidigung' },
  'Polish Opening': { vi: 'Khai cuộc Ba Lan', de: 'Polnische Eröffnung' },
  'Neo-Grünfeld Defense': { vi: 'Phòng thủ Neo-Grünfeld', de: 'Neo-Grünfeld-Verteidigung' },
  'Blackmar-Diemer Gambit': { vi: 'Gambit Blackmar-Diemer', de: 'Blackmar-Diemer-Gambit' },
  'Bogo-Indian Defense': { vi: 'Phòng thủ Bogo-Ấn Độ', de: 'Bogo-Indische Verteidigung' },
  "King's Indian Attack": { vi: 'Tấn công Ấn Độ Vua', de: 'Königsindischer Angriff' },
  'Hungarian Opening': { vi: 'Khai cuộc Hungary', de: 'Ungarische Eröffnung' },
  'Grob Opening': { vi: 'Khai cuộc Grob', de: 'Grob-Eröffnung' },
  'Nimzo-Larsen Attack': { vi: 'Tấn công Nimzo-Larsen', de: 'Nimzo-Larsen-Angriff' },
  'Center Game': { vi: 'Khai cuộc Trung tâm', de: 'Zentrumspartie' },
  'Latvian Gambit': { vi: 'Gambit Latvia', de: 'Lettisches Gambit' },
  'Ponziani Opening': { vi: 'Khai cuộc Ponziani', de: 'Ponziani-Eröffnung' },
  'Old Indian Defense': { vi: 'Phòng thủ Ấn Độ Cổ', de: 'Altindische Verteidigung' },
  'Trompowsky Attack': { vi: 'Tấn công Trompowsky', de: 'Trompowsky-Angriff' },
  'Benko Gambit': { vi: 'Gambit Benko', de: 'Benkö-Gambit' },
  'Englund Gambit': { vi: 'Gambit Englund', de: 'Englund-Gambit' },
  'Torre Attack': { vi: 'Tấn công Torre', de: 'Torre-Angriff' },
};

/** Exported for the test that checks every entry names a family that exists in the data. */
export const FAMILY_NAMES: readonly string[] = Object.keys(FAMILIES);

/** "<Name> Defense" and friends: the generic word moves, the name stays. */
const SUFFIX: Record<string, { vi: (n: string) => string; de: (n: string) => string }> = {
  Defense: { vi: (n) => `Phòng thủ ${n}`, de: (n) => `${hyphen(n)}-Verteidigung` },
  Opening: { vi: (n) => `Khai cuộc ${n}`, de: (n) => `${hyphen(n)}-Eröffnung` },
  Attack: { vi: (n) => `Tấn công ${n}`, de: (n) => `${hyphen(n)}-Angriff` },
  Gambit: { vi: (n) => `Gambit ${n}`, de: (n) => `${hyphen(n)}-Gambit` },
  Game: { vi: (n) => `Khai cuộc ${n}`, de: (n) => `${hyphen(n)}-Partie` },
  System: { vi: (n) => `Hệ thống ${n}`, de: (n) => `${hyphen(n)}-System` },
  Variation: { vi: (n) => `Biến thể ${n}`, de: (n) => `${hyphen(n)}-Variante` },
};

/** Whole variation segments that are a plain word or two. */
const SEGMENTS: Record<string, Names> = {
  Accepted: { vi: 'nhận quân', de: 'angenommen' },
  Declined: { vi: 'từ chối', de: 'abgelehnt' },
  'Main Line': { vi: 'nhánh chính', de: 'Hauptvariante' },
  Open: { vi: 'mở', de: 'offen' },
  Closed: { vi: 'đóng', de: 'geschlossen' },
};

const hyphen = (name: string): string => name.replace(/ /g, '-');

type Foreign = 'vi' | 'de';

/** A name of the form "<Name> <Generic word>", or null when the last word is not a generic one. */
function bySuffix(part: string, lang: Foreign): string | null {
  const space = part.lastIndexOf(' ');
  if (space <= 0) return null;
  const rule = SUFFIX[part.slice(space + 1)];
  return rule ? rule[lang](part.slice(0, space)) : null;
}

/** An opening family, with the trailing "Accepted" / "Declined" of a gambit taken off and put back. */
function family(base: string, lang: Foreign): string | null {
  const direct = FAMILIES[base];
  if (direct) return direct[lang];
  const match = /^(.+) (Accepted|Declined)$/.exec(base);
  if (match) {
    const head = family(match[1] as string, lang);
    const tail = SEGMENTS[match[2] as string];
    if (head && tail) return `${head} ${tail[lang]}`;
  }
  return bySuffix(base, lang);
}

export interface OpeningName {
  text: string;
  /** Some words are still English: the UI says so. */
  partial: boolean;
}

/**
 * The name for the language. English is returned unchanged. A family that cannot be translated
 * falls back to the English name as a whole.
 */
export function openingName(english: string, lang: Language): OpeningName {
  if (lang === 'en') return { text: english, partial: false };
  const colon = english.indexOf(': ');
  const head = colon < 0 ? english : english.slice(0, colon);
  const variation = colon < 0 ? '' : english.slice(colon + 2);

  // "Queen's Indian Defense, with e3": translate what is before the first comma.
  const comma = head.indexOf(', ');
  const base = comma < 0 ? head : head.slice(0, comma);
  const extra = comma < 0 ? '' : head.slice(comma);
  const translated = family(base, lang);
  if (!translated) return { text: english, partial: true };

  let partial = extra !== '';
  const segments = variation
    ? variation.split(', ').map((segment) => {
        const word = SEGMENTS[segment]?.[lang];
        if (word) return word;
        partial = true;
        return bySuffix(segment, lang) ?? segment;
      })
    : [];
  const rest = segments.length > 0 ? `: ${segments.join(', ')}` : '';
  return { text: `${translated}${extra}${rest}`, partial };
}

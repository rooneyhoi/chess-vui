import i18next from 'i18next';
import de from './locales/de.json';
import en from './locales/en.json';
import vi from './locales/vi.json';

export const LANGUAGES = ['vi', 'en', 'de'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Names are shown in their own language so a user can always find theirs. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  vi: 'Tiếng Việt',
  en: 'English',
  de: 'Deutsch',
};

/** Which letters stand for pieces in move notation. `auto` follows the language. */
export const NOTATIONS = ['auto', 'english', 'german'] as const;
export type NotationSetting = (typeof NOTATIONS)[number];

export const DEFAULT_LANGUAGE: Language = 'vi';

/** Resources are bundled, so init finishes synchronously and `t` works from the first render. */
void i18next.init({
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  resources: {
    vi: { translation: vi },
    en: { translation: en },
    de: { translation: de },
  },
  initAsync: false,
  interpolation: { escapeValue: false },
});

let notation: NotationSetting = 'auto';
let evalBarShown = true;
let openingShown = true;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) listener();
}

export function t(key: string, options?: Record<string, unknown>): string {
  return i18next.t(key, options ?? {});
}

/** True when the key exists in the current language (no fallback), for optional word forms. */
export function hasKey(key: string): boolean {
  return i18next.exists(key, { fallbackLng: [] });
}

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}

export function currentLanguage(): Language {
  const lang = i18next.language;
  return isLanguage(lang) ? lang : DEFAULT_LANGUAGE;
}

export function setLanguage(language: Language): void {
  if (language === currentLanguage()) return;
  void i18next.changeLanguage(language);
  if (typeof document !== 'undefined') document.documentElement.lang = language;
  saveSettings();
  notify();
}

export function notationSetting(): NotationSetting {
  return notation;
}

export function setNotationSetting(value: NotationSetting): void {
  if (value === notation) return;
  notation = value;
  saveSettings();
  notify();
}

export function showEvalBar(): boolean {
  return evalBarShown;
}

export function showOpening(): boolean {
  return openingShown;
}

export function setShowOpening(value: boolean): void {
  if (value === openingShown) return;
  openingShown = value;
  saveSettings();
  notify();
}

export function setShowEvalBar(value: boolean): void {
  if (value === evalBarShown) return;
  evalBarShown = value;
  saveSettings();
  notify();
}

/** The notation actually in use: `auto` resolves to German letters for German, English otherwise. */
export function effectiveNotation(): 'english' | 'german' {
  if (notation !== 'auto') return notation;
  return currentLanguage() === 'de' ? 'german' : 'english';
}

/** Runs `listener` after the language or the notation changes. Returns an unsubscribe function. */
export function onSettingsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** First supported language in the browser's preference list, else the default. */
export function detectLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguage(base)) return base;
  }
  return DEFAULT_LANGUAGE;
}

// Settings stay in localStorage: they are needed synchronously at start-up, before IndexedDB opens.
// They are copied into JSON backups (storage/backup.ts) and restored through applySettings().
const STORAGE_KEY = 'chess-vui.settings';

function saveSettings(): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        language: currentLanguage(),
        notation,
        evalBar: evalBarShown,
        opening: openingShown,
      }),
    );
  } catch {
    // Private mode or storage disabled: the choice just does not survive a reload.
  }
}

/** Applies the saved choices, or the browser language on the first visit. Call once at start-up. */
export function initSettings(): void {
  let saved: { language?: unknown; notation?: unknown; evalBar?: unknown; opening?: unknown } = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as typeof saved;
  } catch {
    saved = {};
  }
  const language = isLanguage(saved.language)
    ? saved.language
    : detectLanguage(typeof navigator !== 'undefined' ? (navigator.languages ?? []) : []);
  if (typeof saved.evalBar === 'boolean') evalBarShown = saved.evalBar;
  if (typeof saved.opening === 'boolean') openingShown = saved.opening;
  if (NOTATIONS.includes(saved.notation as NotationSetting)) {
    notation = saved.notation as NotationSetting;
  }
  void i18next.changeLanguage(language);
  if (typeof document !== 'undefined') document.documentElement.lang = language;
}

export interface SettingsData {
  language?: string;
  notation?: string;
  evalBar?: boolean;
  opening?: boolean;
}

/** The current choices, for a backup. */
export function currentSettings(): SettingsData {
  return { language: currentLanguage(), notation, evalBar: evalBarShown, opening: openingShown };
}

/** Applies choices read from a backup; unknown or missing values are ignored. */
export function applySettings(data: SettingsData): void {
  if (typeof data.evalBar === 'boolean') evalBarShown = data.evalBar;
  if (typeof data.opening === 'boolean') openingShown = data.opening;
  if (NOTATIONS.includes(data.notation as NotationSetting)) {
    notation = data.notation as NotationSetting;
  }
  if (isLanguage(data.language) && data.language !== currentLanguage()) {
    void i18next.changeLanguage(data.language);
    if (typeof document !== 'undefined') document.documentElement.lang = data.language;
  }
  saveSettings();
  notify();
}

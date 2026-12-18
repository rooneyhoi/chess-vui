import i18next from 'i18next';
import vi from './locales/vi.json';

export type Language = 'vi';

/** Resources are bundled, so init finishes synchronously and `t` works from the first render. */
void i18next.init({
  lng: 'vi',
  fallbackLng: 'vi',
  resources: { vi: { translation: vi } },
  initAsync: false,
  interpolation: { escapeValue: false },
});

export function t(key: string, options?: Record<string, unknown>): string {
  return i18next.t(key, options ?? {});
}

import { t } from '../i18n';
import { el, openModal } from './modal';

export const REPO_URL = 'https://github.com/rooneyhoi/chess-vui';

const CREDITS: { name: string; what: string; licence: string; url: string }[] = [
  {
    name: 'Stockfish',
    what: 'engine (WebAssembly build "Stockfish.js")',
    licence: 'GPL-3.0',
    url: 'https://github.com/official-stockfish/Stockfish',
  },
  {
    name: 'Chessground',
    what: 'chess board',
    licence: 'GPL-3.0-or-later',
    url: 'https://github.com/lichess-org/chessground',
  },
  {
    name: 'chess.js',
    what: 'rules, PGN',
    licence: 'BSD-2-Clause',
    url: 'https://github.com/jhlywa/chess.js',
  },
  { name: 'i18next', what: 'translations', licence: 'MIT', url: 'https://www.i18next.com' },
  { name: 'idb', what: 'IndexedDB', licence: 'ISC', url: 'https://github.com/jakearchibald/idb' },
  {
    name: 'Chessground piece set "cburnett"',
    what: 'piece images (by Colin M.L. Burnett)',
    licence: 'GPL-2.0-or-later',
    url: 'https://en.wikipedia.org/wiki/User:Cburnett/GFDL_images/Chess',
  },
];

/** Link to the source of the exact build that is running (spec section 7, GPL "corresponding source"). */
export function sourceUrl(commit: string): string {
  return /^[0-9a-f]{7,40}$/.test(commit) ? `${REPO_URL}/tree/${commit}` : REPO_URL;
}

function link(href: string, text: string): HTMLAnchorElement {
  const a = el('a', undefined, text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

export function openAbout(): void {
  const modal = openModal(t('about.title'));
  const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
  const commit = typeof __COMMIT__ === 'string' ? __COMMIT__ : 'dev';

  const list = el('ul', 'credits');
  for (const c of CREDITS) {
    const li = el('li');
    li.append(link(c.url, c.name), ` – ${c.what}, ${c.licence}`);
    list.append(li);
  }

  const source = el('p');
  source.append(link(sourceUrl(commit), t('about.source')), ' · ');
  source.append(link(`${REPO_URL}/blob/main/LICENSE`, t('about.licenseLink')));

  modal.body.append(
    el('p', undefined, t('about.description')),
    el('p', 'about-version', t('about.version', { version, commit })),
    source,
    el('p', undefined, t('about.license')),
    el('h3', undefined, t('about.credits')),
    list,
    el('p', undefined, t('about.translations')),
    el('p', undefined, t('about.privacy')),
  );
}

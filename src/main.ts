import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './styles/app.css';
import { registerSW } from 'virtual:pwa-register';
import { mountApp } from './app';
import { initSettings } from './i18n';
import { openRepository } from './storage/idb';

initSettings();
const root = document.getElementById('app');
if (root) {
  void openRepository().then(({ repo, persistent }) => mountApp(root, { repo, persistent }));
}

// Offline support: the service worker caches the app and the engine; updates apply on next visit.
if (import.meta.env.PROD) registerSW({ immediate: true });

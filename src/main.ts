import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './styles/app.css';
import { mountApp } from './app';

const root = document.getElementById('app');
if (root) mountApp(root);

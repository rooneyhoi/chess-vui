import { buildHint } from './analysis/hints';
import type { MoveAnalysis } from './analysis/types';
import { ChessGame } from './core/game';
import type { Color, GameStatus, PlayedMove, PromotionPiece, Square } from './core/types';
import { Analyzer, CancelledError } from './engine/analyzer';
import { DEFAULT_LEVEL_ID, ENGINE_LEVELS } from './engine/levels';
import { Opponent } from './engine/opponent';
import {
  LANGUAGES,
  LANGUAGE_NAMES,
  NOTATIONS,
  currentLanguage,
  isLanguage,
  notationSetting,
  onSettingsChange,
  setLanguage,
  setNotationSetting,
  setShowEvalBar,
  showEvalBar,
  t,
  type NotationSetting,
} from './i18n';
import { createWorkerTransport } from './engine/transport';
import { BoardView } from './ui/board';
import { EvalBar } from './ui/evalbar';
import { HintPanel, type HintSource } from './ui/hints';
import { renderMoveList, renderNoteCard } from './ui/notes';

type ColorChoice = Color | 'random';

export function mountApp(root: HTMLElement): void {
  const upperFirst = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
  root.innerHTML = `
    <main class="layout">
      <div class="board-col">
        <div class="board-frame">
          <div id="eval-bar"></div>
          <div class="rank-labels" id="rank-labels" aria-hidden="true"></div>
          <div class="board-wrap" id="board"></div>
          <div class="file-labels" id="file-labels" aria-hidden="true"></div>
        </div>
        <p class="status" id="status" role="status"></p>
      </div>
      <div class="side">
        <div class="settings">
          <label class="check"><input type="checkbox" id="evalbar-toggle" /><span data-i18n="settings.evalBar"></span></label>
          <label><span data-i18n="settings.language"></span>
            <select id="lang">
              ${LANGUAGES.map((l) => `<option value="${l}">${LANGUAGE_NAMES[l]}</option>`).join('')}
            </select>
          </label>
          <label><span data-i18n="settings.notation"></span>
            <select id="notation">
              ${NOTATIONS.map((n) => `<option value="${n}" data-i18n="settings.notation${upperFirst(n)}"></option>`).join('')}
            </select>
          </label>
        </div>
        <form class="setup" id="setup">
          <label><span data-i18n="setup.level"></span>
            <select id="level">
              ${ENGINE_LEVELS.map(
                (l) =>
                  `<option value="${l.id}" data-level="${l.id}"${l.id === DEFAULT_LEVEL_ID ? ' selected' : ''}></option>`,
              ).join('')}
            </select>
          </label>
          <label><span data-i18n="setup.color"></span>
            <select id="color">
              <option value="white" data-i18n="setup.white"></option>
              <option value="black" data-i18n="setup.black"></option>
              <option value="random" data-i18n="setup.random"></option>
            </select>
          </label>
          <button type="submit" data-i18n="setup.newGame"></button>
        </form>
        <div class="controls">
          <button type="button" id="undo" data-i18n="controls.undo"></button>
          <button type="button" id="flip" data-i18n="controls.flip"></button>
        </div>
        <section class="hint-panel" id="hint-panel" data-i18n-aria="hint.title"></section>
        <aside class="side-panel" id="notes" data-i18n-aria="side.notes">
          <div class="note-card" id="note-card" role="status" aria-live="polite"></div>
          <h2 data-i18n="side.moves"></h2>
          <ol class="move-list" id="move-list"></ol>
        </aside>
      </div>
    </main>`;

  const q = <T extends HTMLElement>(selector: string): T => {
    const el = root.querySelector<T>(selector);
    if (!el) throw new Error(`Missing element ${selector}`);
    return el;
  };
  const boardEl = q('#board');
  const statusEl = q('#status');
  const moveListEl = q('#move-list');
  const noteCardEl = q('#note-card');
  const levelEl = q<HTMLSelectElement>('#level');
  const colorEl = q<HTMLSelectElement>('#color');
  const langEl = q<HTMLSelectElement>('#lang');
  const notationEl = q<HTMLSelectElement>('#notation');
  const evalToggleEl = q<HTMLInputElement>('#evalbar-toggle');
  const frameEl = q('.board-frame');

  let game = new ChessGame();
  let playerColor: Color = 'white';
  let levelId = DEFAULT_LEVEL_ID;
  let thinking = false;
  /** Bumped whenever a pending engine reply must be thrown away (new game, undo). */
  let generation = 0;

  // The engine loads in the background while the user is already looking at the board.
  let opponent: Opponent | null = null;
  let opponentLoading: Promise<Opponent> | null = null;
  let loadPercent: number | null = null;
  let engineError: string | null = null;

  function loadOpponent(): Promise<Opponent> {
    if (opponent) return Promise.resolve(opponent);
    if (!opponentLoading) {
      opponentLoading = Opponent.create(
        createWorkerTransport((p) => {
          loadPercent = p.total > 0 ? Math.round((p.loaded / p.total) * 100) : null;
          renderStatus();
        }),
      ).then(
        (created) => {
          opponent = created;
          loadPercent = null;
          engineError = null;
          return created;
        },
        (error: unknown) => {
          opponentLoading = null; // allow a retry on the next new game
          throw error;
        },
      );
    }
    return opponentLoading;
  }

  // A second engine, at full strength, grades the user's moves. Separate from the opponent.
  let analyzer: Analyzer | null = null;
  let analyzerLoading: Promise<Analyzer> | null = null;
  const analyses = new Map<number, MoveAnalysis>();
  const failedPlies = new Set<number>();

  function loadAnalyzer(): Promise<Analyzer> {
    if (analyzer) return Promise.resolve(analyzer);
    if (!analyzerLoading) {
      analyzerLoading = Analyzer.create(createWorkerTransport()).then(
        (created) => {
          analyzer = created;
          return created;
        },
        (error: unknown) => {
          analyzerLoading = null;
          throw error;
        },
      );
    }
    return analyzerLoading;
  }

  /** Grades a move of the user's in the background; the result is ignored if the game moved on. */
  function analyzeUserMove(move: PlayedMove): void {
    const token = generation;
    void loadAnalyzer()
      .then((a) => a.analyzeMove(move))
      .then((result) => {
        if (token !== generation) return;
        analyses.set(result.ply, result);
        renderMoves();
        renderNotes();
      })
      .catch((error: unknown) => {
        if (error instanceof CancelledError || token !== generation) return;
        failedPlies.add(move.ply);
        renderNotes();
      });
  }

  /** While the user thinks, analyse the position they face so their move is graded quickly. */
  function prefetchPosition(): void {
    if (game.status().over || game.turn() !== playerColor) return;
    const fen = game.fen();
    void loadAnalyzer()
      .then((a) => a.prefetch(fen))
      .catch(() => undefined);
  }

  const evalBar = new EvalBar(q('#eval-bar'));
  const hintSource: HintSource = {
    hint: async (fen) => {
      const result = await (await loadAnalyzer()).evaluate(fen);
      return buildHint(fen, { bestMove: result.bestMove, score: result.score, pv: result.pv });
    },
    top: async (fen) => (await loadAnalyzer()).topMoves(fen, 3),
  };

  const board = new BoardView(boardEl, {
    labels: { ranks: q('#rank-labels'), files: q('#file-labels') },
    onMove: (from: Square, to: Square, promotion?: PromotionPiece) => {
      const played =
        thinking || game.turn() !== playerColor ? null : game.play(from, to, promotion);
      if (!played) {
        refresh(); // not allowed right now: snap the piece back
        return;
      }
      refresh();
      analyzeUserMove(played);
      void engineTurn();
    },
  });

  const hints = new HintPanel(q('#hint-panel'), board, hintSource);

  function playerToMove(): boolean {
    return !game.status().over && !thinking && game.turn() === playerColor;
  }

  function refresh(): void {
    board.sync(game, { movableColor: playerToMove() ? playerColor : null });
    renderStatus();
    renderMoves();
    renderNotes();
    updateEvalBar();
    hints.update(game.fen(), playerToMove());
  }

  /** Asks the analyzer for the current position (usually already cached or in progress). */
  function updateEvalBar(): void {
    const fen = game.fen();
    const turn = game.turn();
    const token = generation;
    void loadAnalyzer()
      .then((a) => a.evaluate(fen))
      .then((result) => {
        if (token === generation && fen === game.fen()) evalBar.set(result.score, turn);
      })
      .catch(() => undefined);
  }

  function renderStatus(): void {
    const status = game.status();
    if (status.over) {
      statusEl.textContent = resultText(status);
    } else if (engineError && game.turn() !== playerColor) {
      statusEl.textContent = t('status.engineError', { error: engineError });
    } else if (thinking) {
      statusEl.textContent =
        !opponent && loadPercent !== null
          ? t('status.loadingEnginePercent', { percent: loadPercent })
          : !opponent
            ? t('status.loadingEngine')
            : t('status.thinking');
    } else {
      statusEl.textContent = status.check ? t('status.yourTurnCheck') : t('status.yourTurn');
    }
  }

  function resultText(status: GameStatus): string {
    const how = status.reason ? t(`end.${status.reason}`) : '';
    if (status.result === '1/2-1/2') return t('result.draw', { how });
    const playerWon = (status.result === '1-0') === (playerColor === 'white');
    return t(playerWon ? 'result.win' : 'result.loss', { how });
  }

  function renderMoves(): void {
    renderMoveList(moveListEl, game.history(), analyses, playerColor);
  }

  /** The note card always describes the user's latest move. */
  function renderNotes(): void {
    const last = game
      .history()
      .reverse()
      .find((m) => m.color === playerColor);
    const analysis = last ? (analyses.get(last.ply) ?? null) : null;
    const state = !last || analysis ? 'none' : failedPlies.has(last.ply) ? 'failed' : 'pending';
    renderNoteCard(noteCardEl, analysis, state);
  }

  /** Makes the engine reply if it is its turn. Safe to call at any time. */
  async function engineTurn(): Promise<void> {
    if (game.status().over || game.turn() === playerColor) return;
    const token = generation;
    thinking = true;
    engineError = null;
    refresh();
    try {
      const engine = await loadOpponent();
      const move = await engine.chooseMove(game, levelId);
      if (token !== generation) return; // game was reset or undone meanwhile
      if (!move || !game.play(move.from, move.to, move.promotion)) {
        throw new Error('engine returned an unplayable move');
      }
    } catch (error) {
      if (token !== generation) return;
      engineError = error instanceof Error ? error.message : String(error);
    }
    thinking = false;
    refresh();
    prefetchPosition();
  }

  function resetEngineWork(): void {
    generation++;
    thinking = false;
    opponent?.cancel();
    analyzer?.reset();
  }

  function startNewGame(): void {
    resetEngineWork();
    levelId = Number(levelEl.value) || DEFAULT_LEVEL_ID;
    const choice = colorEl.value as ColorChoice;
    playerColor = choice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : choice;
    game = new ChessGame();
    analyses.clear();
    failedPlies.clear();
    board.setOrientation(playerColor);
    evalBar.setOrientation(playerColor);
    evalBar.clear();
    refresh();
    void opponent?.newGame().catch(() => undefined);
    void engineTurn();
    prefetchPosition();
  }

  function undo(): void {
    if (game.ply() === 0) return;
    resetEngineWork();
    // Take back until it is the player's turn again (their move and the engine's reply).
    do {
      game.undo();
    } while (game.ply() > 0 && game.turn() !== playerColor);
    for (const ply of [...analyses.keys(), ...failedPlies]) {
      if (ply > game.ply()) {
        analyses.delete(ply);
        failedPlies.delete(ply);
      }
    }
    refresh();
    void engineTurn();
    prefetchPosition();
  }

  q<HTMLFormElement>('#setup').addEventListener('submit', (event) => {
    event.preventDefault();
    startNewGame();
  });
  q('#undo').addEventListener('click', undo);
  q('#flip').addEventListener('click', () => {
    board.flip();
    evalBar.setOrientation(board.orientation());
  });

  /** Static labels, level names and the two selects; dynamic text is redrawn by refresh(). */
  function applyTexts(): void {
    for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
      el.textContent = t(el.dataset.i18n ?? '');
    }
    for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) {
      el.setAttribute('aria-label', t(el.dataset.i18nAria ?? ''));
    }
    for (const el of root.querySelectorAll<HTMLOptionElement>('option[data-level]')) {
      el.textContent = `${el.dataset.level} · ${t(`level.${el.dataset.level}`)}`;
    }
    evalBar.render();
    evalToggleEl.checked = showEvalBar();
    frameEl.classList.toggle('no-bar', !showEvalBar());
    langEl.value = currentLanguage();
    notationEl.value = notationSetting();
  }

  langEl.addEventListener('change', () => {
    if (isLanguage(langEl.value)) setLanguage(langEl.value);
  });
  evalToggleEl.addEventListener('change', () => setShowEvalBar(evalToggleEl.checked));
  notationEl.addEventListener('change', () =>
    setNotationSetting(notationEl.value as NotationSetting),
  );
  // Old notes are data, so changing language or notation simply redraws them.
  onSettingsChange(() => {
    applyTexts();
    refresh();
  });

  applyTexts();
  refresh();
  // Preload both engines; errors surface when an engine is actually needed.
  void loadOpponent().catch(() => undefined);
  prefetchPosition();
}

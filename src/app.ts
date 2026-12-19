import { Chess } from 'chess.js';
import { buildHint } from './analysis/hints';
import type { MoveAnalysis } from './analysis/types';
import { ChessGame } from './core/game';
import { exportPgn, type ImportedGame } from './core/pgn';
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
  setShowOpening,
  showEvalBar,
  showOpening,
  t,
  type NotationSetting,
} from './i18n';
import { createWorkerTransport } from './engine/transport';
import { MemoryRepository } from './storage/memory';
import type { DrillRecord, GameRecord, Repository } from './storage/types';
import { openAbout } from './ui/about';
import { BoardView } from './ui/board';
import { openBackupDialog, openImportDialog, reminderDue } from './ui/datadialogs';
import { openDrillDialog, type DrillChoice } from './ui/drilldialog';
import { drillPanelContent, type DrillPanelState, type DrillFeedback } from './ui/drillpanel';
import { downloadFile } from './ui/modal';
import { SummaryDialog } from './ui/summary';
import { EvalBar } from './ui/evalbar';
import { findOpening, loadOpenings } from './openings';
import { DrillSession, drillId, identity, type DrillCard } from './openings/drill';
import { isMastered, review } from './openings/leitner';
import { openingLine } from './i18n/opening';
import { ScenarioPanel } from './ui/scenario';
import { HintPanel, type HintSource } from './ui/hints';
import { renderMoveList, renderNoteCard } from './ui/notes';

type ColorChoice = Color | 'random';

export interface AppOptions {
  /** Where games are kept. Defaults to memory, so nothing survives a reload. */
  repo?: Repository;
  /** False when the repository is only a memory fallback; the backup dialog warns about it. */
  persistent?: boolean;
}

function newId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Builds the page, then resumes the game that was being played when the page was last closed. */
export async function mountApp(root: HTMLElement, options: AppOptions = {}): Promise<void> {
  const repo = options.repo ?? new MemoryRepository();
  const persistent = options.persistent ?? false;
  const upperFirst = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
  root.innerHTML = `
    <main class="layout">
      <div class="toprow">
      <header class="settings">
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
      </header>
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
        <button type="button" id="drill-open" data-i18n="drill.open"></button>
        <details class="menu" id="menu">
          <summary data-i18n="tools.menu"></summary>
          <div class="menu-list">
            <button type="button" id="tool-summary" data-i18n="tools.summary"></button>
            <button type="button" id="tool-export" data-i18n="tools.exportPgn"></button>
            <button type="button" id="tool-import" data-i18n="tools.importPgn"></button>
            <button type="button" id="tool-backup" data-i18n="tools.backup"></button>
            <button type="button" id="tool-about" data-i18n="tools.about"></button>
          </div>
        </details>
        <button type="button" class="backup-reminder" id="backup-reminder" data-i18n="backup.reminder" hidden></button>
      </div>
      <div class="board-col">
        <div class="board-frame">
          <div id="eval-bar"></div>
          <div class="rank-labels" id="rank-labels" aria-hidden="true"></div>
          <div class="board-wrap" id="board"></div>
          <div class="file-labels" id="file-labels" aria-hidden="true"></div>
        </div>
        <p class="status" id="status" role="status"></p>
        <p class="opening" id="opening" hidden></p>
        <div class="controls">
          <button type="button" id="back" data-i18n="controls.back" data-i18n-title="controls.backTitle"></button>
          <div class="controls-mid">
            <button type="button" id="undo" data-i18n="controls.undo" data-i18n-title="controls.undoTitle"></button>
            <button type="button" id="flip" data-i18n="controls.flip"></button>
          </div>
          <button type="button" id="next" data-i18n="controls.next" data-i18n-title="controls.nextTitle"></button>
        </div>
        <div class="checks">
          <label class="check"><input type="checkbox" id="evalbar-toggle" /><span data-i18n="settings.evalBar"></span></label>
          <label class="check"><input type="checkbox" id="opening-toggle" /><span data-i18n="settings.opening"></span></label>
        </div>
      </div>
      <div class="side" id="side">
        <section class="drill-panel" id="drill-panel" hidden></section>
        <section class="hint-panel" id="hint-panel" data-i18n-aria="hint.title"></section>
        <details class="scenario" id="scenario"></details>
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
  const openingToggleEl = q<HTMLInputElement>('#opening-toggle');
  const openingEl = q('#opening');
  const colEl = q('.board-col');
  const reminderEl = q<HTMLButtonElement>('#backup-reminder');
  const exportEl = q<HTMLButtonElement>('#tool-export');
  const backEl = q<HTMLButtonElement>('#back');
  const nextEl = q<HTMLButtonElement>('#next');
  const menuEl = q<HTMLDetailsElement>('#menu');
  const drillEl = q('#drill-panel');
  const sideEl = q('#side');

  let game = new ChessGame();
  let playerColor: Color = 'white';
  let levelId = DEFAULT_LEVEL_ID;
  let thinking = false;
  /** Half-move being looked at while reviewing; null means the live position. */
  let viewPly: number | null = null;
  let gameId = newId();
  let gameStarted = new Date();
  let gameImported = false;
  /** The game whose end-of-game summary was already offered, so it opens once. */
  let summaryOfferedFor: string | null = null;
  /** Bumped whenever a pending engine reply must be thrown away (new game, undo). */
  let generation = 0;

  /** An opening drill in progress. While it runs, `game` is the drill's board, nothing is saved. */
  interface DrillRun {
    session: DrillSession;
    family: string;
    side: Color;
    cards: DrillCard[];
    records: Map<string, DrillRecord>;
    feedback: DrillFeedback | null;
    hintTier: 0 | 1 | 2;
    /** The opponent's book move is about to be played. */
    waiting: boolean;
  }
  let drill: DrillRun | null = null;
  /** The real game, put aside while a drill uses the board. */
  let suspended: {
    game: ChessGame;
    gameId: string;
    gameStarted: Date;
    gameImported: boolean;
    playerColor: Color;
    levelId: number;
    analyses: Map<number, MoveAnalysis>;
    failedPlies: Set<number>;
    summaryOfferedFor: string | null;
  } | null = null;
  const DRILL_OPPONENT_DELAY_MS = 450;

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
  function analyzeUserMove(move: PlayedMove): Promise<void> {
    const token = generation;
    const id = gameId;
    return loadAnalyzer()
      .then((a) => a.analyzeMove(move))
      .then((result) => {
        if (token !== generation) return;
        analyses.set(result.ply, result);
        queueWrite(() => repo.saveMove({ gameId: id, ply: result.ply, analysis: result }));
        renderMoves();
        renderNotes();
        summary.refresh();
      })
      .catch((error: unknown) => {
        if (error instanceof CancelledError || token !== generation) return;
        failedPlies.add(move.ply);
        renderNotes();
        summary.refresh();
      });
  }

  /** Grades, one after another, the user's moves that have no grade yet (resumed or imported game). */
  async function gradeMissingMoves(): Promise<void> {
    const token = generation;
    for (const move of game.history()) {
      if (token !== generation) return;
      if (move.color === playerColor && !analyses.has(move.ply)) await analyzeUserMove(move);
    }
  }

  // Writes go through one queue so they land in the order they were requested.
  let writes: Promise<void> = Promise.resolve();
  function queueWrite(job: () => Promise<void>): void {
    writes = writes.then(job).catch(() => undefined);
  }

  function gameRecord(): GameRecord {
    const status = game.status();
    const engineName = `Stockfish level ${levelId}`;
    const [white, black] =
      playerColor === 'white' ? ['Player', engineName] : [engineName, 'Player'];
    return {
      id: gameId,
      date: gameStarted.toISOString(),
      updatedAt: new Date().toISOString(),
      pgn: exportPgn(game, { white, black, result: status.result, date: gameStarted }),
      playerColor,
      engineLevel: levelId,
      result: status.result,
      imported: gameImported,
    };
  }

  /** Saves the game (called after every change to it) and marks it as the one to resume. */
  function persist(): void {
    if (drill) return;
    const record = gameRecord();
    queueWrite(async () => {
      await repo.saveGame(record);
      await repo.saveProfile({ ...(await repo.getProfile()), activeGameId: record.id });
    });
    void updateReminder();
  }

  /** Remembers the setup form's level and colour for the next visit. */
  function saveForm(): void {
    queueWrite(async () => {
      const profile = await repo.getProfile();
      await repo.saveProfile({
        ...profile,
        level: Number(levelEl.value) || DEFAULT_LEVEL_ID,
        colorChoice: colorEl.value as ColorChoice,
      });
    });
  }

  async function updateReminder(): Promise<void> {
    reminderEl.hidden = !(await reminderDue(repo).catch(() => false));
  }

  /** While the user thinks, analyse the position they face so their move is graded quickly. */
  function prefetchPosition(): void {
    if (drill) return;
    if (game.status().over || game.turn() !== playerColor) return;
    const fen = game.fen();
    void loadAnalyzer()
      .then((a) => a.prefetch(fen))
      .catch(() => undefined);
  }

  const evalBar = new EvalBar(q('#eval-bar'));
  const summary = new SummaryDialog({
    playerColor: () => playerColor,
    headline: () => {
      const status = game.status();
      return status.over ? resultText(status) : t('summary.inProgress');
    },
    analyses: () =>
      [...analyses.values()].filter((a) => a.color === playerColor).sort((a, b) => a.ply - b.ply),
    counts: () => {
      const mine = game.history().filter((m) => m.color === playerColor);
      return {
        pending: mine.filter((m) => !analyses.has(m.ply) && !failedPlies.has(m.ply)).length,
        failed: mine.filter((m) => failedPlies.has(m.ply)).length,
      };
    },
  });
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
      if (drill) {
        drillLearnerMove(from, to, promotion);
        return;
      }
      const played =
        viewPly !== null || thinking || game.turn() !== playerColor
          ? null
          : game.play(from, to, promotion);
      if (!played) {
        refresh(); // not allowed right now: snap the piece back
        return;
      }
      refresh();
      persist();
      void analyzeUserMove(played);
      void engineTurn();
      offerSummary();
    },
  });

  const hints = new HintPanel(q('#hint-panel'), board, hintSource);
  const scenario = new ScenarioPanel(q<HTMLDetailsElement>('#scenario'), {
    openings: loadOpenings,
    line: async (fen) => (await (await loadAnalyzer()).evaluate(fen)).pv,
  });

  function playerToMove(): boolean {
    if (drill) {
      return viewPly === null && !drill.waiting && drill.session.learnerToMove();
    }
    return viewPly === null && !game.status().over && !thinking && game.turn() === playerColor;
  }

  /** The position on the board: the live one, or an earlier one while reviewing. */
  function shownFen(): string {
    if (viewPly === null) return game.fen();
    if (viewPly === 0) return new ChessGame(game.startFen()).fen();
    return game.history()[viewPly - 1]?.fenAfter ?? game.fen();
  }

  function refresh(): void {
    // The game only grows or is undone; a review position past its end means "live again".
    if (viewPly !== null && viewPly >= game.ply()) viewPly = null;
    if (viewPly === null) {
      board.sync(game, { movableColor: playerToMove() ? playerColor : null });
    } else {
      board.view(shownFen(), viewPly > 0 ? game.history()[viewPly - 1] : undefined);
    }
    renderStatus();
    renderMoves();
    renderNotes();
    renderOpening();
    updateEvalBar();
    hints.update(shownFen(), playerToMove());
    if (!drill) scenario.update(shownFen());
    exportEl.disabled = game.ply() === 0 || drill !== null;
    backEl.disabled = (viewPly ?? game.ply()) === 0;
    nextEl.disabled = viewPly === null;
  }

  /** Looks at an earlier (or later) position without changing the game. */
  function stepView(delta: number): void {
    const next = Math.min(game.ply(), Math.max(0, (viewPly ?? game.ply()) + delta));
    viewPly = next >= game.ply() ? null : next;
    refresh();
  }

  /** Opens the summary once when a game ends, after a short pause so the final board is seen. */
  function offerSummary(): void {
    if (drill) return;
    if (!game.status().over || summaryOfferedFor === gameId) return;
    summaryOfferedFor = gameId;
    const token = generation;
    setTimeout(() => {
      if (token === generation && game.status().over) summary.open();
    }, 700);
  }

  /** Asks the analyzer for the current position (usually already cached or in progress). */
  function updateEvalBar(): void {
    if (drill) {
      evalBar.clear();
      return;
    }
    const fen = shownFen();
    const turn: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    const token = generation;
    void loadAnalyzer()
      .then((a) => a.evaluate(fen))
      .then((result) => {
        if (token === generation && fen === shownFen()) evalBar.set(result.score, turn);
      })
      .catch(() => undefined);
  }

  /** The opening line under the status. The data loads on first use, so the first paint is not delayed. */
  function renderOpening(): void {
    if (!showOpening()) {
      openingEl.hidden = true;
      return;
    }
    const token = generation;
    const moves = game.history().slice(0, viewPly ?? game.ply());
    const start = game.startFen();
    void loadOpenings()
      .then((db) => {
        if (token !== generation || !showOpening()) return;
        const line = openingLine(findOpening(moves, db, start));
        openingEl.hidden = !line;
        openingEl.replaceChildren();
        if (!line) return;
        openingEl.title = line.title;
        openingEl.append(line.text);
        if (line.notice) {
          const note = document.createElement('span');
          note.className = 'opening-notice';
          note.textContent = ` ${line.notice}`;
          openingEl.append(note);
        }
      })
      .catch(() => {
        openingEl.hidden = true;
      });
  }

  function renderStatus(): void {
    const status = game.status();
    if (viewPly !== null) {
      statusEl.textContent = t('status.reviewing', { ply: viewPly, total: game.ply() });
    } else if (drill) {
      statusEl.textContent = drill.session.finished()
        ? ''
        : t(drill.session.learnerToMove() ? 'drill.yourTurn' : 'drill.opponentTurn');
    } else if (status.over) {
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
    renderDrillPanel();
    if (drill) {
      renderNoteCard(noteCardEl, null, 'none');
      return;
    }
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
    if (drill) return;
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
      persist();
    } catch (error) {
      if (token !== generation) return;
      engineError = error instanceof Error ? error.message : String(error);
    }
    thinking = false;
    refresh();
    prefetchPosition();
    offerSummary();
  }

  function resetEngineWork(): void {
    generation++;
    thinking = false;
    opponent?.cancel();
    analyzer?.reset();
  }

  interface Adopted {
    game: ChessGame;
    id: string;
    started: Date;
    playerColor: Color;
    level: number;
    imported: boolean;
    analyses: MoveAnalysis[];
  }

  /** Makes `next` the game on the board: a new game, a resumed one, or an imported one. */
  function adoptGame(next: Adopted): void {
    // A game left before the first move is not worth keeping.
    if (game.ply() === 0 && !gameImported) queueWrite(() => repo.deleteGame(gameId));
    resetEngineWork();
    viewPly = null;
    game = next.game;
    gameId = next.id;
    gameStarted = next.started;
    gameImported = next.imported;
    playerColor = next.playerColor;
    levelId = next.level;
    analyses.clear();
    failedPlies.clear();
    for (const a of next.analyses) if (a.ply <= game.ply()) analyses.set(a.ply, a);
    summaryOfferedFor = game.status().over ? gameId : null;
    board.setOrientation(playerColor);
    evalBar.setOrientation(playerColor);
    evalBar.clear();
    refresh();
    persist();
    void opponent?.newGame().catch(() => undefined);
    void engineTurn();
    prefetchPosition();
    void gradeMissingMoves();
  }

  function startNewGame(): void {
    leaveDrill();
    const choice = colorEl.value as ColorChoice;
    saveForm();
    adoptGame({
      game: new ChessGame(),
      id: newId(),
      started: new Date(),
      playerColor: choice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : choice,
      level: Number(levelEl.value) || DEFAULT_LEVEL_ID,
      imported: false,
      analyses: [],
    });
  }

  function importGame(imported: ImportedGame, color: Color): void {
    leaveDrill();
    adoptGame({
      game: imported.game,
      id: newId(),
      started: new Date(),
      playerColor: color,
      level: Number(levelEl.value) || DEFAULT_LEVEL_ID,
      imported: true,
      analyses: [],
    });
  }

  // ---- Opening drill -------------------------------------------------------------------------

  function drillLearned(run: DrillRun): number {
    return run.cards.filter((c) => isMastered(run.records.get(drillId(run.side, c.key)))).length;
  }

  function renderDrillPanel(): void {
    sideEl.classList.toggle('drilling', drill !== null);
    drillEl.hidden = drill === null;
    if (!drill) {
      drillEl.replaceChildren();
      return;
    }
    const run = drill;
    const finished = run.session.finished();
    const state: DrillPanelState = {
      family: run.family,
      side: run.side,
      total: run.cards.length,
      learned: drillLearned(run),
      fen: game.fen(),
      turn: finished
        ? 'done'
        : run.session.learnerToMove() && !run.waiting
          ? 'learner'
          : 'opponent',
      feedback: run.feedback,
      hintTier: run.hintTier,
      hintSan: run.session.expected(),
      done: finished ? { name: finished.name, eco: finished.eco, clean: run.session.clean } : null,
    };
    drillEl.replaceChildren(...drillPanelContent(state));
  }

  /** Writes down what the session says happened (right or wrong cards) and updates progress. */
  function saveDrillOutcomes(run: DrillRun): void {
    const now = new Date();
    for (const { card, ok } of run.session.drain()) {
      const who = identity(card, run.side);
      const record = review(run.records.get(who.id), ok, who, now);
      run.records.set(who.id, record);
      queueWrite(() => repo.saveDrill(record));
    }
  }

  function startDrill(choice: DrillChoice): void {
    if (!drill) {
      suspended = {
        game,
        gameId,
        gameStarted,
        gameImported,
        playerColor,
        levelId,
        analyses: new Map(analyses),
        failedPlies: new Set(failedPlies),
        summaryOfferedFor,
      };
    }
    resetEngineWork();
    viewPly = null;
    game = new ChessGame();
    playerColor = choice.side;
    analyses.clear();
    failedPlies.clear();
    drill = {
      session: new DrillSession(choice.cards, choice.side, choice.records, new Date()),
      family: choice.family,
      side: choice.side,
      cards: choice.cards,
      records: new Map(choice.records),
      feedback: null,
      hintTier: 0,
      waiting: false,
    };
    board.setOrientation(playerColor);
    evalBar.setOrientation(playerColor);
    refresh();
    drillOpponentTurn();
  }

  /** The opponent plays its book move after a short pause, so the learner sees it happen. */
  function drillOpponentTurn(): void {
    const run = drill;
    if (!run || run.session.finished() || run.session.learnerToMove()) {
      refresh();
      return;
    }
    const token = generation;
    run.waiting = true;
    refresh();
    setTimeout(() => {
      if (token !== generation || drill !== run) return;
      const san = run.session.opponentMove();
      if (san) game.playSan(san);
      run.waiting = false;
      saveDrillOutcomes(run);
      refresh();
    }, DRILL_OPPONENT_DELAY_MS);
  }

  function drillLearnerMove(from: Square, to: Square, promotion?: PromotionPiece): void {
    const run = drill;
    if (!run || viewPly !== null || run.waiting || !run.session.learnerToMove()) {
      refresh();
      return;
    }
    let san: string;
    try {
      san = new Chess(game.fen()).move({
        from,
        to,
        promotion: game.needsPromotion(from, to) ? (promotion ?? 'q') : undefined,
      }).san;
    } catch {
      refresh();
      return;
    }
    const result = run.session.learnerMove(san);
    saveDrillOutcomes(run);
    run.hintTier = 0;
    if (result.kind === 'wrong') {
      run.feedback = {
        kind: 'wrong',
        book: result.book,
        name: result.target.name,
        eco: result.target.eco,
      };
      refresh(); // the piece snaps back: try again, or ask for the answer
      return;
    }
    game.play(from, to, promotion);
    run.feedback = { kind: 'right', others: result.others };
    drillOpponentTurn();
  }

  function drillAction(action: string): void {
    const run = drill;
    if (!run) return;
    if (action === 'exit') {
      leaveDrill();
    } else if (action === 'another') {
      generation++;
      run.session.restart();
      game = new ChessGame();
      viewPly = null;
      run.feedback = null;
      run.hintTier = 0;
      run.waiting = false;
      drillOpponentTurn();
    } else if (action === 'playOn') {
      const played = game;
      drill = null;
      suspended = null;
      generation++;
      adoptGame({
        game: played,
        id: newId(),
        started: new Date(),
        playerColor: run.side,
        level: Number(levelEl.value) || DEFAULT_LEVEL_ID,
        imported: false,
        analyses: [],
      });
    } else if (viewPly === null && run.session.learnerToMove() && !run.waiting) {
      if (action === 'hint') {
        run.hintTier = run.hintTier >= 2 ? 2 : ((run.hintTier + 1) as 1 | 2);
        refresh();
      } else if (action === 'answer') {
        const san = run.session.showAnswer();
        saveDrillOutcomes(run);
        if (san) game.playSan(san);
        run.feedback = null;
        run.hintTier = 0;
        drillOpponentTurn();
      }
    }
  }

  /** Back to the game that was on the board before the drill. */
  function leaveDrill(): void {
    if (!drill) return;
    drill = null;
    generation++;
    const back = suspended;
    suspended = null;
    if (back) {
      game = back.game;
      gameId = back.gameId;
      gameStarted = back.gameStarted;
      gameImported = back.gameImported;
      playerColor = back.playerColor;
      levelId = back.levelId;
      summaryOfferedFor = back.summaryOfferedFor;
      analyses.clear();
      for (const [ply, a] of back.analyses) analyses.set(ply, a);
      failedPlies.clear();
      for (const ply of back.failedPlies) failedPlies.add(ply);
    }
    viewPly = null;
    board.setOrientation(playerColor);
    evalBar.setOrientation(playerColor);
    refresh();
    void engineTurn();
    prefetchPosition();
  }

  /** Puts back the game that was being played when the page was closed. */
  async function resumeGame(): Promise<void> {
    const profile = await repo.getProfile();
    if (ENGINE_LEVELS.some((l) => l.id === profile.level)) levelEl.value = String(profile.level);
    colorEl.value = profile.colorChoice;
    // The user may already have moved while storage was opening; their game wins.
    if (!profile.activeGameId || game.ply() > 0) return;
    const record = await repo.getGame(profile.activeGameId);
    if (!record) return;
    let loaded: ChessGame;
    try {
      loaded = ChessGame.fromPgn(record.pgn);
    } catch {
      return;
    }
    const moves = await repo.getMoves(record.id);
    if (game.ply() > 0) return;
    adoptGame({
      game: loaded,
      id: record.id,
      started: new Date(record.date),
      playerColor: record.playerColor,
      level: record.engineLevel,
      imported: record.imported,
      analyses: moves.map((m) => m.analysis),
    });
  }

  function undo(): void {
    if (drill) return;
    if (game.ply() === 0) return;
    viewPly = null;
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
    persist();
    queueWrite(() => repo.deleteMovesAfter(gameId, game.ply()));
    void engineTurn();
    prefetchPosition();
  }

  q<HTMLFormElement>('#setup').addEventListener('submit', (event) => {
    event.preventDefault();
    startNewGame();
  });
  levelEl.addEventListener('change', saveForm);
  colorEl.addEventListener('change', saveForm);
  q('#undo').addEventListener('click', undo);
  backEl.addEventListener('click', () => stepView(-1));
  nextEl.addEventListener('click', () => stepView(1));
  document.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement | null;
    if (document.querySelector('dialog[open]') || target?.closest('input, select, textarea'))
      return;
    if (event.key === 'ArrowLeft') stepView(-1);
    else if (event.key === 'ArrowRight') stepView(1);
  });
  // The menu closes after a choice, on Escape and on a click anywhere else.
  menuEl.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('button')) menuEl.open = false;
  });
  document.addEventListener('click', (event) => {
    if (menuEl.open && !menuEl.contains(event.target as Node)) menuEl.open = false;
  });
  menuEl.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') menuEl.open = false;
  });
  q('#drill-open').addEventListener('click', () =>
    openDrillDialog({ repo, defaultSide: playerColor, onStart: startDrill }),
  );
  drillEl.addEventListener('click', (event) => {
    const action = (event.target as HTMLElement).closest('button')?.dataset.action;
    if (action) drillAction(action);
  });
  q('#tool-summary').addEventListener('click', () => summary.open());
  exportEl.addEventListener('click', () => {
    const day = gameStarted.toISOString().slice(0, 10);
    downloadFile(`chess-vui-${day}.pgn`, gameRecord().pgn, 'application/x-chess-pgn');
  });
  q('#tool-import').addEventListener('click', () =>
    openImportDialog({ defaultColor: playerColor, onImport: importGame }),
  );
  const openBackup = (): void =>
    openBackupDialog({ repo, persistent, onChange: () => void updateReminder() });
  q('#tool-backup').addEventListener('click', openBackup);
  reminderEl.addEventListener('click', openBackup);
  q('#tool-about').addEventListener('click', openAbout);
  q('#flip').addEventListener('click', () => {
    board.flip();
    evalBar.setOrientation(board.orientation());
  });

  /** Static labels, level names and the two selects; dynamic text is redrawn by refresh(). */
  function applyTexts(): void {
    for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
      el.textContent = t(el.dataset.i18n ?? '');
    }
    for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) {
      el.title = t(el.dataset.i18nTitle ?? '');
    }
    for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) {
      el.setAttribute('aria-label', t(el.dataset.i18nAria ?? ''));
    }
    for (const el of root.querySelectorAll<HTMLOptionElement>('option[data-level]')) {
      el.textContent = `${el.dataset.level} · ${t(`level.${el.dataset.level}`)}`;
    }
    evalBar.render();
    evalToggleEl.checked = showEvalBar();
    openingToggleEl.checked = showOpening();
    colEl.classList.toggle('no-bar', !showEvalBar());
    langEl.value = currentLanguage();
    notationEl.value = notationSetting();
  }

  langEl.addEventListener('change', () => {
    if (isLanguage(langEl.value)) setLanguage(langEl.value);
  });
  evalToggleEl.addEventListener('change', () => setShowEvalBar(evalToggleEl.checked));
  openingToggleEl.addEventListener('change', () => setShowOpening(openingToggleEl.checked));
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
  await resumeGame().catch(() => undefined);
  await updateReminder();
}

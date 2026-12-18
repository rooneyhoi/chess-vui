import type { MoveAnalysis } from './analysis/types';
import { ChessGame } from './core/game';
import type {
  Color,
  EndReason,
  GameStatus,
  PlayedMove,
  PromotionPiece,
  Square,
} from './core/types';
import { Analyzer, CancelledError } from './engine/analyzer';
import { DEFAULT_LEVEL_ID, ENGINE_LEVELS } from './engine/levels';
import { Opponent } from './engine/opponent';
import { createWorkerTransport } from './engine/transport';
import { BoardView } from './ui/board';
import { renderMoveList, renderNoteCard } from './ui/notes';

// Vietnamese only for now; milestone M6 moves every string into the i18n files.
const LEVEL_NAMES: Record<number, string> = {
  1: 'Mới học',
  2: 'Dễ',
  3: 'Vừa',
  4: 'Khá',
  5: 'Giỏi',
  6: 'Mạnh',
};

const END_TEXT: Record<EndReason, string> = {
  checkmate: 'chiếu hết',
  stalemate: 'hết nước đi (hòa)',
  threefold: 'lặp lại thế cờ 3 lần (hòa)',
  fifty_moves: 'luật 50 nước (hòa)',
  insufficient_material: 'không đủ quân chiếu hết (hòa)',
};

type ColorChoice = Color | 'random';

export function mountApp(root: HTMLElement): void {
  root.innerHTML = `
    <main class="layout">
      <section class="board-column">
        <form class="setup" id="setup">
          <label>Trình độ
            <select id="level">
              ${ENGINE_LEVELS.map(
                (l) =>
                  `<option value="${l.id}"${l.id === DEFAULT_LEVEL_ID ? ' selected' : ''}>${l.id} · ${LEVEL_NAMES[l.id] ?? ''}</option>`,
              ).join('')}
            </select>
          </label>
          <label>Quân của bạn
            <select id="color">
              <option value="white">Trắng</option>
              <option value="black">Đen</option>
              <option value="random">Ngẫu nhiên</option>
            </select>
          </label>
          <button type="submit">Ván mới</button>
        </form>
        <div class="board-wrap" id="board"></div>
        <p class="status" id="status" role="status"></p>
        <div class="controls">
          <button type="button" id="undo">Đi lại</button>
          <button type="button" id="flip">Lật bàn</button>
        </div>
      </section>
      <aside class="side-panel" id="notes" aria-label="Nhận xét">
        <div class="note-card" id="note-card" role="status" aria-live="polite"></div>
        <h2>Các nước đã đi</h2>
        <ol class="move-list" id="move-list"></ol>
      </aside>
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

  const board = new BoardView(boardEl, {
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

  function playerToMove(): boolean {
    return !game.status().over && !thinking && game.turn() === playerColor;
  }

  function refresh(): void {
    board.sync(game, { movableColor: playerToMove() ? playerColor : null });
    renderStatus();
    renderMoves();
    renderNotes();
  }

  function renderStatus(): void {
    const status = game.status();
    if (status.over) {
      statusEl.textContent = resultText(status);
    } else if (engineError && game.turn() !== playerColor) {
      statusEl.textContent = `Không chạy được engine: ${engineError}. Bấm "Ván mới" để thử lại.`;
    } else if (thinking) {
      statusEl.textContent =
        !opponent && loadPercent !== null
          ? `Đang tải engine… ${loadPercent}%`
          : !opponent
            ? 'Đang tải engine…'
            : 'Máy đang nghĩ…';
    } else {
      statusEl.textContent = status.check ? 'Đến lượt bạn (đang bị chiếu)' : 'Đến lượt bạn';
    }
  }

  function resultText(status: GameStatus): string {
    const how = status.reason ? END_TEXT[status.reason] : '';
    if (status.result === '1/2-1/2') return `Hòa: ${how}`;
    const playerWon = (status.result === '1-0') === (playerColor === 'white');
    return `${playerWon ? 'Bạn thắng' : 'Máy thắng'}: ${how}`;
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
  q('#flip').addEventListener('click', () => board.flip());

  refresh();
  // Preload both engines; errors surface when an engine is actually needed.
  void loadOpponent().catch(() => undefined);
  prefetchPosition();
}

import { ChessGame } from './core/game';
import type { Color, EndReason, GameStatus, PromotionPiece, Square } from './core/types';
import { DEFAULT_LEVEL_ID, ENGINE_LEVELS } from './engine/levels';
import { Opponent } from './engine/opponent';
import { createWorkerTransport } from './engine/transport';
import { BoardView } from './ui/board';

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

  const board = new BoardView(boardEl, {
    onMove: (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (thinking || game.turn() !== playerColor || !game.play(from, to, promotion)) {
        refresh(); // not allowed right now: snap the piece back
        return;
      }
      refresh();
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
    const moves = game.history();
    moveListEl.replaceChildren(
      ...Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => {
        const li = document.createElement('li');
        li.value = i + 1;
        li.textContent = [moves[i * 2]?.san, moves[i * 2 + 1]?.san].filter(Boolean).join(' ');
        return li;
      }),
    );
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
  }

  function resetEngineWork(): void {
    generation++;
    thinking = false;
    opponent?.cancel();
  }

  function startNewGame(): void {
    resetEngineWork();
    levelId = Number(levelEl.value) || DEFAULT_LEVEL_ID;
    const choice = colorEl.value as ColorChoice;
    playerColor = choice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : choice;
    game = new ChessGame();
    board.setOrientation(playerColor);
    refresh();
    void opponent?.newGame().catch(() => undefined);
    void engineTurn();
  }

  function undo(): void {
    if (game.ply() === 0) return;
    resetEngineWork();
    // Take back until it is the player's turn again (their move and the engine's reply).
    do {
      game.undo();
    } while (game.ply() > 0 && game.turn() !== playerColor);
    refresh();
    void engineTurn();
  }

  q<HTMLFormElement>('#setup').addEventListener('submit', (event) => {
    event.preventDefault();
    startNewGame();
  });
  q('#undo').addEventListener('click', undo);
  q('#flip').addEventListener('click', () => board.flip());

  refresh();
  void loadOpponent().catch(() => undefined); // preload; errors surface when the engine is needed
}

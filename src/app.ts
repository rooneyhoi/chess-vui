import { ChessGame } from './core/game';
import type { EndReason, GameStatus, PromotionPiece, Square } from './core/types';
import { BoardView } from './ui/board';

const END_TEXT: Record<EndReason, string> = {
  checkmate: 'chiếu hết',
  stalemate: 'hết nước đi (hòa)',
  threefold: 'lặp lại thế cờ 3 lần (hòa)',
  fifty_moves: 'luật 50 nước (hòa)',
  insufficient_material: 'không đủ quân chiếu hết (hòa)',
};

function statusText(status: GameStatus, turn: 'white' | 'black'): string {
  if (status.over) {
    const how = status.reason ? END_TEXT[status.reason] : '';
    if (status.result === '1/2-1/2') return `Hòa: ${how}`;
    return `${status.result === '1-0' ? 'Trắng' : 'Đen'} thắng: ${how}`;
  }
  const side = turn === 'white' ? 'Trắng' : 'Đen';
  return status.check ? `${side} đi (đang bị chiếu)` : `${side} đi`;
}

export function mountApp(root: HTMLElement): void {
  root.innerHTML = `
    <main class="layout">
      <section class="board-column">
        <div class="board-wrap" id="board"></div>
        <p class="status" id="status" role="status"></p>
        <div class="controls">
          <button type="button" id="new-game">Ván mới</button>
          <button type="button" id="undo">Đi lại</button>
          <button type="button" id="flip">Lật bàn</button>
        </div>
      </section>
      <aside class="side-panel" id="notes" aria-label="Nhận xét">
        <h2>Các nước đã đi</h2>
        <ol class="move-list" id="move-list"></ol>
      </aside>
    </main>`;

  const boardEl = root.querySelector<HTMLElement>('#board')!;
  const statusEl = root.querySelector<HTMLElement>('#status')!;
  const moveListEl = root.querySelector<HTMLElement>('#move-list')!;

  let game = new ChessGame();

  const board = new BoardView(boardEl, {
    onMove: (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!game.play(from, to, promotion)) {
        board.sync(game); // illegal: snap the piece back
        return;
      }
      refresh();
    },
  });

  function refresh(): void {
    board.sync(game, { movableColor: 'both' });
    statusEl.textContent = statusText(game.status(), game.turn());
    renderMoves();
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

  root.querySelector('#new-game')!.addEventListener('click', () => {
    game = new ChessGame();
    refresh();
  });
  root.querySelector('#undo')!.addEventListener('click', () => {
    game.undo();
    refresh();
  });
  root.querySelector('#flip')!.addEventListener('click', () => board.flip());

  refresh();
}

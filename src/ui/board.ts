import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { ChessGame } from '../core/game';
import type { Color, PlayedMove, PromotionPiece, Square } from '../core/types';
import { t } from '../i18n';

export interface BoardOptions {
  /** Called when the user finishes a legal-looking move (promotion already chosen). */
  onMove: (from: Square, to: Square, promotion?: PromotionPiece) => void;
  /** Where the rank numbers and file letters are drawn, outside the board. */
  labels?: { ranks: HTMLElement; files: HTMLElement };
}

export interface SyncOptions {
  /** Which side the user may move; null locks the board (engine thinking, game over). */
  movableColor: Color | 'both' | null;
}

const PROMOTION_CHOICES: { piece: PromotionPiece; glyph: Record<Color, string> }[] = [
  { piece: 'q', glyph: { white: '♕', black: '♛' } },
  { piece: 'r', glyph: { white: '♖', black: '♜' } },
  { piece: 'b', glyph: { white: '♗', black: '♝' } },
  { piece: 'n', glyph: { white: '♘', black: '♞' } },
];

export class BoardView {
  private readonly cg: Api;
  private readonly host: HTMLElement;
  private game: ChessGame | null = null;
  private lastSync: SyncOptions = { movableColor: null };
  private promotionLayer: HTMLElement | null = null;
  private readonly resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    private readonly options: BoardOptions,
  ) {
    this.host = container;
    this.cg = Chessground(container, {
      coordinates: false, // drawn by renderLabels(), larger and outside the board
      animation: { enabled: true, duration: 180 },
      highlight: { lastMove: true, check: true },
      movable: {
        free: false,
        showDests: true,
        rookCastle: false,
        events: { after: (orig, dest) => this.handleUserMove(orig as Square, dest as Square) },
      },
      premovable: { enabled: false },
      draggable: { showGhost: true },
    });
    this.renderLabels();
    this.resizeObserver = this.trackBoardSize();
  }

  /**
   * Chessground draws the board a few pixels smaller than its container (a multiple of 8). The
   * bar and the labels line up with the real board through the --board-px variable on the frame.
   */
  private trackBoardSize(): ResizeObserver | null {
    const frame = this.host.parentElement;
    const board = this.host.querySelector('cg-board');
    if (!frame || !board || typeof ResizeObserver === 'undefined') return null;
    const measure = (): void => {
      const width = board.getBoundingClientRect().width;
      // Without a real measurement the CSS falls back to stretching bar and labels to the cell.
      if (width > 0) frame.style.setProperty('--board-px', `${width}px`);
      else frame.style.removeProperty('--board-px');
      frame.classList.toggle('measured', width > 0);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(this.host);
    observer.observe(board);
    measure();
    return observer;
  }

  /** Pushes the game position (and who may move) into the board. */
  sync(game: ChessGame, options: SyncOptions = this.lastSync): void {
    this.game = game;
    this.lastSync = options;
    this.closePromotion();

    const status = game.status();
    const movable = options.movableColor !== null && !status.over;
    const last = game.lastMove();
    // Chessground ignores `undefined` in set(), so locking needs stop(): it clears the selection,
    // any drag, and who may move. Done before set() so the last move still animates.
    if (!movable) this.cg.stop();
    this.cg.set({
      fen: game.fen(),
      turnColor: game.turn(),
      check: status.check,
      lastMove: last ? [last.from as Key, last.to as Key] : undefined,
      ...(movable && options.movableColor
        ? {
            movable: {
              color: options.movableColor,
              dests: game.legalDests() as Map<Key, Key[]>,
            },
          }
        : {}),
    });
  }

  /** Shows an earlier position read-only (review). `sync()` brings the live game back. */
  view(fen: string, last?: PlayedMove): void {
    this.closePromotion();
    this.cg.stop();
    const probe = new ChessGame(fen);
    this.cg.set({
      fen,
      turnColor: probe.turn(),
      check: probe.status().check,
      lastMove: last ? [last.from as Key, last.to as Key] : [],
    });
  }

  orientation(): Color {
    return this.cg.state.orientation;
  }

  setOrientation(color: Color): void {
    if (this.cg.state.orientation !== color) this.cg.toggleOrientation();
    this.renderLabels();
  }

  flip(): void {
    this.cg.toggleOrientation();
    this.renderLabels();
  }

  /** Rank numbers run from the player's side up; file letters run left to right as seen. */
  private renderLabels(): void {
    const labels = this.options.labels;
    if (!labels) return;
    const white = this.cg.state.orientation === 'white';
    const ranks = white ? '87654321' : '12345678';
    const files = white ? 'ABCDEFGH' : 'HGFEDCBA';
    const spans = (chars: string): HTMLElement[] =>
      [...chars].map((char) => {
        const span = document.createElement('span');
        span.textContent = char;
        return span;
      });
    labels.ranks.replaceChildren(...spans(ranks));
    labels.files.replaceChildren(...spans(files));
  }

  /** Arrows and highlights drawn by the app (hints), not by the user. */
  setShapes(shapes: DrawShape[]): void {
    this.cg.setAutoShapes(shapes);
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.closePromotion();
    this.cg.destroy();
  }

  private handleUserMove(from: Square, to: Square): void {
    const game = this.game;
    if (!game) return;
    if (game.needsPromotion(from, to)) {
      this.openPromotion(from, to, game.turn());
      return;
    }
    this.options.onMove(from, to);
  }

  private openPromotion(from: Square, to: Square, color: Color): void {
    this.closePromotion();
    const layer = document.createElement('div');
    layer.className = 'promotion-layer';
    layer.addEventListener('click', (event) => {
      // Clicking outside the choices cancels and puts the pawn back.
      if (event.target === layer) this.cancelPromotion();
    });

    const choices = document.createElement('div');
    choices.className = 'promotion-choices';
    for (const choice of PROMOTION_CHOICES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `promotion-choice ${color}`;
      button.textContent = choice.glyph[color];
      button.dataset.piece = choice.piece;
      button.setAttribute('aria-label', t(`piece.${choice.piece.toUpperCase()}`));
      button.addEventListener('click', () => {
        this.closePromotion();
        this.options.onMove(from, to, choice.piece);
      });
      choices.append(button);
    }
    layer.append(choices);
    this.host.append(layer);
    this.promotionLayer = layer;
  }

  private cancelPromotion(): void {
    if (this.game) this.sync(this.game);
  }

  private closePromotion(): void {
    this.promotionLayer?.remove();
    this.promotionLayer = null;
  }
}

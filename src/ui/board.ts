import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { ChessGame } from '../core/game';
import type { Color, PromotionPiece, Square } from '../core/types';
import { t } from '../i18n';

export interface BoardOptions {
  /** Called when the user finishes a legal-looking move (promotion already chosen). */
  onMove: (from: Square, to: Square, promotion?: PromotionPiece) => void;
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

  constructor(
    container: HTMLElement,
    private readonly options: BoardOptions,
  ) {
    this.host = container;
    this.cg = Chessground(container, {
      coordinates: true,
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

  orientation(): Color {
    return this.cg.state.orientation;
  }

  setOrientation(color: Color): void {
    if (this.cg.state.orientation !== color) this.cg.toggleOrientation();
  }

  flip(): void {
    this.cg.toggleOrientation();
  }

  /** Arrows and highlights drawn by the app (hints), not by the user. */
  setShapes(shapes: DrawShape[]): void {
    this.cg.setAutoShapes(shapes);
  }

  destroy(): void {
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

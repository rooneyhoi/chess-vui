import { Chess, type Move } from 'chess.js';
import type { Color, EndReason, GameStatus, PlayedMove, PromotionPiece, Square } from './types';

/**
 * Converts a line of UCI moves played from `fen` into SAN, e.g. ["e2e4","e7e5"] -> ["e4","e5"].
 * Stops at the first move that is not legal, so a bad engine line never throws.
 */
export function uciLineToSan(fen: string, uciMoves: string[], max = Infinity): string[] {
  const chess = new Chess(fen);
  const san: string[] = [];
  for (const uci of uciMoves.slice(0, max)) {
    try {
      san.push(
        chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.slice(4, 5) || undefined,
        }).san,
      );
    } catch {
      break;
    }
  }
  return san;
}

function colorOf(c: 'w' | 'b'): Color {
  return c === 'w' ? 'white' : 'black';
}

function toPlayedMove(m: Move, ply: number): PlayedMove {
  return {
    ply,
    color: colorOf(m.color),
    from: m.from as Square,
    to: m.to as Square,
    san: m.san,
    piece: m.piece,
    captured: m.captured,
    promotion: m.promotion as PromotionPiece | undefined,
    fenBefore: m.before,
    fenAfter: m.after,
  };
}

/** Thin wrapper around chess.js that exposes only what the app needs. */
export class ChessGame {
  private chess: Chess;

  constructor(fen?: string) {
    this.chess = fen ? new Chess(fen) : new Chess();
  }

  /** Rebuilds a game from PGN. Throws if the PGN is not valid. */
  static fromPgn(pgn: string): ChessGame {
    const game = new ChessGame();
    game.chess.loadPgn(pgn);
    return game;
  }

  fen(): string {
    return this.chess.fen();
  }

  pgn(): string {
    return this.chess.pgn();
  }

  /** PGN tag pairs of a loaded game (Event, White, Result, ...); empty for a game played here. */
  headers(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(this.chess.header())) {
      if (typeof value === 'string') result[key] = value;
    }
    return result;
  }

  /** PGN with the given tag pairs added on top of the game's own (the game is not modified). */
  pgnWithHeaders(headers: Record<string, string>): string {
    const copy = new Chess();
    copy.loadPgn(this.chess.pgn());
    for (const [key, value] of Object.entries(headers)) copy.setHeader(key, value);
    return copy.pgn();
  }

  turn(): Color {
    return colorOf(this.chess.turn());
  }

  /** Number of half-moves played so far. */
  ply(): number {
    return this.chess.history().length;
  }

  history(): PlayedMove[] {
    return this.chess.history({ verbose: true }).map((m, i) => toPlayedMove(m, i + 1));
  }

  /** FEN the game started from, or undefined for the standard initial position. */
  startFen(): string | undefined {
    return this.chess.header().FEN ?? undefined;
  }

  /** Moves so far in UCI notation ("e2e4", "e7e8q"), as the engine expects them. */
  uciHistory(): string[] {
    return this.history().map((m) => `${m.from}${m.to}${m.promotion ?? ''}`);
  }

  lastMove(): PlayedMove | undefined {
    return this.history().at(-1);
  }

  /** Legal destinations per origin square, in the shape Chessground expects. */
  legalDests(): Map<Square, Square[]> {
    const dests = new Map<Square, Square[]>();
    for (const m of this.chess.moves({ verbose: true })) {
      const from = m.from as Square;
      const list = dests.get(from);
      if (list) list.push(m.to as Square);
      else dests.set(from, [m.to as Square]);
    }
    return dests;
  }

  /** True when moving from -> to is a pawn reaching the last rank. */
  needsPromotion(from: Square, to: Square): boolean {
    return this.chess
      .moves({ verbose: true })
      .some((m) => m.from === from && m.to === to && m.promotion !== undefined);
  }

  /** Plays a move. Returns null (and leaves the position unchanged) if it is illegal. */
  play(from: Square, to: Square, promotion?: PromotionPiece): PlayedMove | null {
    try {
      const needs = this.needsPromotion(from, to);
      const move = this.chess.move({ from, to, promotion: needs ? (promotion ?? 'q') : undefined });
      return toPlayedMove(move, this.ply());
    } catch {
      return null;
    }
  }

  /** Plays a move given in SAN (a book line). Returns null (position unchanged) if it is illegal. */
  playSan(san: string): PlayedMove | null {
    try {
      return toPlayedMove(this.chess.move(san), this.ply());
    } catch {
      return null;
    }
  }

  undo(): PlayedMove | null {
    const ply = this.ply();
    const move = this.chess.undo();
    return move ? toPlayedMove(move, ply) : null;
  }

  status(): GameStatus {
    const check = this.chess.inCheck();
    if (this.chess.isCheckmate()) {
      // The side to move has been mated, so the other side won.
      return finished(this.chess.turn() === 'w' ? '0-1' : '1-0', 'checkmate', check);
    }
    if (this.chess.isStalemate()) return finished('1/2-1/2', 'stalemate', check);
    if (this.chess.isInsufficientMaterial()) {
      return finished('1/2-1/2', 'insufficient_material', check);
    }
    if (this.chess.isThreefoldRepetition()) return finished('1/2-1/2', 'threefold', check);
    if (this.chess.isDrawByFiftyMoves()) return finished('1/2-1/2', 'fifty_moves', check);
    return { over: false, result: '*', reason: null, check };
  }
}

function finished(result: GameStatus['result'], reason: EndReason, check: boolean): GameStatus {
  return { over: true, result, reason, check };
}

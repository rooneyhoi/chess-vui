import { Chess } from 'chess.js';
import type { PlayedMove, Square } from '../core/types';

/** `[eco, English name, plies]` for a position, keyed by EPD (the first four FEN fields). */
export type OpeningRow = readonly [eco: string, name: string, plies: number];
export type OpeningDb = Readonly<Record<string, OpeningRow>>;

export interface OpeningMatch {
  eco: string;
  /** English name from the database; translate with `openingName`. */
  name: string;
  /** Half-move at which the game was last in the book. */
  ply: number;
  /** The current position is still in the book (false: the game left it `plies` earlier). */
  inBook: boolean;
}

export const epdOf = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

let loading: Promise<OpeningDb> | null = null;

/** Loads the opening data once, on first use, so that the first paint does not wait for it. */
export function loadOpenings(): Promise<OpeningDb> {
  loading ??= import('./openings.json').then((m) => m.default as unknown as OpeningDb);
  return loading;
}

/**
 * The most recent position of the game that is a named opening, looking back from the last move.
 * Going by position (not by move order) recognises transpositions. `startFen` is the FEN the game
 * began from: any start other than the standard one is not recognised, and neither is a game with
 * no moves. Null when nothing matches.
 */
export function findOpening(
  moves: readonly PlayedMove[],
  db: OpeningDb,
  startFen?: string,
): OpeningMatch | null {
  if (startFen) return null;
  for (let i = moves.length - 1; i >= 0; i--) {
    const move = moves[i] as PlayedMove;
    const row = db[epdOf(move.fenAfter)];
    if (row) return { eco: row[0], name: row[1], ply: i + 1, inBook: i === moves.length - 1 };
  }
  return null;
}

export interface BookMove {
  san: string;
  from: Square;
  to: Square;
  eco: string;
  name: string;
}

/** Legal moves from `fen` that lead to a named opening, in ECO order. Not ranked: the data has no popularity. */
export function bookMoves(fen: string, db: OpeningDb): BookMove[] {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const found: BookMove[] = [];
  for (const move of chess.moves({ verbose: true })) {
    const row = db[epdOf(move.after)];
    if (row) {
      found.push({
        san: move.san,
        from: move.from as Square,
        to: move.to as Square,
        eco: row[0],
        name: row[1],
      });
    }
  }
  return found.sort((a, b) => a.eco.localeCompare(b.eco) || a.san.localeCompare(b.san));
}

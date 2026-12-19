import type { Color } from '../core/types';
import type { Grade } from './grade';
import type { Reason } from './reasons';

/**
 * Everything the engine said about one move. Language-neutral data only: text shown to the user is
 * built from this at render time, so changing language re-renders old notes (spec section 5).
 */
export interface MoveAnalysis {
  /** 1-based half-move number in the game. */
  ply: number;
  color: Color;
  /** The move played, in UCI and SAN. */
  played: string;
  san: string;
  /** Engine's first choice from the same position; null if there was no legal move. */
  bestMove: string | null;
  bestSan: string | null;
  /** Engine line from the position before the move, as SAN (best move first). */
  bestLine: string[];
  /**
   * The opponent's best answer to the move played, as SAN, at most 3 moves (the reply first). Absent
   * in analyses stored before it was recorded, for good moves, and when the best move was played.
   */
  replyLine?: string[];
  fenBefore: string;
  grade: Grade;
  evalBefore: number;
  evalAfter: number;
  delta: number;
  allowedMate: boolean;
  missedMate: boolean;
  playedBest: boolean;
  /** Why the move was bad, when a detector is sure. null for good moves and unexplained errors. */
  reason: Reason | null;
}

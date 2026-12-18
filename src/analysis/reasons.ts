import type { Color, PlayedMove, Square } from '../core/types';

/** Capital letter as in SAN. Language-neutral: the UI turns it into a piece name. */
export type PieceLetter = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';

export type ReasonId =
  | 'allowed_mate'
  | 'missed_mate'
  | 'back_rank'
  | 'hanging_piece'
  | 'bad_trade'
  | 'missed_capture'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'discovered_attack';

export interface PieceOn {
  piece: PieceLetter;
  square: Square;
}

/**
 * Why a move was bad, as data. The UI picks a sentence per `id` and fills in the rest, so the same
 * Reason renders in any language.
 */
export interface Reason {
  id: ReasonId;
  /** The piece the sentence is mainly about (the piece in danger, or the one that was missed). */
  piece?: PieceLetter;
  square?: Square;
  /** The opponent's best reply, in SAN. */
  threat?: string;
  /** The opponent piece doing the damage (forker, pinner, skewerer, discovered attacker). */
  by?: PieceOn;
  /** Other pieces involved: fork targets, or the piece behind in a skewer. */
  targets?: PieceOn[];
  mateIn?: number;
  /** For bad trades: what was given up and what was received. */
  gave?: PieceLetter;
  got?: PieceLetter;
}

/** Everything a detector may look at. Built once per analysed move. */
export interface DetectorContext {
  mover: Color;
  move: PlayedMove;
  fenBefore: string;
  fenAfter: string;
  /** Engine's first choice before the move, UCI. */
  bestMove: string | null;
  /** In moves, when the mover had a forced mate before the move. */
  beforeMateIn: number | null;
  /** In moves, when the opponent has a forced mate after the move. */
  afterMateIn: number | null;
  /** Opponent's best line after the move, UCI, starting with the opponent's reply. */
  replyPv: string[];
  allowedMate: boolean;
  missedMate: boolean;
}

export type Detector = (ctx: DetectorContext) => Reason | null;

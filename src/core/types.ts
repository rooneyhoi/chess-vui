export type Color = 'white' | 'black';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

/** A square such as "e4". Same shape Chessground uses for its keys. */
export type Square =
  `${'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h'}${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`;

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export type EndReason =
  'checkmate' | 'stalemate' | 'threefold' | 'fifty_moves' | 'insufficient_material';

export interface GameStatus {
  over: boolean;
  result: GameResult;
  reason: EndReason | null;
  /** Side to move is in check. */
  check: boolean;
}

export interface PlayedMove {
  /** 1-based half-move number. */
  ply: number;
  color: Color;
  from: Square;
  to: Square;
  san: string;
  /** Piece letter as chess.js gives it: p n b r q k (lower case). */
  piece: string;
  captured?: string;
  promotion?: PromotionPiece;
  fenBefore: string;
  fenAfter: string;
}

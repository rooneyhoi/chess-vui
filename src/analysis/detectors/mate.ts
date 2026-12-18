import { Chess, type Color, type Move } from 'chess.js';
import type { Square } from '../../core/types';
import { coords, playUci, squareAt } from '../board';
import type { Detector, Reason } from '../reasons';

function colorCode(color: 'white' | 'black'): Color {
  return color === 'white' ? 'w' : 'b';
}

/**
 * Checkmate delivered along the king's own back rank by a rook or queen, with the king boxed in by
 * its own pieces on the next rank.
 */
function backRankKingSquare(chess: Chess, mating: Move, mover: Color): Square | null {
  const king = chess.findPiece({ type: 'k', color: mover })[0] as Square | undefined;
  if (!king) return null;
  const backRank = mover === 'w' ? '1' : '8';
  if (king[1] !== backRank) return null;
  if (mating.piece !== 'r' && mating.piece !== 'q') return null;
  if (mating.to[1] !== backRank) return null; // the check must run along the rank

  const [file, rank] = coords(king);
  const inward = mover === 'w' ? 1 : -1;
  for (const df of [-1, 0, 1]) {
    const flight = squareAt(file + df, rank + inward);
    if (!flight) continue;
    if (chess.get(flight)?.color !== mover) return null; // an escape square is free
  }
  return king;
}

/** The move allows a forced checkmate: back-rank mate if it has that shape, else a plain mate. */
export const detectAllowedMate: Detector = (ctx) => {
  if (!ctx.allowedMate || ctx.replyPv.length === 0) return null;
  const chess = new Chess(ctx.fenAfter);
  const first = playUci(chess, ctx.replyPv[0] as string);
  if (!first) return null;

  let last: Move = first;
  if (!chess.isCheckmate()) {
    for (const uci of ctx.replyPv.slice(1)) {
      const move = playUci(chess, uci);
      if (!move) break;
      last = move;
      if (chess.isCheckmate()) break;
    }
  }

  const mover = colorCode(ctx.mover);
  const base = { threat: first.san, mateIn: ctx.afterMateIn ?? undefined };
  if (chess.isCheckmate()) {
    const king = backRankKingSquare(chess, last, mover);
    if (king) return { id: 'back_rank', square: king, ...base };
  }
  return { id: 'allowed_mate', ...base };
};

export const detectMissedMate: Detector = (ctx): Reason | null => {
  if (!ctx.missedMate) return null;
  return { id: 'missed_mate', mateIn: ctx.beforeMateIn ?? undefined };
};

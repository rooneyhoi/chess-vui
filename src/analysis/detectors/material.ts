import { Chess, type Move } from 'chess.js';
import type { Square } from '../../core/types';
import { PIECE_VALUE, captureValue, exchangeNet, findMove, materialSwing, playUci } from '../board';
import type { Detector, PieceLetter } from '../reasons';

const letter = (type: string): PieceLetter => type.toUpperCase() as PieceLetter;

/** The opponent's best reply, if it is a capture of one of the mover's pieces. */
function replyCapture(
  fenAfter: string,
  replyPv: string[],
): { chess: Chess; reply: Move; square: Square } | null {
  const first = replyPv[0];
  if (!first) return null;
  const chess = new Chess(fenAfter);
  const reply = playUci(chess, first);
  if (!reply?.captured || reply.captured === 'k') return null;
  return { chess, reply, square: reply.to as Square };
}

/** The opponent's best reply wins a piece that nothing can recapture. */
export const detectHangingPiece: Detector = (ctx) => {
  const hit = replyCapture(ctx.fenAfter, ctx.replyPv);
  if (!hit) return null;
  const { chess, reply, square } = hit;
  // "Defended" means a recapture that pays: taking back and then losing the rook is no defence.
  if (exchangeNet(chess, square) > 0) return null;
  // The engine line must really come out ahead, not just start with a capture.
  if (materialSwing(ctx.fenAfter, ctx.replyPv, 2) < 1) return null;
  return {
    id: 'hanging_piece',
    piece: letter(reply.captured as string),
    square,
    threat: reply.san,
  };
};

/** The opponent captures a defended piece, but the exchange still costs the mover material. */
export const detectBadTrade: Detector = (ctx) => {
  const hit = replyCapture(ctx.fenAfter, ctx.replyPv);
  if (!hit) return null;
  const { chess, reply, square } = hit;
  if (exchangeNet(chess, square) === 0) return null; // nothing to recapture: a hanging piece

  const opponentGain = exchangeNet(new Chess(ctx.fenAfter), square);
  const userCaptured = ctx.move.to === square && ctx.move.captured;
  const userGain = userCaptured ? PIECE_VALUE[ctx.move.captured as keyof typeof PIECE_VALUE] : 0;
  if (opponentGain - userGain < 2) return null;

  return {
    id: 'bad_trade',
    square,
    gave: letter(reply.captured as string),
    got: userCaptured ? letter(ctx.move.captured as string) : letter(reply.piece),
    threat: reply.san,
  };
};

/** The engine's first choice won material by capturing and the mover did something else. */
export const detectMissedCapture: Detector = (ctx) => {
  if (!ctx.bestMove) return null;
  const chess = new Chess(ctx.fenBefore);
  const best = findMove(chess, ctx.bestMove);
  if (!best?.captured) return null;
  if (best.from === ctx.move.from && best.to === ctx.move.to) return null;

  chess.move(best);
  const gain = captureValue(best) - exchangeNet(chess, best.to as Square);
  if (gain < 1) return null;
  // Taking something comparable with another move is not a missed capture.
  if (ctx.move.captured && PIECE_VALUE[ctx.move.captured as keyof typeof PIECE_VALUE] >= gain) {
    return null;
  }
  return { id: 'missed_capture', piece: letter(best.captured), square: best.to as Square };
};

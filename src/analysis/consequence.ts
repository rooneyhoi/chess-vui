import { Chess } from 'chess.js';
import type { Square } from '../core/types';
import { PIECE_VALUE, captureValue, exchangeNet, opposite } from './board';
import type { PieceLetter } from './reasons';

/**
 * What really happens to the player who just moved, when the opponent's reply line is played out on
 * the board. Only facts the board shows: no guessing about plans or long-term damage.
 */
export interface Consequence {
  /** The player is checkmated at the end of the line. */
  mate: boolean;
  /** Material the player ends up behind, in pawns (3 for a knight), after the recaptures. 0 if none. */
  net: number;
  /**
   * The most valuable piece of the player taken in the line. Set only when the player took nothing
   * back, so that "you lose this piece" is exactly what happened.
   */
  lost?: { piece: PieceLetter; square: Square };
}

const letter = (type: string): PieceLetter => type.toUpperCase() as PieceLetter;

/**
 * Plays `replyLine` (SAN, the opponent's reply first) from `fenAfter`, the position after the
 * player's move, and reports what the player loses. Returns null when nothing concrete happens
 * (no mate and less than a pawn lost), when the line is empty, or when it is not legal.
 *
 * Engine lines are cut short, so if the opponent's last move took something and the player is to
 * move, the best recapture on that square is counted for the player before calling it a loss.
 */
export function consequence(fenAfter: string, replyLine: readonly string[]): Consequence | null {
  let chess: Chess;
  try {
    chess = new Chess(fenAfter);
  } catch {
    return null;
  }
  if (replyLine.length === 0) return null;
  const player = opposite(chess.turn());

  let net = 0;
  let playerCaptured = false;
  let lost: Consequence['lost'];
  let lostValue = 0;
  let last: ReturnType<Chess['move']> | null = null;
  for (const san of replyLine) {
    try {
      last = chess.move(san);
    } catch {
      return null;
    }
    if (last.color === player) {
      net += captureValue(last);
      if (last.captured) playerCaptured = true;
    } else {
      net -= captureValue(last);
      if (last.captured && PIECE_VALUE[last.captured] > lostValue) {
        lostValue = PIECE_VALUE[last.captured];
        lost = { piece: letter(last.captured), square: last.to as Square };
      }
    }
  }

  const mate = chess.isCheckmate() && chess.turn() === player;
  if (last && last.color !== player && last.captured && !chess.isGameOver()) {
    net += exchangeNet(chess, last.to as Square);
  }
  const loss = Math.max(0, -net);
  if (!mate && loss < 1) return null;
  return {
    mate,
    net: loss,
    lost: playerCaptured || !lost ? undefined : lost,
  };
}

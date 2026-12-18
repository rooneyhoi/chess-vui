import { Chess, type Color, type Move } from 'chess.js';
import type { Square } from '../../core/types';
import {
  PIECE_VALUE,
  allPieces,
  capturesOn,
  findLineups,
  materialSwing,
  opposite,
  pendingWin,
  playUci,
  squaresBetween,
} from '../board';
import type { Detector, DetectorContext, PieceLetter, PieceOn } from '../reasons';

/**
 * Every tactic below needs two things: a pattern on the board after the opponent's best reply, and
 * the engine's own line backing it up (see `confirmed`). The pattern alone is not enough to name a
 * reason ("when unsure, do not assign").
 */
const MIN_SWING = 2;
const SWING_PLIES = 4;
/** The win must show up by the opponent's 3rd move in the engine line. */
const CAPTURE_PLIES = 5;
/** How far to follow the line when checking whether a win is still pending at its end. */
const PENDING_PLIES = 8;

const letter = (type: string): PieceLetter => type.toUpperCase() as PieceLetter;

interface AfterReply {
  /** Position after the opponent's best reply. */
  chess: Chess;
  reply: Move;
  mover: Color;
  opponent: Color;
}

function afterReply(ctx: DetectorContext): AfterReply | null {
  const first = ctx.replyPv[0];
  if (!first) return null;
  const chess = new Chess(ctx.fenAfter);
  const reply = playUci(chess, first);
  if (!reply) return null;
  const opponent = reply.color;
  return { chess, reply, mover: opposite(opponent), opponent };
}

function winsMaterial(ctx: DetectorContext): boolean {
  return materialSwing(ctx.fenAfter, ctx.replyPv, SWING_PLIES) >= MIN_SWING;
}

/**
 * The engine line really wins one of `squares` for the opponent: either it captures there and
 * comes out at least two points ahead, or the line stops just before the win and the capture is
 * then unstoppable (engine lines are often cut short, especially for slow tactics like pins).
 */
function confirmed(ctx: DetectorContext, squares: Square[]): boolean {
  const captured =
    capturesOn(ctx.fenAfter, ctx.replyPv, squares, CAPTURE_PLIES, 2) && winsMaterial(ctx);
  return captured || pendingWin(ctx.fenAfter, ctx.replyPv, squares, PENDING_PLIES, MIN_SWING);
}

function onSquare(piece: { type: string; square: Square }): PieceOn {
  return { piece: letter(piece.type), square: piece.square };
}

/** One opponent piece attacks two of the mover's pieces at once, and one of them falls. */
export const detectFork: Detector = (ctx) => {
  const setup = afterReply(ctx);
  if (!setup) return null;
  const { chess, reply, mover, opponent } = setup;
  const forker = chess.get(reply.to);
  if (!forker || forker.type === 'k') return null;

  const targets = allPieces(chess, mover).filter(
    (target) =>
      chess.attackers(target.square, opponent).includes(reply.to) &&
      (target.type === 'k' ||
        PIECE_VALUE[target.type] > PIECE_VALUE[forker.type] ||
        chess.attackers(target.square, mover).length === 0),
  );
  if (targets.length < 2) return null;
  if (
    !confirmed(
      ctx,
      targets.map((t) => t.square),
    )
  )
    return null;

  const [a, b] = [...targets].sort((x, y) => PIECE_VALUE[y.type] - PIECE_VALUE[x.type]);
  return {
    id: 'fork',
    by: { piece: letter(forker.type), square: reply.to as Square },
    targets: [onSquare(a as (typeof targets)[number]), onSquare(b as (typeof targets)[number])],
    threat: reply.san,
  };
};

/** A piece cannot move without exposing a more valuable one behind it, and gets won. */
export const detectPin: Detector = (ctx) => {
  const setup = afterReply(ctx);
  if (!setup) return null;
  for (const lineup of findLineups(setup.chess, setup.opponent)) {
    if (lineup.kind !== 'pin') continue;
    if (!confirmed(ctx, [lineup.front.square])) continue;
    return {
      id: 'pin',
      piece: letter(lineup.front.type),
      square: lineup.front.square,
      by: onSquare(lineup.slider),
      targets: [onSquare(lineup.back)],
      threat: setup.reply.san,
    };
  }
  return null;
};

/** A valuable piece is forced to move and the cheaper one behind it is taken. */
export const detectSkewer: Detector = (ctx) => {
  const setup = afterReply(ctx);
  if (!setup) return null;
  for (const lineup of findLineups(setup.chess, setup.opponent)) {
    if (lineup.kind !== 'skewer') continue;
    if (!confirmed(ctx, [lineup.back.square])) continue;
    return {
      id: 'skewer',
      piece: letter(lineup.front.type),
      square: lineup.front.square,
      by: onSquare(lineup.slider),
      targets: [onSquare(lineup.back)],
      threat: setup.reply.san,
    };
  }
  return null;
};

/** The opponent moves a piece out of the way and a slider behind it attacks something big. */
export const detectDiscoveredAttack: Detector = (ctx) => {
  const setup = afterReply(ctx);
  if (!setup) return null;
  const { chess: after, reply, mover, opponent } = setup;
  const before = new Chess(ctx.fenAfter);

  for (const target of allPieces(after, mover)) {
    if (target.type !== 'k' && PIECE_VALUE[target.type] < 3) continue;
    const already = new Set(before.attackers(target.square, opponent));
    for (const attacker of after.attackers(target.square, opponent)) {
      if (already.has(attacker) || attacker === reply.to) continue;
      const slider = after.get(attacker);
      if (!slider || (slider.type !== 'b' && slider.type !== 'r' && slider.type !== 'q')) continue;
      // The attack is "discovered" only if the piece that just moved was standing in the way.
      if (!isBetween(attacker, target.square, reply.from)) continue;
      if (!winsMaterial(ctx)) continue;
      return {
        id: 'discovered_attack',
        piece: letter(target.type),
        square: target.square,
        by: { piece: letter(slider.type), square: attacker },
        threat: reply.san,
      };
    }
  }
  return null;
};

function isBetween(a: Square, b: Square, middle: Square): boolean {
  return squaresBetween(a, b)?.includes(middle) ?? false;
}

import { Chess, type Move } from 'chess.js';
import type { Color, Square } from '../core/types';
import type { Score } from '../engine/uci';
import { PIECE_VALUE, captureValue, exchangeNet, findMove, materialSwing, playUci } from './board';
import type { PieceLetter } from './reasons';
import { isEndgame, isOpenFile, isPassedPawn, mobility, observe, type Observation } from './themes';

/** What to tell the player first. Ordered by how much the position calls for it. */
export type DirectionId =
  | 'mate'
  | 'in_check'
  | 'win_material'
  | 'threatened'
  | 'check'
  | 'castle'
  | 'develop'
  | 'center'
  | 'king_activity'
  | 'passed_pawn'
  | 'open_file'
  | 'improve_piece'
  | 'trade'
  | 'quiet';

/** Why the best move is good, only where the board and the engine line can prove it. */
export type WhyId = 'mate' | 'win_material' | 'threatened_safe' | 'castle' | 'develop';

/** One move of the engine's line, described so that it can be put in words in any language. */
export interface LineStep {
  san: string;
  /** The player asking for the hint, or the opponent. */
  side: 'you' | 'opponent';
  color: Color;
  piece: PieceLetter;
  from: Square;
  to: Square;
  /** The piece taken (of the other colour). For en passant, the pawn that is not on `to`. */
  captured?: PieceLetter;
  enPassant?: boolean;
  castle?: 'short' | 'long';
  promotion?: PieceLetter;
  check?: boolean;
  mate?: boolean;
}

export interface HintData {
  fen: string;
  /** Half-move number of the move to be played (1 = White's first move). */
  ply: number;
  mover: Color;
  /** The engine's first choice. */
  bestMove: string;
  from: Square;
  to: Square;
  piece: PieceLetter;
  san: string;
  direction: {
    id: DirectionId;
    mateIn?: number;
    piece?: PieceLetter;
    square?: Square;
    /** Verified remarks about the position, only for a quiet one. */
    observations?: Observation[];
  };
  why: { id: WhyId; mateIn?: number; piece?: PieceLetter; square?: Square } | null;
  /** The engine's line from this position, best move first, at most 4 plies. */
  line: LineStep[];
  /** From the point of view of the side to move. */
  score: Score;
}

export interface HintInput {
  bestMove: string | null;
  score: Score;
  /** Engine line in UCI, best move first. */
  pv: string[];
}

const letter = (type: string): PieceLetter => type.toUpperCase() as PieceLetter;

const LINE_PLIES = 4;
const DEVELOPMENT_PLIES = 24;

/** The side to move gets nothing from its own move here: asks "what could the opponent take?" */
function opponentToMove(fen: string): Chess | null {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  try {
    return new Chess(parts.join(' '));
  } catch {
    return null;
  }
}

/** The most valuable piece of the mover that the opponent could win right now, if any. */
function mostThreatened(
  fen: string,
  mover: 'w' | 'b',
): { piece: PieceLetter; square: Square } | null {
  const probe = opponentToMove(fen);
  if (!probe) return null;
  let found: { piece: PieceLetter; square: Square; value: number } | null = null;
  for (const row of probe.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== mover || cell.type === 'k') continue;
      if (exchangeNet(probe, cell.square) < 1) continue;
      const value = PIECE_VALUE[cell.type];
      if (!found || value > found.value) {
        found = { piece: letter(cell.type), square: cell.square as Square, value };
      }
    }
  }
  return found ? { piece: found.piece, square: found.square } : null;
}

/**
 * Plays a line on a copy of the board and records what each move does. The moves are UCI (engine
 * lines) or SAN (stored lines). `firstSide` says who plays the first move; the sides alternate. Stops
 * at the first move that is not legal, so a bad line never throws.
 */
export function describeMoves(
  fen: string,
  moves: string[],
  notation: 'uci' | 'san',
  firstSide: LineStep['side'] = 'you',
  maxPlies = LINE_PLIES,
): LineStep[] {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const steps: LineStep[] = [];
  for (const text of moves.slice(0, maxPlies)) {
    let move: Move | null;
    try {
      move = notation === 'uci' ? playUci(chess, text) : chess.move(text);
    } catch {
      move = null;
    }
    if (!move) break;
    const mine = (steps.length % 2 === 0) === (firstSide === 'you');
    steps.push({
      san: move.san,
      side: mine ? 'you' : 'opponent',
      color: move.color === 'w' ? 'white' : 'black',
      piece: letter(move.piece),
      from: move.from as Square,
      to: move.to as Square,
      captured: move.captured ? letter(move.captured) : undefined,
      enPassant: move.flags.includes('e') || undefined,
      castle: move.flags.includes('k') ? 'short' : move.flags.includes('q') ? 'long' : undefined,
      promotion: move.promotion ? letter(move.promotion) : undefined,
      check: move.san.endsWith('+') || undefined,
      mate: move.san.endsWith('#') || undefined,
    });
  }
  return steps;
}

const describeLine = (fen: string, uciMoves: string[]): LineStep[] =>
  describeMoves(fen, uciMoves, 'uci');

/**
 * Builds the language-neutral hint for the side to move from the engine's answer. Returns null when
 * there is no legal move. Every claim is checked on the board or in the engine line first.
 */
export function buildHint(fen: string, input: HintInput): HintData | null {
  const start = new Chess(fen);
  const best = input.bestMove ? findMove(start, input.bestMove) : null;
  if (!input.bestMove || !best) return null;

  const moverSide = start.turn();
  const mover: Color = moverSide === 'w' ? 'white' : 'black';
  const after = new Chess(fen);
  after.move(best);

  const fullmove = Number(fen.split(' ')[5]) || 1;
  const ply = (fullmove - 1) * 2 + (moverSide === 'w' ? 1 : 2);
  const line = describeLine(fen, input.pv[0] === input.bestMove ? input.pv : [input.bestMove]);

  const mateIn = input.score.kind === 'mate' && input.score.value > 0 ? input.score.value : null;
  const captureGain = best.captured
    ? captureValue(best) - exchangeNet(after, best.to as Square)
    : 0;
  const winsMaterial = captureGain >= 1 || materialSwing(fen, input.pv, LINE_PLIES) >= 2;
  const threat = mostThreatened(fen, moverSide);
  const homeRank = moverSide === 'w' ? '1' : '8';
  const bestIsCheck = best.san.endsWith('+');
  const isCenterPawn =
    best.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(best.to) && ply <= 30;
  const quietPieceMove =
    !best.captured && !bestIsCheck && !best.san.startsWith('O-O') && /[nbrq]/.test(best.piece);
  const develops =
    (best.piece === 'n' || best.piece === 'b') &&
    best.from.endsWith(homeRank) &&
    ply <= DEVELOPMENT_PLIES;

  let direction: HintData['direction'];
  let why: HintData['why'] = null;
  if (mateIn !== null) {
    direction = { id: 'mate', mateIn };
    why = { id: 'mate', mateIn };
  } else if (start.inCheck()) {
    direction = { id: 'in_check' };
  } else if (winsMaterial) {
    direction = { id: 'win_material' };
    why = { id: 'win_material' };
  } else if (threat) {
    direction = { id: 'threatened', piece: threat.piece, square: threat.square };
    // The piece may be the one that moves; follow it to its new square.
    const square = (best.from === threat.square ? best.to : threat.square) as Square;
    if (after.get(square) && exchangeNet(after, square) < 1) {
      why = { id: 'threatened_safe', piece: threat.piece, square };
    }
  } else if (bestIsCheck) {
    direction = { id: 'check' };
  } else if (best.san.startsWith('O-O')) {
    direction = { id: 'castle' };
    why = { id: 'castle' };
  } else if (develops) {
    direction = { id: 'develop' };
    why = { id: 'develop', piece: letter(best.piece) };
  } else if (isCenterPawn) {
    direction = { id: 'center' };
  } else if (best.piece === 'k' && !best.captured && isEndgame(start)) {
    direction = { id: 'king_activity' };
  } else if (best.piece === 'p' && isPassedPawn(after, best.to as Square, mover)) {
    direction = { id: 'passed_pawn' };
  } else if (best.piece === 'r' && !best.captured && isOpenFile(after, best.to[0] as string)) {
    direction = { id: 'open_file' };
  } else if (best.captured) {
    direction = { id: 'trade' };
  } else if (
    quietPieceMove &&
    mobility(start, best.from as Square, moverSide) <= 4 &&
    mobility(after, best.to as Square, moverSide) -
      mobility(start, best.from as Square, moverSide) >=
      3
  ) {
    direction = { id: 'improve_piece' };
  } else {
    direction = { id: 'quiet', observations: observe(fen, ply) };
  }

  return {
    fen,
    ply,
    mover,
    bestMove: input.bestMove,
    from: best.from as Square,
    to: best.to as Square,
    piece: letter(best.piece),
    san: best.san,
    direction,
    why,
    line,
    score: input.score,
  };
}

/** Scores closer than this (hundredths of a pawn) are a tie: the engine may order them either way. */
export const TIE_CP = 15;

/**
 * The ranked moves for display, with the move the hint named as best placed first when it is within
 * a tie of the top one. Two searches of a near-equal position can disagree on the order, and a list
 * that contradicts "best move: e4" teaches nothing. Mate scores are never reordered.
 */
export function preferBest<T extends { move: string; score: Score }>(
  ranked: readonly T[],
  bestMove: string,
): T[] {
  const first = ranked[0];
  const index = ranked.findIndex((m) => m.move === bestMove);
  if (!first || index <= 0) return [...ranked];
  const chosen = ranked[index] as T;
  if (first.score.kind !== 'cp' || chosen.score.kind !== 'cp') return [...ranked];
  if (first.score.value - chosen.score.value > TIE_CP) return [...ranked];
  return [chosen, ...ranked.filter((_, i) => i !== index)];
}

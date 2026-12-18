/** Board-level helpers shared by the mistake detectors. Pure functions on chess.js positions. */
import { Chess, type Color, type Move, type PieceSymbol } from 'chess.js';
import type { Square } from '../core/types';

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export interface Located {
  square: Square;
  type: PieceSymbol;
  color: Color;
}

export function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

/** Material a capture brings in, counting a promotion as the extra piece gained. */
export function captureValue(move: Move): number {
  const taken = move.captured ? PIECE_VALUE[move.captured] : 0;
  const promoted = move.promotion ? PIECE_VALUE[move.promotion] - PIECE_VALUE.p : 0;
  return taken + promoted;
}

/** Finds the legal move matching a UCI string ("e2e4", "e7e8q"), or null. */
export function findMove(chess: Chess, uci: string): Move | null {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.slice(4, 5) || undefined;
  return (
    chess
      .moves({ verbose: true })
      .find((m) => m.from === from && m.to === to && m.promotion === promotion) ?? null
  );
}

/** Plays a UCI move, returning the verbose move, or null if it is not legal. */
export function playUci(chess: Chess, uci: string): Move | null {
  const move = findMove(chess, uci);
  return move ? chess.move(move) : null;
}

/**
 * Static exchange on one square: the most material the side to move can win by capturing there
 * and recapturing, always with the cheapest attacker, stopping whenever continuing would lose.
 * Uses real legal moves, so pins and x-ray attackers are handled. Never negative.
 */
export function exchangeNet(chess: Chess, square: Square): number {
  const captures = chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured);
  if (captures.length === 0) return 0;
  captures.sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece]);
  const capture = captures[0] as Move;
  const gain = captureValue(capture);
  chess.move(capture);
  const reply = exchangeNet(chess, square);
  chess.undo();
  return Math.max(0, gain - reply);
}

export interface PlayedPly {
  /** 0 is the side to move at the start position. */
  index: number;
  move: Move;
}

/** Plays up to `maxPlies` of an engine line from `fen`, stopping at the first illegal move. */
export function simulate(fen: string, line: string[], maxPlies: number): PlayedPly[] {
  const chess = new Chess(fen);
  const played: PlayedPly[] = [];
  for (let i = 0; i < Math.min(line.length, maxPlies); i++) {
    const move = playUci(chess, line[i] as string);
    if (!move) break;
    played.push({ index: i, move });
  }
  return played;
}

/**
 * Net material the side to move at `fen` gains over the first `maxPlies` of `line`
 * (its captures minus the other side's captures).
 */
export function materialSwing(fen: string, line: string[], maxPlies: number): number {
  let net = 0;
  for (const { index, move } of simulate(fen, line, maxPlies)) {
    net += (index % 2 === 0 ? 1 : -1) * captureValue(move);
  }
  return net;
}

/**
 * Engine lines are often cut off just before the win actually lands. This plays the line to its
 * end and asks: if the side that was to move at `fen` gets to move again, does it win at least
 * `minGain` by capturing on one of `squares` (counting recaptures)?
 */
export function pendingWin(
  fen: string,
  line: string[],
  squares: Square[],
  maxPlies: number,
  minGain: number,
): boolean {
  const attacker = new Chess(fen).turn();
  const chess = new Chess(fen);
  for (const uci of line.slice(0, maxPlies)) {
    if (!playUci(chess, uci)) break;
  }
  let probe = chess;
  if (chess.turn() !== attacker) {
    // Hand the move back to the attacker: "what would it take if it were its turn?"
    const parts = chess.fen().split(' ');
    parts[1] = attacker;
    parts[3] = '-';
    try {
      probe = new Chess(parts.join(' '));
    } catch {
      return false;
    }
  }
  return squares.some((square) => {
    const piece = probe.get(square);
    return piece !== undefined && piece.color !== attacker && exchangeNet(probe, square) >= minGain;
  });
}

/** True when the side to move at `fen` captures on one of `squares` at an even ply >= `from`. */
export function capturesOn(
  fen: string,
  line: string[],
  squares: Square[],
  maxPlies: number,
  from = 0,
): boolean {
  return simulate(fen, line, maxPlies).some(
    ({ index, move }) =>
      index >= from && index % 2 === 0 && move.captured && squares.includes(move.to as Square),
  );
}

const ORTHOGONAL: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const DIAGONAL: [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const FILES = 'abcdefgh';

export function squareAt(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}` as Square;
}

export function coords(square: Square): [number, number] {
  return [FILES.indexOf(square[0] as string), Number(square[1]) - 1];
}

/** Occupied squares met when walking from `from` in direction (df, dr), nearest first. */
export function rayPieces(chess: Chess, from: Square, df: number, dr: number): Located[] {
  const found: Located[] = [];
  let [file, rank] = coords(from);
  for (;;) {
    file += df;
    rank += dr;
    const square = squareAt(file, rank);
    if (!square) return found;
    const piece = chess.get(square);
    if (piece) found.push({ square, type: piece.type, color: piece.color });
  }
}

/** Squares strictly between two squares on a shared rank, file or diagonal; null if not aligned. */
export function squaresBetween(a: Square, b: Square): Square[] | null {
  const [af, ar] = coords(a);
  const [bf, br] = coords(b);
  const df = Math.sign(bf - af);
  const dr = Math.sign(br - ar);
  const aligned = af === bf || ar === br || Math.abs(bf - af) === Math.abs(br - ar);
  if (!aligned || (af === bf && ar === br)) return null;
  const between: Square[] = [];
  let [file, rank] = [af + df, ar + dr];
  while (file !== bf || rank !== br) {
    between.push(squareAt(file, rank) as Square);
    file += df;
    rank += dr;
  }
  return between;
}

export interface Lineup {
  /** pin: the front piece is worth less than the one behind. skewer: the other way round. */
  kind: 'pin' | 'skewer';
  slider: Located;
  front: Located;
  back: Located;
}

/**
 * Every place where a slider of `sliderColor` looks along a line at two enemy pieces in a row.
 * Whether that matters is for the caller to decide (typically: does the engine line win material).
 */
export function findLineups(chess: Chess, sliderColor: Color): Lineup[] {
  const lineups: Lineup[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== sliderColor) continue;
      if (cell.type !== 'b' && cell.type !== 'r' && cell.type !== 'q') continue;
      const dirs =
        cell.type === 'b'
          ? DIAGONAL
          : cell.type === 'r'
            ? ORTHOGONAL
            : [...ORTHOGONAL, ...DIAGONAL];
      for (const [df, dr] of dirs) {
        const [front, back] = rayPieces(chess, cell.square, df, dr);
        if (!front || !back) continue;
        if (front.color === sliderColor || back.color === sliderColor) continue;
        const fv = PIECE_VALUE[front.type];
        const bv = PIECE_VALUE[back.type];
        if (fv === bv) continue;
        lineups.push({
          kind: bv > fv ? 'pin' : 'skewer',
          slider: { square: cell.square as Square, type: cell.type, color: cell.color },
          front,
          back,
        });
      }
    }
  }
  return lineups;
}

export function allPieces(chess: Chess, color: Color): Located[] {
  const pieces: Located[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === color) {
        pieces.push({ square: cell.square as Square, type: cell.type, color: cell.color });
      }
    }
  }
  return pieces;
}

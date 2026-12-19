import { Chess } from 'chess.js';
import type { Color, Square } from '../core/types';
import { PIECE_VALUE } from './board';
import type { PieceLetter } from './reasons';

/** Things worth checking in a quiet position. Each one is verified on the board before it is named. */
export type ObservationId =
  'loose_piece' | 'passive_piece' | 'king_not_castled' | 'undeveloped' | 'no_center_pawn';

export interface Observation {
  id: ObservationId;
  piece?: PieceLetter;
  square?: Square;
  count?: number;
}

const letter = (type: string): PieceLetter => type.toUpperCase() as PieceLetter;

const CENTER: readonly string[] = ['d4', 'e4', 'd5', 'e5'];
const HOME_MINOR: Record<'w' | 'b', readonly string[]> = {
  w: ['b1', 'c1', 'f1', 'g1'],
  b: ['b8', 'c8', 'f8', 'g8'],
};

const OPENING_PLIES = 24;
const MIDDLEGAME_PLIES = 40;
/** Pieces with this few moves (or fewer) count as passive, once the opening is over. */
const PASSIVE_MOVES = 2;
/** Material of both sides together (without pawns and kings) at or below which it is an endgame. */
const ENDGAME_MATERIAL = 24;

/** Up to three verified remarks about the side to move, most useful first. */
export function observe(fen: string, ply: number): Observation[] {
  const chess = new Chess(fen);
  const side = chess.turn();
  const found: Observation[] = [];

  let loose: { value: number; piece: PieceLetter; square: Square } | null = null;
  let passive: { moves: number; piece: PieceLetter; square: Square } | null = null;
  let undeveloped = 0;
  let centerPawn = false;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== side) continue;
      const square = cell.square as Square;
      if (cell.type === 'p') {
        if (CENTER.includes(square)) centerPawn = true;
        continue;
      }
      if (cell.type === 'k') continue;
      if ((cell.type === 'n' || cell.type === 'b') && HOME_MINOR[side].includes(square)) {
        undeveloped++;
      }
      const value = PIECE_VALUE[cell.type];
      if (
        value >= 3 &&
        chess.attackers(square, side).length === 0 &&
        (!loose || value > loose.value)
      ) {
        loose = { value, piece: letter(cell.type), square };
      }
      if (ply > OPENING_PLIES && cell.type !== 'q') {
        const moves = chess.moves({ square }).length;
        if (moves <= PASSIVE_MOVES && (!passive || moves < passive.moves)) {
          passive = { moves, piece: letter(cell.type), square };
        }
      }
    }
  }

  if (loose) found.push({ id: 'loose_piece', piece: loose.piece, square: loose.square });
  if (passive) found.push({ id: 'passive_piece', piece: passive.piece, square: passive.square });
  const rights = fen.split(' ')[2] ?? '-';
  const kingHome = chess.get(side === 'w' ? 'e1' : 'e8');
  const canCastle = side === 'w' ? /[KQ]/.test(rights) : /[kq]/.test(rights);
  if (canCastle && kingHome?.type === 'k' && ply <= MIDDLEGAME_PLIES) {
    found.push({ id: 'king_not_castled' });
  }
  if (undeveloped > 0 && ply <= OPENING_PLIES)
    found.push({ id: 'undeveloped', count: undeveloped });
  if (!centerPawn && ply <= OPENING_PLIES) found.push({ id: 'no_center_pawn' });
  return found.slice(0, 3);
}

/** Few pieces left: the king should join in. */
export function isEndgame(chess: Chess): boolean {
  let material = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type !== 'p' && cell.type !== 'k') material += PIECE_VALUE[cell.type];
    }
  }
  return material <= ENDGAME_MATERIAL;
}

/** No enemy pawn can stop the pawn on `square`: none ahead of it on its file or the two next to it. */
export function isPassedPawn(chess: Chess, square: Square, color: Color): boolean {
  const file = square.charCodeAt(0);
  const rank = Number(square[1]);
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type !== 'p' || cell.color === (color === 'white' ? 'w' : 'b')) continue;
      const otherRank = Number(cell.square[1]);
      const ahead = color === 'white' ? otherRank > rank : otherRank < rank;
      if (ahead && Math.abs(cell.square.charCodeAt(0) - file) <= 1) return false;
    }
  }
  return true;
}

/** No pawn of either side on the file. */
export function isOpenFile(chess: Chess, file: string): boolean {
  return !chess
    .board()
    .some((row) => row.some((cell) => cell?.type === 'p' && cell.square[0] === file));
}

/** How many moves the piece on `square` has, as if it were `side`'s turn. */
export function mobility(chess: Chess, square: Square, side: 'w' | 'b'): number {
  const parts = chess.fen().split(' ');
  parts[1] = side;
  parts[3] = '-';
  try {
    return new Chess(parts.join(' ')).moves({ square }).length;
  } catch {
    return 0;
  }
}

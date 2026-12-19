import { ChessGame } from './game';
import type { Color, GameResult } from './types';

export interface PgnMeta {
  /** Names of the two players as written in the PGN tags. */
  white: string;
  black: string;
  /** Result tag; "*" while the game is not finished. */
  result: GameResult;
  date: Date;
}

/** PGN uses "YYYY.MM.DD" in the local calendar. */
export function pgnDate(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

/** Standard seven-tag-roster PGN for the game (plus SetUp/FEN when it did not start from the initial position). */
export function exportPgn(game: ChessGame, meta: PgnMeta): string {
  return game.pgnWithHeaders({
    Event: 'Chess Vui',
    Site: 'Chess Vui',
    Date: pgnDate(meta.date),
    Round: '-',
    White: meta.white,
    Black: meta.black,
    Result: meta.result,
  });
}

export class PgnError extends Error {
  constructor(
    readonly code: 'empty' | 'invalid' | 'no_moves',
    message: string,
  ) {
    super(message);
    this.name = 'PgnError';
  }
}

export interface ImportedGame {
  game: ChessGame;
  headers: Record<string, string>;
  /** The Result tag, if the file had a usable one. */
  tagResult: GameResult | null;
}

/** Only the first game of a multi-game file is read. */
export function firstGame(text: string): string {
  return text.replace(/^\uFEFF/, '').split(/\r?\n\s*\r?\n(?=\[Event\s)/)[0] ?? '';
}

/** Reads a PGN file's first game. Comments and variations are dropped; illegal moves throw `PgnError`. */
export function importPgn(text: string): ImportedGame {
  const source = firstGame(text).trim();
  if (!source) throw new PgnError('empty', 'The PGN is empty');
  let game: ChessGame;
  try {
    game = ChessGame.fromPgn(source);
  } catch (error) {
    throw new PgnError('invalid', error instanceof Error ? error.message : String(error));
  }
  if (game.ply() === 0) throw new PgnError('no_moves', 'The PGN contains no moves');
  const headers = game.headers();
  const tag = headers.Result;
  const tagResult = tag === '1-0' || tag === '0-1' || tag === '1/2-1/2' ? tag : null;
  return { game, headers, tagResult };
}

/** Which side the user most likely was in an imported game: the one whose name is not an engine. */
export function guessUserColor(headers: Record<string, string>): Color {
  const looksLikeEngine = (name: string | undefined): boolean =>
    /stockfish|engine|computer|\bAI\b|leela|lc0/i.test(name ?? '');
  if (looksLikeEngine(headers.White) && !looksLikeEngine(headers.Black)) return 'black';
  return 'white';
}

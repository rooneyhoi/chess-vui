import { describe, expect, it } from 'vitest';
import { ChessGame } from '../src/core/game';
import {
  PgnError,
  exportPgn,
  firstGame,
  guessUserColor,
  importPgn,
  pgnDate,
} from '../src/core/pgn';
import type { Square } from '../src/core/types';

function play(game: ChessGame, ...moves: string[]): void {
  for (const m of moves) {
    expect(game.play(m.slice(0, 2) as Square, m.slice(2, 4) as Square)).not.toBeNull();
  }
}

const META = {
  white: 'Player',
  black: 'Stockfish level 3',
  result: '*',
  date: new Date(2026, 0, 5),
} as const;

describe('pgn', () => {
  it('formats dates as YYYY.MM.DD', () => {
    expect(pgnDate(new Date(2026, 0, 5))).toBe('2026.01.05');
  });

  it('round-trips the move sequence', () => {
    const game = new ChessGame();
    play(game, 'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6');
    const text = exportPgn(game, META);
    expect(text).toContain('[White "Player"]');
    expect(text).toContain('[Date "2026.01.05"]');
    const back = importPgn(text);
    expect(back.game.uciHistory()).toEqual(game.uciHistory());
    expect(back.game.fen()).toBe(game.fen());
    expect(back.tagResult).toBeNull();
  });

  it('keeps the result and a custom start position', () => {
    const game = new ChessGame('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1');
    play(game, 'e2e7');
    const text = exportPgn(game, { ...META, result: '1-0' });
    expect(text).toContain('[FEN "4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1"]');
    const back = importPgn(text);
    expect(back.tagResult).toBe('1-0');
    expect(back.game.startFen()).toBe('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1');
    expect(back.game.uciHistory()).toEqual(['e2e7']);
  });

  it('does not change the exported game', () => {
    const game = new ChessGame();
    play(game, 'e2e4');
    exportPgn(game, META);
    expect(game.headers().White).not.toBe('Player');
  });

  it('reads the first game of a file, ignoring comments', () => {
    const text = [
      '[Event "A"]',
      '',
      '1. e4 {best by test} e5 2. Nf3 (2. Bc4) Nc6 *',
      '',
      '[Event "B"]',
      '',
      '1. d4 d5 *',
    ].join('\n');
    expect(firstGame(text)).not.toContain('[Event "B"]');
    expect(importPgn(text).game.uciHistory()).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  });

  it('rejects empty, illegal and move-less input with a code', () => {
    const code = (text: string): string | undefined => {
      try {
        importPgn(text);
      } catch (error) {
        return error instanceof PgnError ? error.code : 'other';
      }
      return undefined;
    };
    expect(code('   ')).toBe('empty');
    expect(code('1. e4 e5 2. Ke3')).toBe('invalid');
    expect(code('[Event "x"]\n\n*')).toBe('no_moves');
  });

  it('guesses the user as the side that is not an engine', () => {
    expect(guessUserColor({ White: 'Stockfish 17', Black: 'Anna' })).toBe('black');
    expect(guessUserColor({ White: 'Anna', Black: 'Bob' })).toBe('white');
  });
});

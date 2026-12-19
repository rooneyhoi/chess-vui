import { Chess } from 'chess.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { ChessGame } from '../src/core/game';
import type { PlayedMove, Square } from '../src/core/types';
import { bookMoves, epdOf, findOpening, loadOpenings, type OpeningDb } from '../src/openings';

let db: OpeningDb;
beforeAll(async () => {
  db = await loadOpenings();
});

/** Plays SAN moves from the standard position and returns them as the app sees them. */
function play(...sans: string[]): PlayedMove[] {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  const game = new ChessGame();
  for (const m of chess.history({ verbose: true })) game.play(m.from as Square, m.to as Square);
  return game.history();
}

describe('the opening data', () => {
  it('is complete and every position is a legal FEN', () => {
    const keys = Object.keys(db);
    expect(keys.length).toBeGreaterThan(3500);
    for (const key of keys) {
      const [eco, name, plies] = db[key] as readonly [string, string, number];
      expect(eco).toMatch(/^[A-E]\d\d$/);
      expect(name.length).toBeGreaterThan(2);
      expect(plies).toBeGreaterThan(0);
      expect(() => new Chess(`${key} 0 1`), key).not.toThrow();
    }
  });
});

describe('findOpening', () => {
  it('names the Ruy Lopez after 1.e4 e5 2.Nf3 Nc6 3.Bb5', () => {
    const match = findOpening(play('e4', 'e5', 'Nf3', 'Nc6', 'Bb5'), db);
    expect(match).toMatchObject({ eco: 'C60', inBook: true, ply: 5 });
    expect(match?.name).toContain('Ruy Lopez');
  });

  it('keeps the last name and the move number once the game leaves the book', () => {
    const moves = play('e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'h3', 'h6', 'a3', 'a5');
    const match = findOpening(moves, db);
    expect(match?.name).toContain('Ruy Lopez');
    expect(match?.inBook).toBe(false);
    expect(match?.ply).toBeLessThan(moves.length);
  });

  it('recognises a transposition: the same position by another move order', () => {
    const a = findOpening(play('e4', 'e5', 'Nf3', 'Nc6'), db);
    const b = findOpening(play('Nf3', 'Nc6', 'e4', 'e5'), db);
    expect(a).not.toBeNull();
    expect(b?.name).toBe(a?.name);
    expect(b?.inBook).toBe(true);
  });

  it('has nothing to say before the first move, or for a start other than the standard one', () => {
    expect(findOpening([], db)).toBeNull();
    expect(findOpening(play('e4', 'e5'), db, '4k3/8/8/8/8/8/8/4K3 w - - 0 1')).toBeNull();
  });

  it('does not claim the book for a game that wandered off at once', () => {
    // 1.a4 a5 2.Ra3 is far outside the named lines.
    expect(findOpening(play('a4', 'a5', 'Ra3', 'Ra6', 'Rb3', 'Rb6'), db)?.inBook).not.toBe(true);
  });
});

describe('bookMoves', () => {
  it('lists the moves from the start position that lead to a named opening', () => {
    const moves = bookMoves(new Chess().fen(), db);
    const sans = moves.map((m) => m.san);
    expect(sans).toContain('e4');
    expect(sans).toContain('d4');
    expect(moves.every((m) => m.name.length > 0)).toBe(true);
    // Not a ranking: ECO order.
    expect(moves.map((m) => m.eco)).toEqual([...moves.map((m) => m.eco)].sort());
  });

  it('finds the continuations of a line and survives a bad FEN', () => {
    const after = new Chess();
    after.move('e4');
    after.move('e5');
    expect(bookMoves(after.fen(), db).map((m) => m.san)).toContain('Nf3');
    expect(bookMoves('not a fen', db)).toEqual([]);
  });
});

describe('epdOf', () => {
  it('keeps the first four fields', () => {
    expect(epdOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -',
    );
  });
});

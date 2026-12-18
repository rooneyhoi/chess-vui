import { describe, expect, it } from 'vitest';
import { ChessGame } from '../src/core/game';
import type { Square } from '../src/core/types';

function playAll(game: ChessGame, moves: [Square, Square][]) {
  for (const [from, to] of moves) {
    expect(game.play(from, to), `${from}${to} should be legal`).not.toBeNull();
  }
}

describe('ChessGame', () => {
  it('lists legal destinations from the start position', () => {
    const game = new ChessGame();
    const dests = game.legalDests();
    expect(dests.get('e2')?.sort()).toEqual(['e3', 'e4']);
    expect(dests.get('g1')?.sort()).toEqual(['f3', 'h3']);
    expect([...dests.values()].reduce((n, d) => n + d.length, 0)).toBe(20);
    expect(game.turn()).toBe('white');
  });

  it('rejects illegal moves and leaves the position unchanged', () => {
    const game = new ChessGame();
    const before = game.fen();
    expect(game.play('e2', 'e5')).toBeNull();
    expect(game.play('e7', 'e5')).toBeNull(); // not black's turn
    expect(game.fen()).toBe(before);
    expect(game.ply()).toBe(0);
  });

  it('records move details', () => {
    const game = new ChessGame();
    const move = game.play('e2', 'e4');
    expect(move).toMatchObject({ ply: 1, color: 'white', san: 'e4', piece: 'p' });
    expect(move?.fenBefore).toContain('rnbqkbnr/pppppppp');
    expect(move?.fenAfter).toBe(game.fen());
  });

  it('supports castling on both sides', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const dests = new ChessGame(fen).legalDests().get('e1');
    expect(dests).toContain('g1');
    expect(dests).toContain('c1');

    const kingside = new ChessGame(fen);
    expect(kingside.play('e1', 'g1')?.san).toBe('O-O');
    expect(kingside.fen()).toContain('R4RK1');

    const queenside = new ChessGame(fen);
    queenside.play('e1', 'c1');
    expect(queenside.history()[0]?.san).toBe('O-O-O');
    expect(queenside.fen()).toContain('2KR3R');
  });

  it('forbids castling through check', () => {
    // Black rook on f8 attacks f1, so white may not castle kingside.
    const game = new ChessGame('5r1k/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    const dests = game.legalDests().get('e1') ?? [];
    expect(dests).not.toContain('g1');
    expect(dests).toContain('c1');
  });

  it('handles en passant', () => {
    const game = new ChessGame();
    playAll(game, [
      ['e2', 'e4'],
      ['a7', 'a6'],
      ['e4', 'e5'],
      ['d7', 'd5'],
    ]);
    expect(game.legalDests().get('e5')).toContain('d6');
    const capture = game.play('e5', 'd6');
    expect(capture).toMatchObject({ san: 'exd6', captured: 'p' });
    expect(game.fen().split(' ')[0]).not.toContain('d5'); // captured pawn is gone from d5
  });

  it('detects and performs promotion', () => {
    const fen = '8/P6k/8/8/8/8/8/K7 w - - 0 1';
    const game = new ChessGame(fen);
    expect(game.needsPromotion('a7', 'a8')).toBe(true);
    expect(game.needsPromotion('a1', 'a2')).toBe(false);

    const knight = new ChessGame(fen).play('a7', 'a8', 'n');
    expect(knight).toMatchObject({ promotion: 'n', san: 'a8=N' });

    const queenByDefault = new ChessGame(fen).play('a7', 'a8');
    expect(queenByDefault?.promotion).toBe('q');
  });

  it("detects checkmate (fool's mate) and names the winner", () => {
    const game = new ChessGame();
    playAll(game, [
      ['f2', 'f3'],
      ['e7', 'e5'],
      ['g2', 'g4'],
      ['d8', 'h4'],
    ]);
    expect(game.status()).toEqual({
      over: true,
      result: '0-1',
      reason: 'checkmate',
      check: true,
    });
    expect(game.legalDests().size).toBe(0);
  });

  it('flags check without ending the game', () => {
    const game = new ChessGame('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1');
    expect(game.status()).toMatchObject({ over: false, check: true, result: '*' });
  });

  it('detects stalemate', () => {
    const status = new ChessGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status();
    expect(status).toMatchObject({ over: true, result: '1/2-1/2', reason: 'stalemate' });
  });

  it('detects insufficient material', () => {
    const status = new ChessGame('8/8/8/4k3/8/8/3K4/8 w - - 0 1').status();
    expect(status).toMatchObject({
      over: true,
      result: '1/2-1/2',
      reason: 'insufficient_material',
    });
  });

  it('detects the fifty-move rule', () => {
    const status = new ChessGame('8/8/8/4k3/8/8/3K4/R7 w - - 100 80').status();
    expect(status).toMatchObject({ over: true, result: '1/2-1/2', reason: 'fifty_moves' });
  });

  it('detects threefold repetition', () => {
    const game = new ChessGame();
    const shuffle: [Square, Square][] = [
      ['g1', 'f3'],
      ['g8', 'f6'],
      ['f3', 'g1'],
      ['f6', 'g8'],
    ];
    playAll(game, shuffle);
    expect(game.status().over).toBe(false);
    playAll(game, shuffle);
    expect(game.status()).toMatchObject({ over: true, result: '1/2-1/2', reason: 'threefold' });
  });

  it('remembers its start position for the engine', () => {
    expect(new ChessGame().startFen()).toBeUndefined();

    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const game = new ChessGame(fen);
    game.play('e2', 'e4');
    expect(game.startFen()).toBe(fen);
    expect(game.uciHistory()).toEqual(['e2e4']);
    expect(ChessGame.fromPgn(game.pgn()).startFen()).toBe(fen);
  });

  it('writes promotions into the UCI history', () => {
    const game = new ChessGame('8/P6k/8/8/8/8/8/K7 w - - 0 1');
    game.play('a7', 'a8', 'n');
    expect(game.uciHistory()).toEqual(['a7a8n']);
  });

  it('undoes moves', () => {
    const game = new ChessGame();
    const start = game.fen();
    game.play('e2', 'e4');
    expect(game.undo()).toMatchObject({ san: 'e4', ply: 1 });
    expect(game.fen()).toBe(start);
    expect(game.undo()).toBeNull();
  });

  it('round-trips through PGN', () => {
    const game = new ChessGame();
    playAll(game, [
      ['e2', 'e4'],
      ['e7', 'e5'],
      ['g1', 'f3'],
      ['b8', 'c6'],
    ]);
    const copy = ChessGame.fromPgn(game.pgn());
    expect(copy.history().map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(copy.fen()).toBe(game.fen());
  });

  it('throws on invalid PGN', () => {
    expect(() => ChessGame.fromPgn('1. e4 e5 2. Ke4')).toThrow();
  });
});

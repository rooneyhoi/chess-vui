import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ChessGame } from '../src/core/game';
import { DEFAULT_LEVEL_ID, ENGINE_LEVELS, levelById } from '../src/engine/levels';
import { Opponent, parseUciMove } from '../src/engine/opponent';
import { createNodeTransport } from './helpers/nodeTransport';

describe('parseUciMove', () => {
  it('parses plain and promotion moves', () => {
    expect(parseUciMove('e2e4')).toEqual({ from: 'e2', to: 'e4', promotion: undefined });
    expect(parseUciMove('e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
  });

  it('rejects junk', () => {
    expect(parseUciMove('(none)')).toBeNull();
    expect(parseUciMove('e2')).toBeNull();
    expect(parseUciMove('e7e8k')).toBeNull();
  });
});

describe('engine levels', () => {
  it('are ordered from weak to strong with valid Stockfish settings', () => {
    const skills = ENGINE_LEVELS.map((l) => l.skill);
    expect([...skills].sort((a, b) => a - b)).toEqual(skills);
    for (const level of ENGINE_LEVELS) {
      expect(level.skill).toBeGreaterThanOrEqual(0);
      expect(level.skill).toBeLessThanOrEqual(20);
      if (level.elo !== undefined) {
        expect(level.elo).toBeGreaterThanOrEqual(1320); // engine minimum
        expect(level.elo).toBeLessThanOrEqual(3190);
      }
    }
  });

  it('falls back to the default level for unknown ids', () => {
    expect(levelById(999).id).toBe(DEFAULT_LEVEL_ID);
  });
});

describe('Opponent with the real engine', () => {
  let opponent: Opponent;

  beforeAll(async () => {
    opponent = await Opponent.create(createNodeTransport());
  }, 30_000);

  afterAll(() => opponent?.terminate());

  it('plays a legal reply at every level, including the Elo-limited one', async () => {
    for (const level of ENGINE_LEVELS) {
      const game = new ChessGame();
      game.play('e2', 'e4');
      const move = await opponent.chooseMove(game, level);
      expect(move, `level ${level.id}`).not.toBeNull();
      expect(game.legalDests().get(move!.from), `level ${level.id}`).toContain(move!.to);
    }
  }, 60_000);

  it('plays as white when it is white to move', async () => {
    const game = new ChessGame();
    const move = await opponent.chooseMove(game, 1);
    expect(game.legalDests().get(move!.from)).toContain(move!.to);
  }, 30_000);

  it('promotes with a piece letter when needed', async () => {
    // Capturing the rook with promotion is clearly best. (Not a bare K+P vs K: Stockfish's
    // pawn-endgame knowledge scores that as a fixed win and will not even promote.)
    const game = new ChessGame('1r6/P6k/8/8/8/8/8/K7 w - - 0 1');
    // Full strength: the preset levels play imperfect moves on purpose, which would make the
    // assertion flaky.
    const move = await opponent.chooseMove(game, { id: 99, skill: 20, depth: 8 });
    expect(move).toMatchObject({ from: 'a7', to: 'b8' });
    expect(['q', 'r', 'b', 'n']).toContain(move?.promotion);
  }, 30_000);

  it('returns null when the game is over', async () => {
    const game = new ChessGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'); // stalemate
    expect(await opponent.chooseMove(game, 1)).toBeNull();
  }, 30_000);

  it('takes a free queen at full strength', async () => {
    // Black to move; the white queen on d1 is undefended and attacked by the rook on d8.
    const game = new ChessGame('3r2k1/5ppp/8/8/8/8/5PPP/3Q2K1 b - - 0 1');
    const move = await opponent.chooseMove(game, { id: 99, skill: 20, depth: 8 });
    expect(move).toMatchObject({ from: 'd8', to: 'd1' });
  }, 30_000);
});

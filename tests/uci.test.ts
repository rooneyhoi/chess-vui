import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ChessGame } from '../src/core/game';
import { parseBestMove, parseInfoLine, UciEngine } from '../src/engine/uci';
import { createNodeTransport } from './helpers/nodeTransport';

describe('parseInfoLine', () => {
  it('parses a centipawn score with a principal variation', () => {
    const info = parseInfoLine(
      'info depth 12 seldepth 16 multipv 1 score cp 34 nodes 5000 nps 100000 time 50 pv e2e4 e7e5 g1f3',
    );
    expect(info).toEqual({
      depth: 12,
      multipv: 1,
      score: { kind: 'cp', value: 34 },
      pv: ['e2e4', 'e7e5', 'g1f3'],
      nodes: 5000,
      bound: undefined,
    });
  });

  it('parses mate scores, including negative ones', () => {
    expect(parseInfoLine('info depth 5 score mate 3 pv a1a8')?.score).toEqual({
      kind: 'mate',
      value: 3,
    });
    expect(parseInfoLine('info depth 5 score mate -2 pv a1a8')?.score).toEqual({
      kind: 'mate',
      value: -2,
    });
  });

  it('keeps multipv index and flags bounds', () => {
    const info = parseInfoLine('info depth 9 multipv 3 score cp -12 lowerbound pv d2d4');
    expect(info).toMatchObject({ multipv: 3, bound: 'lower', score: { kind: 'cp', value: -12 } });
  });

  it('ignores lines that are not usable search info', () => {
    expect(parseInfoLine('info string NNUE evaluation using nn.nnue')).toBeNull();
    expect(parseInfoLine('info depth 3 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfoLine('bestmove e2e4')).toBeNull();
    expect(parseInfoLine('readyok')).toBeNull();
  });
});

describe('parseBestMove', () => {
  it('parses best move with and without ponder', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toEqual({
      bestMove: 'e2e4',
      ponder: 'e7e5',
    });
    expect(parseBestMove('bestmove g1f3')).toEqual({ bestMove: 'g1f3', ponder: null });
  });

  it('maps "no legal move" to null', () => {
    expect(parseBestMove('bestmove (none)')).toEqual({ bestMove: null, ponder: null });
    expect(parseBestMove('bestmove 0000')).toEqual({ bestMove: null, ponder: null });
  });

  it('returns null for other lines', () => {
    expect(parseBestMove('info depth 1')).toBeNull();
  });
});

describe('UciEngine with the real Stockfish.js lite engine', () => {
  let engine: UciEngine;

  beforeAll(async () => {
    engine = await UciEngine.start(createNodeTransport());
  }, 30_000);

  afterAll(() => engine?.terminate());

  it('returns a legal best move from the start position', async () => {
    await engine.newGame();
    const result = await engine.search({}, { depth: 6 });
    expect(result.bestMove).toMatch(/^[a-h][1-8][a-h][1-8]/);
    const game = new ChessGame();
    const from = result.bestMove!.slice(0, 2) as never;
    const to = result.bestMove!.slice(2, 4) as never;
    expect(game.legalDests().get(from)).toContain(to);
    expect(result.info[0]?.depth).toBeGreaterThanOrEqual(6);
  }, 30_000);

  it('finds mate in one and reports it as a mate score', async () => {
    const result = await engine.search(
      { fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' },
      { depth: 8 },
    );
    expect(result.bestMove).toBe('a1a8');
    expect(result.info[0]?.score).toEqual({ kind: 'mate', value: 1 });
  }, 30_000);

  it('accepts a move list from the start position', async () => {
    // After 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Ba4 the engine plays as black, so the move must be black's.
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4'];
    const result = await engine.search({ moves }, { depth: 5 });
    const game = new ChessGame();
    for (const m of moves) game.play(m.slice(0, 2) as never, m.slice(2, 4) as never);
    const from = result.bestMove!.slice(0, 2) as never;
    expect(game.turn()).toBe('black');
    expect(game.legalDests().has(from)).toBe(true);
  }, 30_000);

  it('returns null best move when there are no legal moves', async () => {
    const result = await engine.search(
      { fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' }, // stalemate
      { depth: 3 },
    );
    expect(result.bestMove).toBeNull();
  }, 30_000);

  it('stops an infinite search and still resolves', async () => {
    const pending = engine.search({}, {});
    await new Promise((r) => setTimeout(r, 300));
    engine.stop();
    const result = await pending;
    expect(result.bestMove).not.toBeNull();
  }, 30_000);

  it('serializes overlapping searches', async () => {
    const first = engine.search({}, { depth: 4 });
    const second = engine.search({}, { depth: 4 });
    const [a, b] = await Promise.all([first, second]);
    expect(a.bestMove).not.toBeNull();
    expect(b.bestMove).not.toBeNull();
  }, 30_000);
});

describe('UciEngine failure handling', () => {
  it('rejects when the transport reports an error during start', async () => {
    let fireError: (e: Error) => void = () => {};
    const transport = {
      send: () => {},
      onLine: () => {},
      onError: (l: (e: Error) => void) => {
        fireError = l;
      },
      terminate: () => {},
    };
    const started = UciEngine.start(transport);
    fireError(new Error('wasm failed to load'));
    await expect(started).rejects.toThrow('wasm failed to load');
  });
});

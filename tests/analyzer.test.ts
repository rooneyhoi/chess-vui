import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CancelledError, Analyzer } from '../src/engine/analyzer';
import { ChessGame } from '../src/core/game';
import type { PlayedMove, Square } from '../src/core/types';
import { createNodeTransport } from './helpers/nodeTransport';

/** Plays `moves` (UCI) from `fen` and returns the last one as the app would see it. */
function lastMoveOf(moves: string[], fen?: string): PlayedMove {
  const game = new ChessGame(fen);
  let last: PlayedMove | null = null;
  for (const uci of moves) {
    last = game.play(uci.slice(0, 2) as Square, uci.slice(2, 4) as Square);
    if (!last) throw new Error(`illegal test move ${uci}`);
  }
  return last as PlayedMove;
}

describe('Analyzer with the real engine', () => {
  let analyzer: Analyzer;

  beforeAll(async () => {
    analyzer = await Analyzer.create(createNodeTransport(), { depth: 10, movetime: 1000 });
  }, 30_000);

  afterAll(() => analyzer?.terminate());

  it('grades a normal opening move as good and gives a best line in SAN', async () => {
    const result = await analyzer.analyzeMove(lastMoveOf(['e2e4']));
    expect(result.grade).toBe('good');
    expect(result.color).toBe('white');
    expect(result.san).toBe('e4');
    expect(result.bestSan).toMatch(/^[a-hNBRQK]/);
    expect(result.bestLine.length).toBeGreaterThan(1);
    // The best move was played, so there is no second search and no reply line to keep.
    expect(result.replyLine).toBeUndefined();
  }, 30_000);

  it('keeps the opponent reply to a bad move, at most three moves of SAN', async () => {
    // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7#
    const move = lastMoveOf(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6']);
    const result = await analyzer.analyzeMove(move);
    expect(result.replyLine?.[0]).toBe('Qxf7#');
    expect(result.replyLine?.length).toBeLessThanOrEqual(3);
  }, 30_000);

  it('flags allowing a one-move checkmate as a blunder', async () => {
    // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7#
    const move = lastMoveOf(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6']);
    const result = await analyzer.analyzeMove(move);
    expect(result.color).toBe('black');
    expect(result.allowedMate).toBe(true);
    expect(result.grade).toBe('blunder');
    expect(result.delta).toBeLessThan(-2);
    expect(result.playedBest).toBe(false);
  }, 30_000);

  it('flags a missed forced mate even when still ahead', async () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'; // Ra8# is mate in one
    const result = await analyzer.analyzeMove(lastMoveOf(['a1a2'], fen));
    expect(result.missedMate).toBe(true);
    expect(['mistake', 'blunder']).toContain(result.grade);
    expect(result.bestMove).toBe('a1a8');
    expect(result.bestSan).toBe('Ra8#');
  }, 30_000);

  it('grades the checkmating move as good without searching a finished game', async () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
    const before = analyzer.searchCount;
    const result = await analyzer.analyzeMove(lastMoveOf(['a1a8'], fen));
    expect(result.grade).toBe('good');
    expect(result.playedBest).toBe(true);
    expect(result.missedMate).toBe(false);
    // Only the position before the move needed a search.
    expect(analyzer.searchCount - before).toBeLessThanOrEqual(1);
  }, 30_000);

  it('values a checkmated position as lost for the side to move, without searching', async () => {
    const fen = 'R5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1'; // black is checkmated
    const before = analyzer.searchCount;
    const result = await analyzer.evaluate(fen);
    expect(result.bestMove).toBeNull();
    expect(result.score).toEqual({ kind: 'mate', value: 0 });
    expect(analyzer.searchCount).toBe(before);
  });

  it('caches positions and shares in-flight searches', async () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const before = analyzer.searchCount;
    const [a, b] = await Promise.all([analyzer.evaluate(fen), analyzer.evaluate(fen)]);
    expect(a).toBe(b);
    await analyzer.evaluate(fen);
    // Same position with different move counters is still the same position.
    await analyzer.evaluate(fen.replace('2 3', '9 40'));
    expect(analyzer.searchCount - before).toBe(1);
  }, 30_000);

  it('lists the best moves with their own scores, best first, and restores a single line', async () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const top = await analyzer.topMoves(fen, 3);
    expect(top).toHaveLength(3);
    expect(new Set(top.map((m) => m.move)).size).toBe(3);
    for (const m of top) {
      expect(m.san).toMatch(/^[a-hNBRQKO]/);
      expect(m.pv[0]).toBe(m.move);
    }
    // Same answer from the cache, with no new search.
    const searches = analyzer.searchCount;
    expect(await analyzer.topMoves(fen, 3)).toBe(top);
    expect(analyzer.searchCount).toBe(searches);
    // The normal evaluation afterwards still reports the best of the three as its first choice.
    const single = await analyzer.evaluate(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    );
    expect(single.bestMove).not.toBeNull();
    const info = await analyzer.topMoves(
      '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', // stalemate: no moves, no lines
      3,
    );
    expect(info).toEqual([]);
  }, 40_000);

  it('cancels running and queued work on reset, and works again afterwards', async () => {
    const slow = await Analyzer.create(createNodeTransport(), { movetime: 5000 });
    try {
      const fenA = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
      const fenB = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
      const running = slow.evaluate(fenA);
      const queued = slow.evaluate(fenB);
      const outcomes = Promise.allSettled([running, queued]);
      await new Promise((r) => setTimeout(r, 200)); // let the first search start
      const started = Date.now();
      slow.reset();
      const [a, b] = await outcomes;
      expect(Date.now() - started).toBeLessThan(2000); // stopped early, not 5 s
      expect(a.status === 'rejected' && a.reason).toBeInstanceOf(CancelledError);
      expect(b.status === 'rejected' && b.reason).toBeInstanceOf(CancelledError);

      // The aborted shallow result must not have been cached.
      const countBefore = slow.searchCount;
      const retry = await Promise.race([
        slow.evaluate(fenA),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('retry too slow')), 12_000)),
      ]);
      expect(retry.bestMove).not.toBeNull();
      expect(slow.searchCount).toBeGreaterThan(countBefore);
    } finally {
      slow.terminate();
    }
  }, 40_000);
});

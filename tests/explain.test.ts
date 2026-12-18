import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toExplainData } from '../src/analysis/explain';
import { ChessGame } from '../src/core/game';
import type { PromotionPiece, Square } from '../src/core/types';
import { Analyzer } from '../src/engine/analyzer';
import { createNodeTransport } from './helpers/nodeTransport';

interface FixtureCase {
  name: string;
  fen: string;
  move: string;
  /** Subset of the Reason to match, or null when no reason should be given. */
  expect: Record<string, unknown> | null;
}
interface Fixture {
  reason: string;
  cases: FixtureCase[];
}

const dir = join(import.meta.dirname, 'fixtures', 'positions');
const fixtures: Fixture[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fixture);

describe('mistake detectors on sample positions (real engine)', () => {
  let analyzer: Analyzer;

  beforeAll(async () => {
    // Depth only (no time limit) so results do not depend on how fast the machine is.
    analyzer = await Analyzer.create(createNodeTransport(), { depth: 12 });
  }, 30_000);

  afterAll(() => analyzer?.terminate());

  it('has at least one positive and one negative case for each of the 10 reasons', () => {
    const covered = new Set(fixtures.map((f) => f.reason));
    for (const id of [
      'allowed_mate',
      'missed_mate',
      'back_rank',
      'hanging_piece',
      'bad_trade',
      'missed_capture',
      'fork',
      'pin',
      'skewer',
      'discovered_attack',
    ]) {
      expect(covered, `fixture file for ${id}`).toContain(id);
      const cases = fixtures.find((f) => f.reason === id)?.cases ?? [];
      expect(
        cases.some((c) => c.expect !== null),
        `${id}: positive case`,
      ).toBe(true);
      expect(
        cases.some((c) => c.expect === null),
        `${id}: negative case`,
      ).toBe(true);
    }
  });

  for (const fixture of fixtures) {
    describe(fixture.reason, () => {
      for (const c of fixture.cases) {
        it(
          c.name,
          async () => {
            await analyzer.newGame(); // clear hash: same answer whatever ran before
            const game = new ChessGame(c.fen);
            const played = game.play(
              c.move.slice(0, 2) as Square,
              c.move.slice(2, 4) as Square,
              (c.move.slice(4, 5) || undefined) as PromotionPiece | undefined,
            );
            expect(played, `${c.move} must be legal`).not.toBeNull();

            const analysis = await analyzer.analyzeMove(played!);
            const summary = JSON.stringify({
              grade: analysis.grade,
              delta: analysis.delta,
              best: analysis.bestSan,
              reason: analysis.reason,
            });

            if (c.expect === null) {
              expect(analysis.reason, `expected no reason; got ${summary}`).toBeNull();
            } else {
              expect(analysis.grade, `must be an error to have a reason; got ${summary}`).not.toBe(
                'good',
              );
              expect(analysis.reason, `expected a reason; got ${summary}`).toMatchObject(c.expect);
            }
          },
          30_000,
        );
      }
    });
  }
});

describe('explain data', () => {
  it('matches the shape in spec section 5', async () => {
    const analyzer = await Analyzer.create(createNodeTransport(), { depth: 10 });
    try {
      const game = new ChessGame('4k3/8/8/8/4p3/8/PPP5/K5N1 w - - 0 1');
      const played = game.play('g1', 'f3')!;
      const data = toExplainData(await analyzer.analyzeMove(played));
      expect(data).toMatchObject({
        grade: 'blunder',
        reason: 'hanging_piece',
        piece: 'N',
        square: 'f3',
        threat: 'exf3',
      });
      expect(data.delta).toBeLessThan(-2);
      expect(data.best).toMatch(/^N/);
    } finally {
      analyzer.terminate();
    }
  }, 30_000);
});

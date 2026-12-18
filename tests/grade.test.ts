import { describe, expect, it } from 'vitest';
import { gradeMove, scoreToCp } from '../src/analysis/grade';
import type { Score } from '../src/engine/uci';

const cp = (value: number): Score => ({ kind: 'cp', value });
const mate = (value: number): Score => ({ kind: 'mate', value });

/** before/after both from the mover's point of view, for readable cases. */
function grade(beforeMover: Score, afterMover: Score, playedBest = false) {
  const afterFromOpponent: Score =
    afterMover.kind === 'cp' ? cp(-afterMover.value) : mate(-afterMover.value);
  return gradeMove({ before: beforeMover, afterFromOpponent, playedBest });
}

describe('scoreToCp', () => {
  it('passes plain scores through, clamped', () => {
    expect(scoreToCp(cp(34))).toBe(34);
    expect(scoreToCp(cp(-120))).toBe(-120);
    expect(scoreToCp(cp(5000))).toBe(900);
    expect(scoreToCp(cp(-5000))).toBe(-900);
  });

  it('ranks mates above any plain score, faster mates higher', () => {
    expect(scoreToCp(mate(1))).toBeGreaterThan(scoreToCp(mate(5)));
    expect(scoreToCp(mate(40))).toBeGreaterThan(scoreToCp(cp(5000)));
    expect(scoreToCp(mate(-1))).toBeLessThan(scoreToCp(mate(-5)));
    expect(scoreToCp(mate(-40))).toBeLessThan(scoreToCp(cp(-5000)));
  });

  it('treats "mate 0" as the side to move being checkmated', () => {
    expect(scoreToCp(mate(0))).toBeLessThan(-900);
  });
});

describe('gradeMove thresholds (spec 4.2)', () => {
  it.each([
    [0, 'good'],
    [49, 'good'],
    [50, 'inaccuracy'],
    [99, 'inaccuracy'],
    [100, 'mistake'],
    [199, 'mistake'],
    [200, 'blunder'],
    [310, 'blunder'],
  ] as const)('a drop of %i cp is %s', (loss, expected) => {
    expect(grade(cp(40), cp(40 - loss)).grade).toBe(expected);
  });

  it('reports a signed delta in pawns, like the spec example', () => {
    const result = grade(cp(20), cp(-290));
    expect(result.delta).toBe(-3.1);
    expect(result.evalBefore).toBe(0.2);
    expect(result.evalAfter).toBe(-2.9);
    expect(result.grade).toBe('blunder');
  });

  it('never penalises a move that improves the evaluation', () => {
    const result = grade(cp(10), cp(60));
    expect(result.grade).toBe('good');
    expect(result.delta).toBe(0.5);
  });

  it('is good when the engine move was played, whatever the search noise', () => {
    const result = grade(cp(100), cp(-100), true);
    expect(result.grade).toBe('good');
    expect(result.delta).toBe(0);
  });
});

describe('gradeMove clearly decided positions', () => {
  it('does not punish shrinking an already huge advantage', () => {
    expect(grade(cp(800), cp(560)).grade).toBe('good');
  });

  it('does punish throwing a win away', () => {
    expect(grade(cp(800), cp(100)).grade).toBe('blunder');
  });

  it('does not punish going from lost to more lost', () => {
    expect(grade(cp(-600), cp(-900)).grade).toBe('good');
  });

  it('still rewards a swindle attempt that keeps the game alive', () => {
    expect(grade(cp(-600), cp(-100)).grade).toBe('good');
  });
});

describe('gradeMove checkmate handling', () => {
  it('flags allowing a forced mate as a blunder', () => {
    const result = grade(cp(30), mate(-2));
    expect(result.allowedMate).toBe(true);
    expect(result.grade).toBe('blunder');
  });

  it('does not flag allowing mate when the position was already lost', () => {
    const result = grade(cp(-800), mate(-2));
    expect(result.allowedMate).toBe(false);
    expect(result.grade).toBe('good');
  });

  it('flags a missed short mate even when still winning', () => {
    const result = grade(mate(2), cp(800));
    expect(result.missedMate).toBe(true);
    expect(result.grade).toBe('mistake');
  });

  it('flags a missed mate as worse when the advantage is mostly gone', () => {
    const result = grade(mate(1), cp(0));
    expect(result.missedMate).toBe(true);
    expect(result.grade).toBe('blunder');
  });

  it('does not flag taking a different, slower mate', () => {
    const result = grade(mate(2), mate(4));
    expect(result.missedMate).toBe(false);
    expect(result.grade).toBe('good');
  });

  it('ignores long mates that a person could not be expected to see', () => {
    const result = grade(mate(12), cp(800));
    expect(result.missedMate).toBe(false);
    expect(result.grade).toBe('good');
  });

  it('treats delivering mate as good (position after is "mate 0" for the opponent)', () => {
    const result = gradeMove({
      before: mate(1),
      afterFromOpponent: mate(0),
      playedBest: false,
    });
    expect(result.grade).toBe('good');
    expect(result.missedMate).toBe(false);
    expect(result.delta).toBeGreaterThanOrEqual(0);
  });
});

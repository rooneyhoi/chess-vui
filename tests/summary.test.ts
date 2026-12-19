import { describe, expect, it } from 'vitest';
import type { Grade } from '../src/analysis/grade';
import {
  backupReminderDue,
  gradeCounts,
  judgePuzzleMove,
  worstMistakes,
} from '../src/analysis/summary';
import type { MoveAnalysis } from '../src/analysis/types';

function a(
  ply: number,
  grade: Grade,
  delta: number,
  extra: Partial<MoveAnalysis> = {},
): MoveAnalysis {
  return {
    ply,
    color: 'white',
    played: 'a2a3',
    san: 'a3',
    bestMove: 'e2e4',
    bestSan: 'e4',
    bestLine: ['e4'],
    fenBefore: 'x',
    grade,
    evalBefore: 0,
    evalAfter: delta,
    delta,
    allowedMate: false,
    missedMate: false,
    playedBest: false,
    reason: null,
    ...extra,
  };
}

describe('summary helpers', () => {
  it('counts grades', () => {
    const counts = gradeCounts([a(1, 'good', 0), a(3, 'blunder', -3), a(5, 'good', 0)]);
    expect(counts).toEqual({ good: 2, inaccuracy: 0, mistake: 0, blunder: 1 });
  });

  it('picks the three costliest mistakes, worst first, skipping good moves', () => {
    const list = [
      a(1, 'good', -0.1),
      a(3, 'inaccuracy', -0.6),
      a(5, 'blunder', -4),
      a(7, 'mistake', -1.5),
      a(9, 'blunder', -2.5),
      a(11, 'mistake', -1.1, { bestMove: null }),
    ];
    expect(worstMistakes(list).map((m) => m.ply)).toEqual([5, 9, 7]);
    expect(worstMistakes([a(1, 'good', 0)])).toEqual([]);
    expect(worstMistakes([a(1, 'mistake', -1, { playedBest: true })])).toEqual([]);
  });

  it('judges a try at a puzzle', () => {
    const m = a(5, 'blunder', -4);
    expect(judgePuzzleMove(m, 'e2e4')).toBe('correct');
    expect(judgePuzzleMove(m, 'a2a3')).toBe('same');
    expect(judgePuzzleMove(m, 'd2d4')).toBe('wrong');
  });

  it('reminds about a backup only with enough games and an old or missing backup', () => {
    const now = new Date('2026-06-01T00:00:00Z');
    expect(backupReminderDue(null, 2, now)).toBe(false);
    expect(backupReminderDue(null, 3, now)).toBe(true);
    expect(backupReminderDue('2026-05-20T00:00:00Z', 10, now)).toBe(false);
    expect(backupReminderDue('2026-04-01T00:00:00Z', 10, now)).toBe(true);
    expect(backupReminderDue('garbage', 10, now)).toBe(true);
  });
});

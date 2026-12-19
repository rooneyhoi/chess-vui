import type { Grade } from './grade';
import type { MoveAnalysis } from './types';

export type GradeCounts = Record<Grade, number>;

export function gradeCounts(analyses: Iterable<MoveAnalysis>): GradeCounts {
  const counts: GradeCounts = { good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  for (const a of analyses) counts[a.grade]++;
  return counts;
}

/**
 * The moves that cost the most (lowest delta), worst first, for the end-of-game puzzles. Only
 * moves that were graded below "good" and for which the engine has a better move qualify.
 */
export function worstMistakes(analyses: Iterable<MoveAnalysis>, count = 3): MoveAnalysis[] {
  return [...analyses]
    .filter((a) => a.grade !== 'good' && !a.playedBest && a.bestMove !== null)
    .sort((a, b) => a.delta - b.delta || a.ply - b.ply)
    .slice(0, count);
}

export type PuzzleAnswer = 'correct' | 'same' | 'wrong';

/** Judges a try at a mistake's position: the engine's move is correct, the original move is not. */
export function judgePuzzleMove(analysis: MoveAnalysis, uci: string): PuzzleAnswer {
  if (uci === analysis.bestMove) return 'correct';
  if (uci === analysis.played) return 'same';
  return 'wrong';
}

const REMINDER_AFTER_DAYS = 30;
const REMINDER_MIN_GAMES = 3;

/** True when enough games are stored and the last backup is missing or old. */
export function backupReminderDue(
  lastBackup: string | null,
  gameCount: number,
  now = new Date(),
): boolean {
  if (gameCount < REMINDER_MIN_GAMES) return false;
  if (!lastBackup) return true;
  const age = now.getTime() - new Date(lastBackup).getTime();
  return !Number.isFinite(age) || age > REMINDER_AFTER_DAYS * 24 * 3600 * 1000;
}

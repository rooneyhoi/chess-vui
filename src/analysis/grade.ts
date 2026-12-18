import type { Score } from '../engine/uci';

export type Grade = 'good' | 'inaccuracy' | 'mistake' | 'blunder';

/**
 * [Inference] Starting thresholds from the spec (section 4.2): the drop in evaluation, in
 * centipawns, from the best move to the move played. Tune with real players.
 */
export const GRADE_THRESHOLDS_CP = { inaccuracy: 50, mistake: 100, blunder: 200 } as const;

/** Plain evaluations are clamped here so that any mate always outranks them. */
const CP_CAP = 900;
/** A mate in N is worth MATE_CP - N centipawns, so faster mates rank higher. */
const MATE_CP = 1000;
/** Both sides already this far apart (for the same side): do not nag about the size of the win. */
const CLEAR_CP = 500;
/** Humans rarely see longer mates, so only flag a missed mate up to this many moves. */
const MISSED_MATE_MAX_MOVES = 5;

/**
 * Converts an engine score (from the side to move's point of view) to centipawns.
 * "mate 0" means the side to move is already checkmated.
 */
export function scoreToCp(score: Score): number {
  if (score.kind === 'cp') return Math.max(-CP_CAP, Math.min(CP_CAP, Math.round(score.value)));
  const moves = Math.min(Math.abs(score.value), 99);
  return score.value > 0 ? MATE_CP - moves : -(MATE_CP - moves);
}

export interface GradeInput {
  /** Search score of the position before the move, from the mover's point of view. */
  before: Score;
  /** Search score of the position after the move, from the OPPONENT's point of view. */
  afterFromOpponent: Score;
  /** The mover played the engine's first choice, so by definition nothing was lost. */
  playedBest: boolean;
}

export interface GradeResult {
  grade: Grade;
  /** Evaluation before and after, in pawns, from the mover's point of view. */
  evalBefore: number;
  evalAfter: number;
  /** evalAfter - evalBefore in pawns; negative means the move made things worse. */
  delta: number;
  /** The opponent can now force checkmate and could not before. */
  allowedMate: boolean;
  /** The mover had a short forced mate and no longer has one. */
  missedMate: boolean;
}

function gradeForLoss(lossCp: number): Grade {
  if (lossCp >= GRADE_THRESHOLDS_CP.blunder) return 'blunder';
  if (lossCp >= GRADE_THRESHOLDS_CP.mistake) return 'mistake';
  if (lossCp >= GRADE_THRESHOLDS_CP.inaccuracy) return 'inaccuracy';
  return 'good';
}

const RANK: Record<Grade, number> = { good: 0, inaccuracy: 1, mistake: 2, blunder: 3 };

export function gradeMove(input: GradeInput): GradeResult {
  const beforeCp = scoreToCp(input.before);
  const afterCp = input.playedBest ? beforeCp : -scoreToCp(input.afterFromOpponent);

  const after = input.afterFromOpponent;
  const stillMating = after.kind === 'mate' && after.value <= 0;
  const alreadyLost = beforeCp <= -CLEAR_CP;

  const allowedMate = !input.playedBest && after.kind === 'mate' && after.value > 0 && !alreadyLost;
  const missedMate =
    !input.playedBest &&
    input.before.kind === 'mate' &&
    input.before.value > 0 &&
    input.before.value <= MISSED_MATE_MAX_MOVES &&
    !stillMating;

  let lossCp = Math.max(0, beforeCp - afterCp);
  const bothWinning = beforeCp >= CLEAR_CP && afterCp >= CLEAR_CP;
  const bothLosing = beforeCp <= -CLEAR_CP && afterCp <= -CLEAR_CP;
  if (input.playedBest || bothWinning || bothLosing) lossCp = 0;

  let grade = gradeForLoss(lossCp);
  if (allowedMate) grade = 'blunder';
  // A missed mate is never "good", even when the position is still winning.
  if (missedMate && RANK[grade] < RANK.mistake) grade = 'mistake';

  return {
    grade,
    evalBefore: beforeCp / 100,
    evalAfter: afterCp / 100,
    delta: (afterCp - beforeCp) / 100,
    allowedMate,
    missedMate,
  };
}

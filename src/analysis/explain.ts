import type { Grade } from './grade';
import { detectAllowedMate, detectMissedMate } from './detectors/mate';
import { detectBadTrade, detectHangingPiece, detectMissedCapture } from './detectors/material';
import { detectDiscoveredAttack, detectFork, detectPin, detectSkewer } from './detectors/tactics';
import type { MoveAnalysis } from './types';
import type { Detector, DetectorContext, Reason } from './reasons';

/**
 * Most specific and most certain first. The first detector that fires names the reason; none firing
 * means we do not know, and the note says so by showing only the score and the better line.
 */
const DETECTORS: Detector[] = [
  detectAllowedMate, // also recognises the back-rank shape
  detectMissedMate,
  detectHangingPiece,
  detectBadTrade,
  detectDiscoveredAttack,
  detectSkewer,
  detectPin,
  detectFork,
  detectMissedCapture,
];

export function detectReason(ctx: DetectorContext): Reason | null {
  for (const detector of DETECTORS) {
    const reason = detector(ctx);
    if (reason) return reason;
  }
  return null;
}

/** The language-neutral record the UI turns into a note (see spec section 5). */
export interface ExplainData {
  grade: Grade;
  delta: number;
  reason: Reason['id'] | null;
  piece?: string;
  square?: string;
  threat?: string;
  best?: string;
}

export function toExplainData(analysis: MoveAnalysis): ExplainData {
  const { reason } = analysis;
  return {
    grade: analysis.grade,
    delta: analysis.delta,
    reason: reason?.id ?? null,
    piece: reason?.piece,
    square: reason?.square,
    threat: reason?.threat,
    best: analysis.playedBest ? undefined : (analysis.bestSan ?? undefined),
  };
}

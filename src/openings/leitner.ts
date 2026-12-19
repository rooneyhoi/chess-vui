import type { Color } from '../core/types';
import type { DrillRecord } from '../storage/types';

/** Days until a card is due again, by box (1 to 4). */
export const BOX_DAYS = [1, 2, 4, 8] as const;
export const MAX_BOX = BOX_DAYS.length;
/** A card counts as learned from this box on: three right answers in a row, or two after a slip. */
export const MASTERED_BOX = 3;

const DAY_MS = 24 * 3600 * 1000;

export interface CardIdentity {
  id: string;
  side: Color;
  family: string;
}

/**
 * The record after one try. Right: up one box (a card seen for the first time lands in box 1) and
 * due after that box's number of days. Wrong: back to box 1 and due at once, so it comes up again.
 */
export function review(
  old: DrillRecord | undefined,
  ok: boolean,
  card: CardIdentity,
  now: Date,
): DrillRecord {
  const box = ok ? (old ? Math.min(old.box + 1, MAX_BOX) : 1) : 1;
  const due = ok ? new Date(now.getTime() + (BOX_DAYS[box - 1] ?? 1) * DAY_MS) : now;
  return {
    id: card.id,
    side: card.side,
    family: card.family,
    right: (old?.right ?? 0) + (ok ? 1 : 0),
    wrong: (old?.wrong ?? 0) + (ok ? 0 : 1),
    last: now.toISOString(),
    box,
    due: due.toISOString(),
  };
}

export const isDue = (record: DrillRecord, now: Date): boolean => record.due <= now.toISOString();

export const isMastered = (record: DrillRecord | undefined): boolean =>
  record !== undefined && record.box >= MASTERED_BOX;

/**
 * Opponent strength presets.
 *
 * [Inference] These numbers are a first guess, not calibrated against real players or any rating
 * list. Tune them with people (spec section 11). Stockfish's `Skill Level` makes the engine play
 * weaker moves on purpose; `UCI_Elo` has a floor of 1320 in this build, so it is only used for the
 * top level.
 */
export interface EngineLevel {
  id: number;
  /** Stockfish "Skill Level", 0 (weakest) to 20. */
  skill: number;
  /** When set, uses UCI_LimitStrength + UCI_Elo instead of relying on Skill Level alone. */
  elo?: number;
  /** Search limits, to keep weak levels fast and shallow. */
  depth?: number;
  movetime?: number;
}

export const ENGINE_LEVELS: readonly EngineLevel[] = [
  { id: 1, skill: 0, depth: 1, movetime: 100 },
  { id: 2, skill: 3, depth: 3, movetime: 200 },
  { id: 3, skill: 6, depth: 5, movetime: 300 },
  { id: 4, skill: 9, depth: 8, movetime: 500 },
  { id: 5, skill: 13, depth: 10, movetime: 700 },
  { id: 6, skill: 20, elo: 1500, movetime: 1000 },
];

export const DEFAULT_LEVEL_ID = 3;

export function levelById(id: number): EngineLevel {
  return (
    ENGINE_LEVELS.find((l) => l.id === id) ?? (ENGINE_LEVELS[DEFAULT_LEVEL_ID - 1] as EngineLevel)
  );
}

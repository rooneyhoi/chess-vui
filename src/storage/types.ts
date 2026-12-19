import type { MoveAnalysis } from '../analysis/types';
import type { Color, GameResult } from '../core/types';

/** What the setup form last held, plus pointers the app needs at start-up (spec section 8). */
export interface Profile {
  id: 'me';
  /** Engine level id chosen in the setup form. */
  level: number;
  /** Colour chosen in the setup form; "random" is kept as such. */
  colorChoice: Color | 'random';
  /** The game to resume on page load, if any. */
  activeGameId: string | null;
  /** ISO time of the last JSON backup the user exported. */
  lastBackup: string | null;
}

export interface GameRecord {
  id: string;
  /** ISO time the game was started (or imported). */
  date: string;
  /** ISO time of the last change. */
  updatedAt: string;
  /** Moves, plus SetUp/FEN tags when the game did not start from the initial position. */
  pgn: string;
  playerColor: Color;
  engineLevel: number;
  /** "*" while the game is still being played. */
  result: GameResult;
  /** True when the game came from an imported PGN file. */
  imported: boolean;
}

/** One graded move. Language-neutral data only; text is built from it at render time. */
export interface MoveRecord {
  gameId: string;
  ply: number;
  analysis: MoveAnalysis;
}

/**
 * Progress on one opening drill card for one side (spec: the Review table sketched for v0.2 has the
 * same shape, so it can reuse this). Leitner boxes: 1, 2, 4 and 8 days.
 */
export interface DrillRecord {
  /** `<side>:<hash of the line>`, see `drillId` in openings/drill.ts. */
  id: string;
  side: Color;
  /** Opening family, to count progress per family. */
  family: string;
  right: number;
  wrong: number;
  /** ISO time of the last try. */
  last: string;
  /** 1 to 4. */
  box: number;
  /** ISO time from which the card is due again. */
  due: string;
}

export interface Snapshot {
  profile: Profile;
  games: GameRecord[];
  moves: MoveRecord[];
  drills: DrillRecord[];
}

/** The record that was tried last wins when a backup meets the progress already on the device. */
export function newerDrill(a: DrillRecord, b: DrillRecord): DrillRecord {
  return b.last > a.last ? b : a;
}

export const DEFAULT_PROFILE: Profile = {
  id: 'me',
  level: 3,
  colorChoice: 'white',
  activeGameId: null,
  lastBackup: null,
};

/** Storage behind one interface so a server (v0.4) can replace IndexedDB without touching the app. */
export interface Repository {
  getProfile(): Promise<Profile>;
  saveProfile(profile: Profile): Promise<void>;
  saveGame(game: GameRecord): Promise<void>;
  getGame(id: string): Promise<GameRecord | undefined>;
  /** Newest first. */
  listGames(): Promise<GameRecord[]>;
  deleteGame(id: string): Promise<void>;
  saveMove(move: MoveRecord): Promise<void>;
  /** In ply order. */
  getMoves(gameId: string): Promise<MoveRecord[]>;
  /** Drops the analyses of every ply greater than `ply` (after an undo). */
  deleteMovesAfter(gameId: string, ply: number): Promise<void>;
  /** Progress on drill cards. */
  getDrills(): Promise<DrillRecord[]>;
  saveDrill(record: DrillRecord): Promise<void>;
  /** Everything, for backups. */
  snapshot(): Promise<Snapshot>;
  /**
   * Adds or overwrites by id; never deletes. A game's moves are replaced by the incoming ones; a
   * drill record is replaced only when the incoming one was tried more recently.
   */
  merge(snapshot: Snapshot, options: { profile: boolean }): Promise<void>;
}

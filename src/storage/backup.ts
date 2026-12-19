import type { DrillRecord, Repository, Snapshot } from './types';

export const BACKUP_APP = 'chess-vui';
/** 1: profile and games. 2: adds `drills`. A version 1 file is still read. */
export const BACKUP_VERSION = 2;

/** Settings that live in localStorage (needed synchronously at start-up) but travel with a backup. */
export interface BackupSettings {
  language?: string;
  notation?: string;
  evalBar?: boolean;
  opening?: boolean;
}

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  settings: BackupSettings;
  profile: Snapshot['profile'];
  games: {
    game: Snapshot['games'][number];
    analyses: Snapshot['moves'][number]['analysis'][];
  }[];
  /** Progress on opening drills; absent in version 1 files. */
  drills?: DrillRecord[];
}

export class BackupError extends Error {
  constructor(
    readonly code: 'not_json' | 'wrong_app' | 'newer_version' | 'malformed',
    message: string,
  ) {
    super(message);
    this.name = 'BackupError';
  }
}

export async function createBackup(
  repo: Repository,
  settings: BackupSettings,
  now = new Date(),
): Promise<Backup> {
  const snapshot = await repo.snapshot();
  const byGame = new Map<string, Snapshot['moves']>();
  for (const move of snapshot.moves) {
    const list = byGame.get(move.gameId) ?? [];
    list.push(move);
    byGame.set(move.gameId, list);
  }
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    settings,
    profile: snapshot.profile,
    games: snapshot.games.map((game) => ({
      game,
      analyses: (byGame.get(game.id) ?? []).sort((a, b) => a.ply - b.ply).map((m) => m.analysis),
    })),
    drills: snapshot.drills,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Checks the shape of a backup file; throws `BackupError` with a code the UI can translate. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('not_json', 'The file is not JSON');
  }
  if (!isRecord(data) || data.app !== BACKUP_APP) {
    throw new BackupError('wrong_app', 'The file is not a Chess Vui backup');
  }
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
    throw new BackupError('newer_version', 'The backup was made by a newer version');
  }
  const { profile, games, settings } = data;
  if (!isRecord(profile) || !Array.isArray(games) || !isRecord(settings ?? {})) {
    throw new BackupError('malformed', 'The backup is missing data');
  }
  for (const entry of games) {
    const game = isRecord(entry) ? entry.game : undefined;
    const ok =
      isRecord(entry) &&
      Array.isArray(entry.analyses) &&
      isRecord(game) &&
      typeof game.id === 'string' &&
      typeof game.pgn === 'string' &&
      typeof game.date === 'string' &&
      (game.playerColor === 'white' || game.playerColor === 'black') &&
      entry.analyses.every((a) => isRecord(a) && typeof a.ply === 'number');
    if (!ok) throw new BackupError('malformed', 'A game in the backup is damaged');
  }
  if (data.drills !== undefined) {
    const ok =
      Array.isArray(data.drills) &&
      data.drills.every(
        (d) =>
          isRecord(d) &&
          typeof d.id === 'string' &&
          typeof d.family === 'string' &&
          (d.side === 'white' || d.side === 'black') &&
          typeof d.right === 'number' &&
          typeof d.wrong === 'number' &&
          typeof d.box === 'number' &&
          typeof d.last === 'string' &&
          typeof d.due === 'string',
      );
    if (!ok) throw new BackupError('malformed', 'The drill progress in the backup is damaged');
  }
  return data as unknown as Backup;
}

/** Adds the backup's games to the repository (same id = overwritten). Returns how many games it held. */
export async function restoreBackup(repo: Repository, backup: Backup): Promise<number> {
  const snapshot: Snapshot = {
    profile: backup.profile,
    games: backup.games.map((g) => g.game),
    moves: backup.games.flatMap((g) =>
      g.analyses.map((analysis) => ({ gameId: g.game.id, ply: analysis.ply, analysis })),
    ),
    drills: backup.drills ?? [],
  };
  // The profile's activeGameId and lastBackup describe this device, so keep the current profile.
  await repo.merge(snapshot, { profile: false });
  return backup.games.length;
}

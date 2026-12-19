import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { MoveAnalysis } from '../src/analysis/types';
import { BackupError, createBackup, parseBackup, restoreBackup } from '../src/storage/backup';
import { DB_VERSION, IdbRepository } from '../src/storage/idb';
import { MemoryRepository } from '../src/storage/memory';
import {
  DEFAULT_PROFILE,
  type DrillRecord,
  type GameRecord,
  type Repository,
} from '../src/storage/types';

function game(id: string, date: string): GameRecord {
  return {
    id,
    date,
    updatedAt: date,
    pgn: '1. e4 e5 *',
    playerColor: 'white',
    engineLevel: 2,
    result: '*',
    imported: false,
  };
}

function analysis(ply: number): MoveAnalysis {
  return {
    ply,
    color: 'white',
    played: 'e2e4',
    san: 'e4',
    bestMove: 'e2e4',
    bestSan: 'e4',
    bestLine: ['e4'],
    fenBefore: 'x',
    grade: 'good',
    evalBefore: 10,
    evalAfter: 12,
    delta: 0,
    allowedMate: false,
    missedMate: false,
    playedBest: true,
    reason: null,
  };
}

function drill(id: string, last: string, patch: Partial<DrillRecord> = {}): DrillRecord {
  return {
    id,
    side: 'white',
    family: "Queen's Gambit",
    right: 1,
    wrong: 0,
    last,
    box: 1,
    due: '2026-02-01T00:00:00.000Z',
    ...patch,
  };
}

let counter = 0;
const makers: [string, () => Promise<Repository>][] = [
  ['IndexedDB', () => IdbRepository.open(`test-${++counter}`)],
  ['memory', () => Promise.resolve(new MemoryRepository())],
];

describe.each(makers)('%s repository', (_name, make) => {
  let repo: Repository;
  beforeEach(async () => {
    repo = await make();
  });

  it('returns the default profile first and keeps changes', async () => {
    expect(await repo.getProfile()).toEqual(DEFAULT_PROFILE);
    await repo.saveProfile({ ...DEFAULT_PROFILE, level: 5, activeGameId: 'g1' });
    expect((await repo.getProfile()).activeGameId).toBe('g1');
  });

  it('stores games, newest first, and overwrites by id', async () => {
    await repo.saveGame(game('a', '2026-01-01T10:00:00Z'));
    await repo.saveGame(game('b', '2026-02-01T10:00:00Z'));
    await repo.saveGame({ ...game('a', '2026-01-01T10:00:00Z'), result: '1-0' });
    const list = await repo.listGames();
    expect(list.map((g) => g.id)).toEqual(['b', 'a']);
    expect((await repo.getGame('a'))?.result).toBe('1-0');
    expect(await repo.getGame('zzz')).toBeUndefined();
  });

  it('keeps moves per game in ply order and trims after an undo', async () => {
    for (const ply of [3, 1, 2]) await repo.saveMove({ gameId: 'a', ply, analysis: analysis(ply) });
    await repo.saveMove({ gameId: 'b', ply: 1, analysis: analysis(1) });
    expect((await repo.getMoves('a')).map((m) => m.ply)).toEqual([1, 2, 3]);
    await repo.deleteMovesAfter('a', 1);
    expect((await repo.getMoves('a')).map((m) => m.ply)).toEqual([1]);
    expect((await repo.getMoves('b')).length).toBe(1);
  });

  it('deleting a game deletes its moves only', async () => {
    await repo.saveGame(game('a', '2026-01-01T10:00:00Z'));
    await repo.saveMove({ gameId: 'a', ply: 1, analysis: analysis(1) });
    await repo.saveMove({ gameId: 'b', ply: 1, analysis: analysis(1) });
    await repo.deleteGame('a');
    expect(await repo.getGame('a')).toBeUndefined();
    expect(await repo.getMoves('a')).toEqual([]);
    expect((await repo.getMoves('b')).length).toBe(1);
  });

  it('round-trips through a backup into an empty repository', async () => {
    await repo.saveGame(game('a', '2026-01-01T10:00:00Z'));
    await repo.saveMove({ gameId: 'a', ply: 1, analysis: analysis(1) });
    const backup = await createBackup(repo, { language: 'de' }, new Date('2026-03-01T00:00:00Z'));
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.settings.language).toBe('de');
    expect(parsed.exportedAt).toBe('2026-03-01T00:00:00.000Z');

    const other = await make();
    expect(await restoreBackup(other, parsed)).toBe(1);
    expect((await other.getGame('a'))?.pgn).toBe('1. e4 e5 *');
    expect((await other.getMoves('a'))[0]?.analysis.san).toBe('e4');
  });

  it('stores drill progress by id and overwrites it', async () => {
    expect(await repo.getDrills()).toEqual([]);
    await repo.saveDrill(drill('white:a', '2026-01-01T00:00:00.000Z'));
    await repo.saveDrill(drill('black:a', '2026-01-01T00:00:00.000Z', { side: 'black' }));
    await repo.saveDrill(drill('white:a', '2026-01-02T00:00:00.000Z', { box: 2, right: 2 }));
    const all = (await repo.getDrills()).sort((a, b) => a.id.localeCompare(b.id));
    expect(all.map((d) => [d.id, d.box])).toEqual([
      ['black:a', 1],
      ['white:a', 2],
    ]);
  });

  it('carries drill progress through a backup, keeping the more recent try on a merge', async () => {
    await repo.saveDrill(drill('white:a', '2026-01-05T00:00:00.000Z', { box: 3 }));
    await repo.saveDrill(drill('white:b', '2026-01-01T00:00:00.000Z', { box: 1 }));
    const backup = await createBackup(repo, {});
    expect(parseBackup(JSON.stringify(backup)).drills).toHaveLength(2);

    const other = await make();
    await other.saveDrill(drill('white:a', '2026-01-09T00:00:00.000Z', { box: 4 })); // newer here
    await other.saveDrill(drill('white:b', '2025-12-01T00:00:00.000Z', { box: 4 })); // older here
    await restoreBackup(other, parseBackup(JSON.stringify(backup)));
    const byId = new Map((await other.getDrills()).map((d) => [d.id, d]));
    expect(byId.get('white:a')?.box).toBe(4);
    expect(byId.get('white:b')?.box).toBe(1);
  });

  it('restoring replaces a game of the same id and keeps other games', async () => {
    await repo.saveGame(game('a', '2026-01-01T10:00:00Z'));
    await repo.saveMove({ gameId: 'a', ply: 1, analysis: analysis(1) });
    await repo.saveMove({ gameId: 'a', ply: 2, analysis: analysis(2) });
    await repo.saveGame(game('keep', '2026-01-02T10:00:00Z'));
    const backup = await createBackup(repo, {});
    await repo.saveMove({ gameId: 'a', ply: 3, analysis: analysis(3) });
    await restoreBackup(repo, backup);
    expect((await repo.getMoves('a')).map((m) => m.ply)).toEqual([1, 2]);
    expect(await repo.getGame('keep')).toBeDefined();
  });
});

describe('database upgrade from version 1', () => {
  it('adds the drills store and leaves games and moves as they were', async () => {
    expect(DB_VERSION).toBe(2);
    const name = `upgrade-${++counter}`;
    // A database exactly as version 1 of the app made it.
    const old = await openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('profile', { keyPath: 'id' });
        db.createObjectStore('games', { keyPath: 'id' });
        db.createObjectStore('moves', { keyPath: ['gameId', 'ply'] }).createIndex(
          'byGame',
          'gameId',
        );
      },
    });
    await old.put('games', game('old', '2025-12-01T10:00:00Z'));
    await old.put('moves', { gameId: 'old', ply: 1, analysis: analysis(1) });
    await old.put('profile', { ...DEFAULT_PROFILE, level: 6, activeGameId: 'old' });
    old.close();

    const repo = await IdbRepository.open(name);
    expect((await repo.getGame('old'))?.pgn).toBe('1. e4 e5 *');
    expect((await repo.getMoves('old'))[0]?.analysis.san).toBe('e4');
    expect((await repo.getProfile()).level).toBe(6);
    expect(await repo.getDrills()).toEqual([]);
    await repo.saveDrill(drill('white:a', '2026-01-01T00:00:00.000Z'));
    expect(await repo.getDrills()).toHaveLength(1);
  });
});

describe('parseBackup', () => {
  it('still reads a version 1 file, which has no drills', () => {
    const v1 = JSON.stringify({
      app: 'chess-vui',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      settings: {},
      profile: { ...DEFAULT_PROFILE },
      games: [{ game: game('g', '2026-01-01T10:00:00Z'), analyses: [] }],
    });
    const parsed = parseBackup(v1);
    expect(parsed.drills).toBeUndefined();
    expect(parsed.games).toHaveLength(1);
  });

  it('rejects damaged drill progress', () => {
    const bad = JSON.stringify({
      app: 'chess-vui',
      version: 2,
      settings: {},
      profile: {},
      games: [],
      drills: [{ id: 5 }],
    });
    expect(() => parseBackup(bad)).toThrow(BackupError);
  });

  const code = (text: string): string | undefined => {
    try {
      parseBackup(text);
    } catch (error) {
      return error instanceof BackupError ? error.code : 'other';
    }
    return undefined;
  };

  it('rejects bad files with a code', () => {
    expect(code('nope')).toBe('not_json');
    expect(code('{"app":"other"}')).toBe('wrong_app');
    expect(code('{"app":"chess-vui","version":99}')).toBe('newer_version');
    expect(code('{"app":"chess-vui","version":1}')).toBe('malformed');
    expect(
      code(
        '{"app":"chess-vui","version":1,"profile":{},"games":[{"game":{"id":1},"analyses":[]}]}',
      ),
    ).toBe('malformed');
  });
});

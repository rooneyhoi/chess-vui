import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { MoveAnalysis } from '../src/analysis/types';
import { BackupError, createBackup, parseBackup, restoreBackup } from '../src/storage/backup';
import { IdbRepository } from '../src/storage/idb';
import { MemoryRepository } from '../src/storage/memory';
import { DEFAULT_PROFILE, type GameRecord, type Repository } from '../src/storage/types';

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

describe('parseBackup', () => {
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

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { MemoryRepository } from './memory';
import {
  DEFAULT_PROFILE,
  newerDrill,
  type DrillRecord,
  type GameRecord,
  type MoveRecord,
  type Profile,
  type Repository,
  type Snapshot,
} from './types';

interface ChessVuiDb extends DBSchema {
  profile: { key: string; value: Profile };
  games: { key: string; value: GameRecord };
  moves: { key: [string, number]; value: MoveRecord; indexes: { byGame: string } };
  drills: { key: string; value: DrillRecord };
}

export const DB_NAME = 'chess-vui';
/** 1: profile, games, moves. 2: adds `drills` (nothing existing is touched). */
export const DB_VERSION = 2;

export class IdbRepository implements Repository {
  private constructor(private readonly db: IDBPDatabase<ChessVuiDb>) {}

  static async open(name = DB_NAME): Promise<IdbRepository> {
    const db = await openDB<ChessVuiDb>(name, DB_VERSION, {
      upgrade(database, oldVersion) {
        if (oldVersion < 1) {
          database.createObjectStore('profile', { keyPath: 'id' });
          database.createObjectStore('games', { keyPath: 'id' });
          const moves = database.createObjectStore('moves', { keyPath: ['gameId', 'ply'] });
          moves.createIndex('byGame', 'gameId');
        }
        if (oldVersion < 2) database.createObjectStore('drills', { keyPath: 'id' });
      },
    });
    return new IdbRepository(db);
  }

  async getProfile(): Promise<Profile> {
    return { ...DEFAULT_PROFILE, ...(await this.db.get('profile', 'me')) };
  }

  async saveProfile(profile: Profile): Promise<void> {
    await this.db.put('profile', profile);
  }

  async saveGame(game: GameRecord): Promise<void> {
    await this.db.put('games', game);
  }

  getGame(id: string): Promise<GameRecord | undefined> {
    return this.db.get('games', id);
  }

  async listGames(): Promise<GameRecord[]> {
    const all = await this.db.getAll('games');
    return all.sort((a, b) => b.date.localeCompare(a.date));
  }

  async deleteGame(id: string): Promise<void> {
    const tx = this.db.transaction(['games', 'moves'], 'readwrite');
    await tx.objectStore('games').delete(id);
    const keys = await tx.objectStore('moves').index('byGame').getAllKeys(id);
    // The index returns primary keys when asked for keys.
    for (const key of keys) await tx.objectStore('moves').delete(key);
    await tx.done;
  }

  async saveMove(move: MoveRecord): Promise<void> {
    await this.db.put('moves', move);
  }

  async getMoves(gameId: string): Promise<MoveRecord[]> {
    const list = await this.db.getAllFromIndex('moves', 'byGame', gameId);
    return list.sort((a, b) => a.ply - b.ply);
  }

  async deleteMovesAfter(gameId: string, ply: number): Promise<void> {
    const tx = this.db.transaction('moves', 'readwrite');
    await tx.store.delete(IDBKeyRange.bound([gameId, ply + 1], [gameId, Number.MAX_SAFE_INTEGER]));
    await tx.done;
  }

  getDrills(): Promise<DrillRecord[]> {
    return this.db.getAll('drills');
  }

  async saveDrill(record: DrillRecord): Promise<void> {
    await this.db.put('drills', record);
  }

  async snapshot(): Promise<Snapshot> {
    return {
      profile: await this.getProfile(),
      games: await this.listGames(),
      moves: await this.db.getAll('moves'),
      drills: await this.getDrills(),
    };
  }

  async merge(snapshot: Snapshot, options: { profile: boolean }): Promise<void> {
    const tx = this.db.transaction(['profile', 'games', 'moves', 'drills'], 'readwrite');
    if (options.profile) await tx.objectStore('profile').put(snapshot.profile);
    for (const game of snapshot.games) {
      await tx.objectStore('games').put(game);
      const old = await tx.objectStore('moves').index('byGame').getAllKeys(game.id);
      for (const key of old) await tx.objectStore('moves').delete(key);
    }
    for (const move of snapshot.moves) await tx.objectStore('moves').put(move);
    for (const drill of snapshot.drills) {
      const old = await tx.objectStore('drills').get(drill.id);
      await tx.objectStore('drills').put(old ? newerDrill(old, drill) : drill);
    }
    await tx.done;
  }
}

/** The real repository, or an in-memory one when IndexedDB cannot be opened. */
export async function openRepository(): Promise<{ repo: Repository; persistent: boolean }> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is not available');
    return { repo: await IdbRepository.open(), persistent: true };
  } catch {
    return { repo: new MemoryRepository(), persistent: false };
  }
}

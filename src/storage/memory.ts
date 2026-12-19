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

/** Fallback when IndexedDB is unavailable (private mode, blocked storage): works, but is lost on reload. */
export class MemoryRepository implements Repository {
  private profile: Profile = { ...DEFAULT_PROFILE };
  private games = new Map<string, GameRecord>();
  private moves = new Map<string, MoveRecord>();
  private drills = new Map<string, DrillRecord>();

  private static key(gameId: string, ply: number): string {
    return `${gameId}#${ply}`;
  }

  getProfile(): Promise<Profile> {
    return Promise.resolve({ ...this.profile });
  }

  saveProfile(profile: Profile): Promise<void> {
    this.profile = { ...profile };
    return Promise.resolve();
  }

  saveGame(game: GameRecord): Promise<void> {
    this.games.set(game.id, structuredClone(game));
    return Promise.resolve();
  }

  getGame(id: string): Promise<GameRecord | undefined> {
    const game = this.games.get(id);
    return Promise.resolve(game ? structuredClone(game) : undefined);
  }

  listGames(): Promise<GameRecord[]> {
    const all = [...this.games.values()].map((g) => structuredClone(g));
    return Promise.resolve(all.sort((a, b) => b.date.localeCompare(a.date)));
  }

  deleteGame(id: string): Promise<void> {
    this.games.delete(id);
    for (const [key, move] of this.moves) if (move.gameId === id) this.moves.delete(key);
    return Promise.resolve();
  }

  saveMove(move: MoveRecord): Promise<void> {
    this.moves.set(MemoryRepository.key(move.gameId, move.ply), structuredClone(move));
    return Promise.resolve();
  }

  getMoves(gameId: string): Promise<MoveRecord[]> {
    const list = [...this.moves.values()].filter((m) => m.gameId === gameId);
    return Promise.resolve(list.sort((a, b) => a.ply - b.ply).map((m) => structuredClone(m)));
  }

  deleteMovesAfter(gameId: string, ply: number): Promise<void> {
    for (const [key, move] of this.moves) {
      if (move.gameId === gameId && move.ply > ply) this.moves.delete(key);
    }
    return Promise.resolve();
  }

  getDrills(): Promise<DrillRecord[]> {
    return Promise.resolve([...this.drills.values()].map((d) => ({ ...d })));
  }

  saveDrill(record: DrillRecord): Promise<void> {
    this.drills.set(record.id, { ...record });
    return Promise.resolve();
  }

  async snapshot(): Promise<Snapshot> {
    return {
      profile: await this.getProfile(),
      games: await this.listGames(),
      moves: [...this.moves.values()].map((m) => structuredClone(m)),
      drills: await this.getDrills(),
    };
  }

  async merge(snapshot: Snapshot, options: { profile: boolean }): Promise<void> {
    if (options.profile) this.profile = { ...snapshot.profile };
    const incoming = new Set(snapshot.games.map((g) => g.id));
    for (const game of snapshot.games) this.games.set(game.id, structuredClone(game));
    for (const [key, move] of this.moves) if (incoming.has(move.gameId)) this.moves.delete(key);
    for (const move of snapshot.moves) {
      this.moves.set(MemoryRepository.key(move.gameId, move.ply), structuredClone(move));
    }
    for (const drill of snapshot.drills) {
      const old = this.drills.get(drill.id);
      this.drills.set(drill.id, { ...(old ? newerDrill(old, drill) : drill) });
    }
  }
}

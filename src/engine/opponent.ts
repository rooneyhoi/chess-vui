import type { ChessGame } from '../core/game';
import type { PromotionPiece, Square } from '../core/types';
import { levelById, type EngineLevel } from './levels';
import { UciEngine, type EngineTransport } from './uci';

export interface OpponentMove {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

/** Parses "e2e4" / "e7e8q". Returns null for anything that is not a UCI move. */
export function parseUciMove(uci: string): OpponentMove | null {
  const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
  if (!match) return null;
  return {
    from: match[1] as Square,
    to: match[2] as Square,
    promotion: match[3] as PromotionPiece | undefined,
  };
}

/** The engine that plays against the user, at a deliberately reduced strength. */
export class Opponent {
  /** Tail of the work queue: options + search must not interleave between callers. */
  private chain: Promise<unknown> = Promise.resolve();

  private constructor(private readonly engine: UciEngine) {}

  static async create(transport: EngineTransport): Promise<Opponent> {
    return new Opponent(await UciEngine.start(transport));
  }

  /** Picks a move for the side to move. Resolves null if there is no legal move. */
  chooseMove(game: ChessGame, level: EngineLevel | number): Promise<OpponentMove | null> {
    const preset = typeof level === 'number' ? levelById(level) : level;
    // Snapshot now: the game may change before this job reaches the front of the queue.
    const position = { fen: game.startFen(), moves: game.uciHistory() };
    return this.exclusive(async () => {
      await this.engine.setOptions({
        'Skill Level': preset.skill,
        UCI_LimitStrength: preset.elo !== undefined,
        // The engine rejects values below its minimum, so always send something in range.
        UCI_Elo: preset.elo ?? 1320,
      });
      // Replaying from the game's own start lets the engine see repetitions too.
      const result = await this.engine.search(position, {
        depth: preset.depth,
        movetime: preset.movetime,
      });
      return result.bestMove ? parseUciMove(result.bestMove) : null;
    });
  }

  /** Ends the current search early. Its promise still resolves, so callers must ignore stale results. */
  cancel(): void {
    this.engine.stop();
  }

  /** Clears engine memory between games (waits for any running search to finish). */
  newGame(): Promise<void> {
    return this.exclusive(() => this.engine.newGame());
  }

  terminate(): void {
    this.engine.terminate();
  }

  private exclusive<T>(job: () => Promise<T>): Promise<T> {
    const result = this.chain.then(job, job);
    this.chain = result.catch(() => undefined);
    return result;
  }
}

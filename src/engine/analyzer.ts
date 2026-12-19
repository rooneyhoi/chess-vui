import { detectReason } from '../analysis/explain';
import { gradeMove } from '../analysis/grade';
import type { MoveAnalysis } from '../analysis/types';
import { ChessGame, uciLineToSan } from '../core/game';
import type { PlayedMove } from '../core/types';
import { UciEngine, type EngineTransport, type Score, type SearchLimits } from './uci';

/**
 * [Inference] Same budget for the "before" and "after" searches, so the two scores are comparable.
 * Whichever limit is hit first ends the search: depth on a fast desktop, time on a slow phone.
 */
/** How many moves of the opponent's answer are kept with an analysis. */
const REPLY_PLIES = 3;

export const ANALYSIS_LIMITS: SearchLimits = { depth: 14, movetime: 1500 };

export interface PositionEval {
  bestMove: string | null;
  /** From the point of view of the side to move. */
  score: Score;
  /** Best line, best move first, in UCI. */
  pv: string[];
  depth: number;
}

/** One of the best moves in a position, with its own score and line. */
export interface RankedMove {
  move: string;
  san: string;
  /** From the point of view of the side to move. */
  score: Score;
  pv: string[];
}

/** The request was superseded (new game, undo) before it finished. Not an error to report. */
export class CancelledError extends Error {
  constructor() {
    super('Analysis cancelled');
    this.name = 'CancelledError';
  }
}

/** Moves to a forced mate in the side-to-move's favour, or null. */
function mateDistance(score: Score): number | null {
  return score.kind === 'mate' && score.value > 0 ? score.value : null;
}

/** Two positions that differ only in move counters are the same position for evaluation. */
function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/**
 * Grades moves with a full-strength engine, in its own session separate from the opponent.
 * Results are cached by position, so a position analysed while the user was thinking is free when
 * their move arrives.
 */
export class Analyzer {
  private readonly cache = new Map<string, PositionEval>();
  private readonly inflight = new Map<string, Promise<PositionEval>>();
  private readonly topCache = new Map<string, RankedMove[]>();
  private readonly topInflight = new Map<string, Promise<RankedMove[]>>();
  private chain: Promise<unknown> = Promise.resolve();
  private epoch = 0;
  /** Number of engine searches actually run (cache hits do not count). */
  searchCount = 0;

  private constructor(
    private readonly engine: UciEngine,
    private readonly limits: SearchLimits,
  ) {}

  static async create(
    transport: EngineTransport,
    limits: SearchLimits = ANALYSIS_LIMITS,
  ): Promise<Analyzer> {
    const engine = await UciEngine.start(transport);
    await engine.setOptions({ 'Skill Level': 20, UCI_LimitStrength: false });
    return new Analyzer(engine, limits);
  }

  evaluate(fen: string): Promise<PositionEval> {
    const key = positionKey(fen);
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    const running = this.inflight.get(key);
    if (running) return running;

    const epoch = this.epoch;
    const job = this.exclusive(async () => {
      if (epoch !== this.epoch) throw new CancelledError();
      const result = await this.search(fen);
      // A search stopped by reset() returns early with a shallow result: never keep it.
      if (epoch !== this.epoch) throw new CancelledError();
      this.cache.set(key, result);
      return result;
    });
    this.inflight.set(key, job);
    const done = () => {
      if (this.inflight.get(key) === job) this.inflight.delete(key);
    };
    job.then(done, done);
    return job;
  }

  /**
   * The best `count` moves of a position, each with its own score and line (MultiPV). Used for the
   * last hint step, so it is only run when asked for. Cached like `evaluate`.
   */
  topMoves(fen: string, count = 3): Promise<RankedMove[]> {
    const key = `${positionKey(fen)}|${count}`;
    const cached = this.topCache.get(key);
    if (cached) return Promise.resolve(cached);
    const running = this.topInflight.get(key);
    if (running) return running;

    const epoch = this.epoch;
    const job = this.exclusive(async () => {
      if (epoch !== this.epoch) throw new CancelledError();
      const result = await this.searchTop(fen, count);
      if (epoch !== this.epoch) throw new CancelledError();
      this.topCache.set(key, result);
      return result;
    });
    this.topInflight.set(key, job);
    const done = () => {
      if (this.topInflight.get(key) === job) this.topInflight.delete(key);
    };
    job.then(done, done);
    return job;
  }

  /** Starts analysing a position in the background; errors and cancellation are ignored. */
  prefetch(fen: string): void {
    this.evaluate(fen).catch(() => undefined);
  }

  async analyzeMove(move: PlayedMove): Promise<MoveAnalysis> {
    const before = await this.evaluate(move.fenBefore);
    const played = `${move.from}${move.to}${move.promotion ?? ''}`;
    const playedBest = before.bestMove === played;
    // Playing the engine's choice loses nothing by definition, so skip the second search.
    const after = playedBest ? null : await this.evaluate(move.fenAfter);

    const result = gradeMove({
      before: before.score,
      afterFromOpponent: after?.score ?? before.score,
      playedBest,
    });
    const bestLine = uciLineToSan(move.fenBefore, before.pv, 6);
    const replyLine = after ? uciLineToSan(move.fenAfter, after.pv, REPLY_PLIES) : [];
    const reason =
      result.grade === 'good' || !after
        ? null
        : detectReason({
            mover: move.color,
            move,
            fenBefore: move.fenBefore,
            fenAfter: move.fenAfter,
            bestMove: before.bestMove,
            beforeMateIn: mateDistance(before.score),
            // `after` is scored for the opponent, so a positive mate is the opponent mating us.
            afterMateIn: mateDistance(after.score),
            replyPv: after.pv,
            allowedMate: result.allowedMate,
            missedMate: result.missedMate,
          });
    return {
      ply: move.ply,
      color: move.color,
      played,
      san: move.san,
      bestMove: before.bestMove,
      bestSan: bestLine[0] ?? null,
      bestLine,
      replyLine: replyLine.length > 0 ? replyLine : undefined,
      fenBefore: move.fenBefore,
      grade: result.grade,
      evalBefore: result.evalBefore,
      evalAfter: result.evalAfter,
      delta: result.delta,
      allowedMate: result.allowedMate,
      missedMate: result.missedMate,
      playedBest,
      reason,
    };
  }

  /** Clears the engine's memory (hash tables) so that results do not depend on earlier games. */
  newGame(): Promise<void> {
    return this.exclusive(() => this.engine.newGame());
  }

  /**
   * Drops everything queued and stops the running search. Cached results stay: they are still
   * valid for the same position in a later game.
   */
  reset(): void {
    this.epoch++;
    this.inflight.clear();
    this.topInflight.clear();
    this.engine.stop();
  }

  terminate(): void {
    this.epoch++;
    this.engine.terminate();
  }

  private async search(fen: string): Promise<PositionEval> {
    const game = new ChessGame(fen);
    const status = game.status();
    // Positions that are already over cannot be searched; give them their true value.
    if (status.over) {
      const score: Score =
        status.reason === 'checkmate' ? { kind: 'mate', value: 0 } : { kind: 'cp', value: 0 };
      return { bestMove: null, score, pv: [], depth: 0 };
    }
    this.searchCount++;
    const result = await this.engine.search({ fen }, this.limits);
    const top = result.info[0];
    if (!top || !result.bestMove) throw new Error('Engine returned no evaluation');
    return { bestMove: result.bestMove, score: top.score, pv: top.pv, depth: top.depth };
  }

  private async searchTop(fen: string, count: number): Promise<RankedMove[]> {
    if (new ChessGame(fen).status().over) return [];
    this.searchCount++;
    await this.engine.setOptions({ MultiPV: count });
    try {
      const result = await this.engine.search({ fen }, this.limits);
      return result.info.flatMap((info) => {
        const move = info.pv[0];
        const san = move ? uciLineToSan(fen, [move], 1)[0] : undefined;
        return move && san ? [{ move, san, score: info.score, pv: info.pv }] : [];
      });
    } finally {
      // Back to one line, or every later evaluation would be slower and differently scored.
      await this.engine.setOptions({ MultiPV: 1 });
    }
  }

  private exclusive<T>(job: () => Promise<T>): Promise<T> {
    const result = this.chain.then(job, job);
    this.chain = result.catch(() => undefined);
    return result;
  }
}

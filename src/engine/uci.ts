/** Minimal UCI client. It only knows the protocol, not how the engine is hosted. */

export interface EngineTransport {
  send(command: string): void;
  /** Called once per output line from the engine. */
  onLine(listener: (line: string) => void): void;
  /** Called when the engine cannot start or crashes. */
  onError(listener: (error: Error) => void): void;
  terminate(): void;
}

export type Score = { kind: 'cp'; value: number } | { kind: 'mate'; value: number };

export interface SearchInfo {
  depth: number;
  multipv: number;
  /** From the point of view of the side to move. */
  score: Score;
  /** Moves in UCI notation, e.g. "e2e4", "e7e8q". */
  pv: string[];
  nodes?: number;
  bound?: 'lower' | 'upper';
}

export interface SearchLimits {
  depth?: number;
  movetime?: number;
  nodes?: number;
}

export interface Position {
  /** Omit to start from the standard initial position. */
  fen?: string;
  /** Moves played from `fen` (or the initial position), in UCI notation. */
  moves?: string[];
}

export interface SearchResult {
  /** null when the side to move has no legal move. */
  bestMove: string | null;
  ponder: string | null;
  /** Deepest non-bound info per MultiPV line, ordered by multipv. */
  info: SearchInfo[];
}

export type OptionValue = string | number | boolean;

export function parseInfoLine(line: string): SearchInfo | null {
  if (!line.startsWith('info ') || line.startsWith('info string')) return null;
  const tokens = line.split(/\s+/);
  let depth: number | undefined;
  let multipv = 1;
  let score: Score | undefined;
  let bound: SearchInfo['bound'];
  let nodes: number | undefined;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    switch (tokens[i]) {
      case 'depth':
        depth = Number(tokens[++i]);
        break;
      case 'multipv':
        multipv = Number(tokens[++i]);
        break;
      case 'nodes':
        nodes = Number(tokens[++i]);
        break;
      case 'score': {
        const kind = tokens[++i];
        const value = Number(tokens[++i]);
        if ((kind === 'cp' || kind === 'mate') && Number.isFinite(value)) score = { kind, value };
        if (tokens[i + 1] === 'lowerbound') bound = 'lower';
        else if (tokens[i + 1] === 'upperbound') bound = 'upper';
        if (bound) i++;
        break;
      }
      case 'pv':
        pv = tokens.slice(i + 1);
        i = tokens.length;
        break;
    }
  }

  if (depth === undefined || !Number.isFinite(depth) || !score) return null;
  return { depth, multipv, score, pv, nodes, bound };
}

export function parseBestMove(
  line: string,
): { bestMove: string | null; ponder: string | null } | null {
  const match = /^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/.exec(line);
  if (!match) return null;
  const best = match[1] as string;
  return { bestMove: best === '(none)' || best === '0000' ? null : best, ponder: match[2] ?? null };
}

interface LineWaiter {
  test: (line: string) => boolean;
  resolve: (line: string) => void;
}

interface ActiveSearch {
  infos: Map<number, SearchInfo>;
  onInfo?: (info: SearchInfo) => void;
  resolve: (result: SearchResult) => void;
}

const HANDSHAKE_TIMEOUT_MS = 30_000;

export class UciEngine {
  private waiters: LineWaiter[] = [];
  private active: ActiveSearch | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private failure: Error | null = null;
  private failListeners: ((error: Error) => void)[] = [];

  private constructor(private readonly transport: EngineTransport) {
    transport.onLine((line) => this.handleLine(line.trim()));
    transport.onError((error) => this.fail(error));
  }

  /** Starts the engine and completes the UCI handshake. */
  static async start(transport: EngineTransport): Promise<UciEngine> {
    const engine = new UciEngine(transport);
    try {
      const handshake = (async () => {
        const ok = engine.waitFor((l) => l === 'uciok');
        transport.send('uci');
        await ok;
        await engine.isReady();
      })();
      await withTimeout(handshake, HANDSHAKE_TIMEOUT_MS, 'Engine did not start in time');
      return engine;
    } catch (error) {
      engine.terminate();
      throw error;
    }
  }

  async isReady(): Promise<void> {
    const ready = this.waitFor((l) => l === 'readyok');
    this.transport.send('isready');
    await ready;
  }

  async setOptions(options: Record<string, OptionValue>): Promise<void> {
    for (const [name, value] of Object.entries(options)) {
      this.transport.send(`setoption name ${name} value ${String(value)}`);
    }
    await this.isReady();
  }

  async newGame(): Promise<void> {
    this.transport.send('ucinewgame');
    await this.isReady();
  }

  /**
   * Runs one search. Searches are serialized, so a second call waits for the first.
   * Call `stop()` to end the current search early; it still resolves with the best move so far.
   */
  search(
    position: Position,
    limits: SearchLimits,
    onInfo?: (info: SearchInfo) => void,
  ): Promise<SearchResult> {
    const run = () => this.runSearch(position, limits, onInfo);
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  stop(): void {
    if (this.active) this.transport.send('stop');
  }

  terminate(): void {
    this.fail(new Error('Engine terminated'));
    this.transport.terminate();
  }

  private runSearch(
    position: Position,
    limits: SearchLimits,
    onInfo?: (info: SearchInfo) => void,
  ): Promise<SearchResult> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise<SearchResult>((resolve, reject) => {
      const off = this.onFail(reject);
      this.active = {
        infos: new Map(),
        onInfo,
        resolve: (result) => {
          off();
          resolve(result);
        },
      };

      const base = position.fen ? `fen ${position.fen}` : 'startpos';
      const moves = position.moves?.length ? ` moves ${position.moves.join(' ')}` : '';
      this.transport.send(`position ${base}${moves}`);

      const parts = ['go'];
      if (limits.depth !== undefined) parts.push('depth', String(limits.depth));
      if (limits.movetime !== undefined) parts.push('movetime', String(limits.movetime));
      if (limits.nodes !== undefined) parts.push('nodes', String(limits.nodes));
      if (parts.length === 1) parts.push('infinite');
      this.transport.send(parts.join(' '));
    });
  }

  private handleLine(line: string): void {
    const search = this.active;
    if (search) {
      const best = parseBestMove(line);
      if (best) {
        this.active = null;
        const info = [...search.infos.values()].sort((a, b) => a.multipv - b.multipv);
        search.resolve({ ...best, info });
        return;
      }
      const info = parseInfoLine(line);
      if (info) {
        if (!info.bound) search.infos.set(info.multipv, info);
        search.onInfo?.(info);
        return;
      }
    }
    const index = this.waiters.findIndex((w) => w.test(line));
    if (index >= 0) {
      const [waiter] = this.waiters.splice(index, 1);
      waiter?.resolve(line);
    }
  }

  private waitFor(test: (line: string) => boolean): Promise<string> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise<string>((resolve, reject) => {
      const off = this.onFail(reject);
      this.waiters.push({
        test,
        resolve: (line) => {
          off();
          resolve(line);
        },
      });
    });
  }

  private onFail(listener: (error: Error) => void): () => void {
    this.failListeners.push(listener);
    return () => {
      this.failListeners = this.failListeners.filter((l) => l !== listener);
    };
  }

  private fail(error: Error): void {
    if (this.failure) return;
    this.failure = error;
    this.active = null;
    this.waiters = [];
    const listeners = this.failListeners;
    this.failListeners = [];
    for (const listener of listeners) listener(error);
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

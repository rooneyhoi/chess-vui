// Evaluates every position of every drill card with Stockfish (once) and stores the scores in
// data/openings/evals.json, so that build-drills.mjs can tell which lines cost a side too much.
// Resumable: positions already in the file are skipped. Usage: node scripts/eval-openings.mjs [depth] [workers] [limit]
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { dataDir, leafLines, positionsOf, readLines } from './lib/opening-lines.mjs';

const depth = Number(process.argv[2] ?? 12);
const workers = Number(process.argv[3] ?? 8);
const limit = Number(process.argv[4] ?? Infinity);
const file = join(dataDir, 'evals.json');
const MATE_CP = 1000;

const store = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
if (store && store.depth !== depth) throw new Error(`evals.json was made at depth ${store.depth}`);
const scores = store?.scores ?? {};

const todo = new Set();
for (const line of leafLines(readLines())) {
  for (const key of positionsOf(line.moves, true)) if (!(key in scores)) todo.add(key);
}
const queue = [...todo].slice(0, limit);
console.log(
  `${Object.keys(scores).length} known, ${queue.length} to do, depth ${depth}, ${workers} engines`,
);

const enginePath = createRequire(import.meta.url)('stockfish').findEngine('lite-single');

function startEngine() {
  const child = spawn(process.execPath, [enginePath], { stdio: ['pipe', 'pipe', 'ignore'] });
  const rl = createInterface({ input: child.stdout });
  let waiter = null;
  rl.on('line', (line) => waiter?.(line));
  const send = (cmd) => child.stdin.write(`${cmd}\n`);
  const until = (predicate) =>
    new Promise((resolve) => {
      waiter = (line) => {
        const value = predicate(line);
        if (value !== undefined) {
          waiter = null;
          resolve(value);
        }
      };
    });
  return {
    async init() {
      send('uci');
      await until((l) => (l === 'uciok' ? true : undefined));
      send('setoption name Threads value 1');
      send('setoption name Hash value 16');
      send('isready');
      await until((l) => (l === 'readyok' ? true : undefined));
    },
    async score(position) {
      send(`position fen ${position} 0 1`);
      let last = null;
      send(`go depth ${depth}`);
      await until((l) => {
        const m = /score (cp|mate) (-?\d+)/.exec(l);
        if (m && l.startsWith('info') && !/lowerbound|upperbound/.test(l)) {
          last =
            m[1] === 'cp'
              ? Number(m[2])
              : Math.sign(Number(m[2])) * (MATE_CP - Math.abs(Number(m[2])));
        }
        return l.startsWith('bestmove') ? true : undefined;
      });
      return last;
    },
    stop: () => child.kill(),
  };
}

let done = 0;
const started = Date.now();
function save() {
  writeFileSync(file, JSON.stringify({ depth, engine: 'stockfish-19-lite-single', scores }) + '\n');
}
await Promise.all(
  Array.from({ length: workers }, async () => {
    const engine = startEngine();
    await engine.init();
    for (;;) {
      const key = queue.pop();
      if (key === undefined) break;
      const cp = await engine.score(key);
      scores[key] = cp ?? 0;
      done++;
      if (done % 500 === 0) {
        save();
        const rate = done / ((Date.now() - started) / 1000);
        console.log(`${done}/${todo.size} (${rate.toFixed(1)}/s)`);
      }
    }
    engine.stop();
  }),
);
save();
console.log(`finished ${done} positions in ${Math.round((Date.now() - started) / 1000)} s`);

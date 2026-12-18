import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import type { EngineTransport } from '../../src/engine/uci';

/** Runs the real Stockfish.js lite engine as a child process, speaking UCI over stdin/stdout. */
export function createNodeTransport(): EngineTransport {
  const require = createRequire(import.meta.url);
  const enginePath: string = require('stockfish').findEngine('lite-single');
  const child = spawn(process.execPath, [enginePath], { stdio: ['pipe', 'pipe', 'ignore'] });

  let lineListener: (line: string) => void = () => {};
  let errorListener: (error: Error) => void = () => {};

  createInterface({ input: child.stdout }).on('line', (line) => lineListener(line));
  child.on('error', (error) => errorListener(error));

  return {
    send: (command) => child.stdin.write(`${command}\n`),
    onLine: (listener) => {
      lineListener = listener;
    },
    onError: (listener) => {
      errorListener = listener;
    },
    terminate: () => child.kill(),
  };
}

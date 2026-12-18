import type { EngineTransport } from './uci';

/** Must match the files copied by scripts/copy-engine.mjs into public/stockfish/. */
export const ENGINE_FILES = {
  script: 'stockfish-19-lite-single.js',
  wasm: 'stockfish-19-lite-single.wasm',
} as const;

export interface EngineLoadProgress {
  loaded: number;
  total: number;
}

/**
 * Runs Stockfish.js (lite, single-threaded) in a dedicated Web Worker.
 * Each call creates an independent engine, so the opponent and the analyzer never share state.
 */
export function createWorkerTransport(
  onProgress?: (progress: EngineLoadProgress) => void,
): EngineTransport {
  const base = new URL(`${import.meta.env.BASE_URL}stockfish/`, document.baseURI);
  const script = new URL(ENGINE_FILES.script, base);
  const wasm = new URL(ENGINE_FILES.wasm, base);
  // Stockfish.js reads the .wasm location from the worker URL hash, so this works whatever the
  // deploy path is.
  script.hash = encodeURIComponent(wasm.href);

  let lineListener: (line: string) => void = () => {};
  let errorListener: (error: Error) => void = () => {};

  const worker = new Worker(script);
  worker.addEventListener('message', (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (typeof data === 'string') {
      // The engine may batch several lines into one message.
      for (const line of data.split('\n')) if (line) lineListener(line);
    } else if (data && typeof data === 'object' && 'loaded' in data && 'total' in data) {
      const { loaded, total } = data as EngineLoadProgress;
      onProgress?.({ loaded, total });
    }
  });
  worker.addEventListener('error', (event) => {
    errorListener(new Error(event.message || 'Engine worker failed to load'));
  });

  return {
    send: (command) => worker.postMessage(command),
    onLine: (listener) => {
      lineListener = listener;
    },
    onError: (listener) => {
      errorListener = listener;
    },
    terminate: () => worker.terminate(),
  };
}

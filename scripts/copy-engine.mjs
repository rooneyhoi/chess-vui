// Copies the Stockfish.js "lite, single-threaded" build into public/stockfish/ so Vite serves it
// as-is (the engine runs as a classic Web Worker and loads its .wasm from next to it).
// The copy is not committed; this runs on postinstall, predev and prebuild.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'node_modules', 'stockfish');
const target = join(root, 'public', 'stockfish');

// Must match ENGINE_FILES in src/engine/transport.ts.
const files = [
  ['bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
  // Stockfish.js is GPL-3.0: ship its license text next to the binaries.
  ['Copying.txt', 'LICENSE-stockfish.txt'],
];

if (!existsSync(source)) {
  console.error('copy-engine: node_modules/stockfish not found. Run "npm install" first.');
  process.exit(1);
}

mkdirSync(target, { recursive: true });
for (const [from, to] of files) {
  const src = join(source, from);
  if (!existsSync(src)) {
    console.error(`copy-engine: missing ${from} in the stockfish package (version changed?).`);
    process.exit(1);
  }
  copyFileSync(src, join(target, to));
}
console.log(`copy-engine: copied ${files.length} files to public/stockfish/`);

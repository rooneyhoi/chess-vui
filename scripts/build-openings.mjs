// Replays every line of data/openings/*.tsv and writes src/openings/openings.json:
//   { "<EPD: first four FEN fields>": [eco, name, plies] }
// Keyed by position, not by move list, so a transposition into a named opening is still recognised.
// When two lines reach the same position the more specific one (more plies) wins; on a tie the first.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'data', 'openings');
const out = join(root, 'src', 'openings', 'openings.json');

const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');

const db = {};
let lines = 0;
let collisions = 0;
for (const file of readdirSync(dir)
  .filter((f) => f.endsWith('.tsv'))
  .sort()) {
  const rows = readFileSync(join(dir, file), 'utf8').split(/\r?\n/).filter(Boolean).slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    if (!eco || !name || !pgn) throw new Error(`${file}: bad line "${row}"`);
    const chess = new Chess();
    const sans = pgn.replace(/\d+\./g, ' ').split(/\s+/).filter(Boolean);
    for (const san of sans) chess.move(san); // throws on an illegal line: fail the build, not the app
    const key = epd(chess.fen());
    const entry = [eco, name, sans.length];
    const old = db[key];
    if (old) {
      collisions++;
      if (old[2] >= entry[2]) continue;
    }
    db[key] = entry;
    lines++;
  }
}
const keys = Object.keys(db).sort();
const sorted = Object.fromEntries(keys.map((k) => [k, db[k]]));
writeFileSync(out, JSON.stringify(sorted) + '\n');
console.log(
  `openings: ${lines} lines read, ${keys.length} positions, ${collisions} shared positions -> ${out}`,
);

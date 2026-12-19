// Builds src/openings/drills.json: the drill cards (lines no other line continues), grouped by
// family, with what Stockfish thought of each side's moves (from data/openings/evals.json, made by
// eval-openings.mjs). The app decides from these numbers which cards to offer.
//   { depth, families: { "<family>": [[eco, name, "san san ...", lossWhite, lossBlack, endWhite]] } }
// Scores are clamped so that a position that is already won or lost does not count as a loss.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  dataDir,
  familyOf,
  leafLines,
  positionsOf,
  readLines,
  root,
} from './lib/opening-lines.mjs';

const CLAMP = 500;
const clamp = (cp) => Math.max(-CLAMP, Math.min(CLAMP, cp));

const evals = JSON.parse(readFileSync(join(dataDir, 'evals.json'), 'utf8'));
const score = (key) => {
  const cp = evals.scores[key];
  if (cp === undefined) throw new Error(`no evaluation for ${key}: run eval-openings.mjs`);
  return clamp(cp);
};

const families = {};
let cards = 0;
for (const line of leafLines(readLines())) {
  const keys = positionsOf(line.moves, true); // keys[i] = position before half-move i
  const worst = [0, 0]; // [white, black] largest loss in centipawns
  for (let i = 0; i < line.moves.length; i++) {
    // Side to move at keys[i] sees score(keys[i]); after its move the opponent sees score(keys[i+1]).
    const loss = Math.max(0, score(keys[i]) + score(keys[i + 1]));
    worst[i % 2] = Math.max(worst[i % 2], loss);
  }
  const last = line.moves.length;
  // Evaluations are from the side to move: after an odd number of half-moves that is Black.
  const endWhite = last % 2 === 0 ? score(keys[last]) : -score(keys[last]);
  (families[familyOf(line.name)] ??= []).push([
    line.eco,
    line.name,
    line.moves.join(' '),
    worst[0],
    worst[1],
    endWhite,
  ]);
  cards++;
}
const sorted = Object.fromEntries(
  Object.keys(families)
    .sort()
    .map((k) => [k, families[k]]),
);
const out = join(root, 'src', 'openings', 'drills.json');
writeFileSync(out, JSON.stringify({ depth: evals.depth, families: sorted }) + '\n');
console.log(`${cards} cards in ${Object.keys(sorted).length} families -> ${out}`);

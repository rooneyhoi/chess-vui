// Shared by the opening scripts: reads data/openings/*.tsv and works out the drill cards.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const dataDir = join(root, 'data', 'openings');

export const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');

/** Every line of the TSV files: { eco, name, moves: [SAN...] }. */
export function readLines() {
  const lines = [];
  for (const file of readdirSync(dataDir)
    .filter((f) => f.endsWith('.tsv'))
    .sort()) {
    const rows = readFileSync(join(dataDir, file), 'utf8').split(/\r?\n/).filter(Boolean).slice(1);
    for (const row of rows) {
      const [eco, name, pgn] = row.split('\t');
      if (!eco || !name || !pgn) throw new Error(`${file}: bad line "${row}"`);
      lines.push({ eco, name, moves: pgn.replace(/\d+\./g, ' ').split(/\s+/).filter(Boolean) });
    }
  }
  return lines;
}

/**
 * The family a drill belongs to: the name before the colon, without ", with ..." and without a
 * trailing Accepted/Declined, so that "Queen's Gambit Declined" and "... Accepted" are one family.
 */
export function familyOf(name) {
  return name
    .split(': ')[0]
    .replace(/, .*$/, '')
    .replace(/ (Accepted|Declined)$/, '');
}

/** Minimum length of a card, in half-moves: shorter ones teach nothing. */
export const MIN_CARD_PLIES = 4;

/** Lines that no other line continues: the cards. */
export function leafLines(lines) {
  const prefixes = new Set();
  for (const line of lines) {
    for (let i = 1; i < line.moves.length; i++) prefixes.add(line.moves.slice(0, i).join(' '));
  }
  return lines.filter((l) => l.moves.length >= MIN_CARD_PLIES && !prefixes.has(l.moves.join(' ')));
}

/**
 * EPD of every position of a line, after each half-move (index 0 = after the first move); with
 * `withStart` the start position comes first, so that index i is the position before move i.
 */
export function positionsOf(moves, withStart = false) {
  const chess = new Chess();
  const keys = withStart ? [epd(chess.fen())] : [];
  for (const san of moves) {
    chess.move(san);
    keys.push(epd(chess.fen()));
  }
  return keys;
}

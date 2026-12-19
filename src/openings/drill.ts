import type { Color } from '../core/types';
import { isDue, type CardIdentity } from './leitner';
import type { DrillRecord } from '../storage/types';

/** One line of opening theory to learn: a line that no other named line continues. */
export interface DrillCard {
  /** Same for both sides; `drillId` adds the side. */
  key: string;
  family: string;
  eco: string;
  /** English name from the database; translate with `openingName`. */
  name: string;
  /** SAN moves from the standard start position. */
  moves: string[];
  /** The largest centipawn loss of a move by White / by Black in this line (Stockfish, offline). */
  lossWhite: number;
  lossBlack: number;
  /** Evaluation of the last position from White's point of view, centipawns. */
  endWhite: number;
}

export interface DrillData {
  depth: number;
  cards: DrillCard[];
  families: string[];
}

type RawData = {
  depth: number;
  families: Record<string, [string, string, string, number, number, number][]>;
};

/** 53-bit string hash (cyrb53): short, stable ids for lines. */
export function hashLine(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export const drillId = (side: Color, key: string): string => `${side}:${key}`;

export function parseDrillData(raw: RawData): DrillData {
  const cards: DrillCard[] = [];
  for (const [family, rows] of Object.entries(raw.families)) {
    for (const [eco, name, moves, lossWhite, lossBlack, endWhite] of rows) {
      cards.push({
        key: hashLine(moves),
        family,
        eco,
        name,
        moves: moves.split(' '),
        lossWhite,
        lossBlack,
        endWhite,
      });
    }
  }
  return { depth: raw.depth, cards, families: Object.keys(raw.families) };
}

let loading: Promise<DrillData> | null = null;

/** Loads the drill cards once, when the drill dialog first opens (own chunk). */
export function loadDrills(): Promise<DrillData> {
  loading ??= import('./drills.json').then((m) => parseDrillData(m.default as unknown as RawData));
  return loading;
}

/**
 * Engine filter (computed offline, see scripts/eval-openings.mjs). A line is offered to a side only
 * when none of that side's book moves gives away more than `MAX_LOSS_CP` against the engine's best
 * (more for gambits, which give something on purpose) and the side is not clearly worse at the end.
 * [Inference] Starting values, tuned on the Queen's and King's Gambit; adjust with real players.
 */
export const MAX_LOSS_CP = 60;
export const MAX_LOSS_GAMBIT_CP = 130;
export const MIN_END_CP = -90;
export const MIN_END_GAMBIT_CP = -130;

export function isEligible(card: DrillCard, side: Color): boolean {
  const gambit = /gambit/i.test(card.name);
  const loss = side === 'white' ? card.lossWhite : card.lossBlack;
  const end = side === 'white' ? card.endWhite : -card.endWhite;
  return (
    loss <= (gambit ? MAX_LOSS_GAMBIT_CP : MAX_LOSS_CP) &&
    end >= (gambit ? MIN_END_GAMBIT_CP : MIN_END_CP)
  );
}

export const cardsFor = (data: DrillData, family: string, side: Color): DrillCard[] =>
  data.cards.filter((c) => c.family === family && isEligible(c, side));

export const identity = (card: DrillCard, side: Color): CardIdentity => ({
  id: drillId(side, card.key),
  side,
  family: card.family,
});

/** Nothing right or wrong is recorded for a card until a run ends or a mistake is made. */
export interface Outcome {
  card: DrillCard;
  ok: boolean;
}

export type LearnerResult =
  | {
      kind: 'ok';
      /** The book has other moves here too. */ others: boolean;
      done: DrillCard | null;
    }
  | { kind: 'wrong'; /** What the book plays here, SAN. */ book: string[]; target: DrillCard };

const WEIGHT_DUE = 6;
const WEIGHT_NEW = 3;
const WEIGHT_KNOWN = 1;

/**
 * One drill: the opponent plays along a line of the book, the learner has to find the book move
 * each time. The tree is the set of cards that start with the moves so far; every card move at
 * the learner's turn is accepted, the opponent follows a card picked by how much it needs practice
 * (due first, then new, then the rest). No board and no screen in here.
 */
export class DrillSession {
  private path: string[] = [];
  private candidates: DrillCard[];
  private target: DrillCard;
  private failed = new Set<string>();
  private runFailed = false;
  private pending: Outcome[] = [];

  constructor(
    private readonly cards: readonly DrillCard[],
    readonly side: Color,
    private readonly records: ReadonlyMap<string, DrillRecord>,
    private readonly now: Date,
    private readonly random: () => number = Math.random,
  ) {
    if (cards.length === 0) throw new Error('A drill needs at least one card');
    this.candidates = [...cards];
    this.target = this.pick();
  }

  /** The moves played so far in this run, SAN. */
  moves(): readonly string[] {
    return this.path;
  }

  get card(): DrillCard {
    return this.target;
  }

  /** No mistake, answer shown or wrong move so far in this run. */
  get clean(): boolean {
    return !this.runFailed;
  }

  turn(): Color {
    return this.path.length % 2 === 0 ? 'white' : 'black';
  }

  learnerToMove(): boolean {
    return !this.finished() && this.turn() === this.side;
  }

  /** The card the run has reached the end of, or null while there is more book. */
  finished(): DrillCard | null {
    return this.candidates.find((c) => c.moves.length === this.path.length) ?? null;
  }

  /** The distinct book moves from here, SAN. */
  book(): string[] {
    return [
      ...new Set(
        this.candidates
          .filter((c) => c.moves.length > this.path.length)
          .map((c) => c.moves[this.path.length] as string),
      ),
    ];
  }

  /** The move the current line has next (what a hint or an answer shows). */
  expected(): string | null {
    return this.target.moves[this.path.length] ?? null;
  }

  private priority(card: DrillCard): number {
    const record = this.records.get(drillId(this.side, card.key));
    if (!record) return WEIGHT_NEW;
    return isDue(record, this.now) ? WEIGHT_DUE : WEIGHT_KNOWN;
  }

  private pick(): DrillCard {
    const pool = this.candidates;
    const total = pool.reduce((sum, c) => sum + this.priority(c), 0);
    let roll = this.random() * total;
    for (const card of pool) {
      roll -= this.priority(card);
      if (roll < 0) return card;
    }
    return pool[pool.length - 1] as DrillCard;
  }

  private advance(san: string): void {
    this.path.push(san);
    this.candidates = this.candidates.filter((c) => c.moves[this.path.length - 1] === san);
    if (!this.candidates.includes(this.target)) this.target = this.pick();
    const done = this.finished();
    if (done && !this.runFailed) this.pending.push({ card: done, ok: true });
  }

  /** The opponent's move: the next move of the line being followed. Null when it is not its turn. */
  opponentMove(): string | null {
    if (this.finished() || this.turn() === this.side) return null;
    const san = this.expected();
    if (san === null) return null;
    this.advance(san);
    return san;
  }

  private fail(): void {
    this.runFailed = true;
    if (!this.failed.has(this.target.key)) {
      this.failed.add(this.target.key);
      this.pending.push({ card: this.target, ok: false });
    }
  }

  /** The learner played `san`. A move that is not in the book is a mistake and changes nothing. */
  learnerMove(san: string): LearnerResult {
    const book = this.book();
    if (this.finished() || this.turn() !== this.side || !book.includes(san)) {
      this.fail();
      return { kind: 'wrong', book, target: this.target };
    }
    this.advance(san);
    return { kind: 'ok', others: book.length > 1, done: this.finished() };
  }

  /** Plays the book move for the learner (counts as a mistake). Null when there is none to play. */
  showAnswer(): string | null {
    const san = this.expected();
    if (san === null || this.turn() !== this.side || this.finished()) return null;
    this.fail();
    this.advance(san);
    return san;
  }

  /** What has to be written down since the last call. */
  drain(): Outcome[] {
    const out = this.pending;
    this.pending = [];
    return out;
  }

  /** A new run on the same cards: start over from the first move. */
  restart(): void {
    this.path = [];
    this.candidates = [...this.cards];
    this.failed.clear();
    this.runFailed = false;
    this.target = this.pick();
  }
}

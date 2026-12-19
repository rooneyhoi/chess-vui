import { describe, expect, it } from 'vitest';
import {
  DrillSession,
  cardsFor,
  drillId,
  hashLine,
  isEligible,
  loadDrills,
  type DrillCard,
} from '../src/openings/drill';
import { MASTERED_BOX, isDue, isMastered, review } from '../src/openings/leitner';
import type { DrillRecord } from '../src/storage/types';

function card(moves: string, patch: Partial<DrillCard> = {}): DrillCard {
  return {
    key: hashLine(moves),
    family: 'Test',
    eco: 'A00',
    name: `Test: ${moves}`,
    moves: moves.split(' '),
    lossWhite: 0,
    lossBlack: 0,
    endWhite: 0,
    ...patch,
  };
}

const NOW = new Date('2026-12-19T10:00:00Z');
const DAY = 24 * 3600 * 1000;

describe('Leitner boxes', () => {
  const who = { id: 'white:x', side: 'white' as const, family: 'Test' };

  it('a first right answer lands in box 1, due in a day', () => {
    const r = review(undefined, true, who, NOW);
    expect(r).toMatchObject({ box: 1, right: 1, wrong: 0, last: NOW.toISOString() });
    expect(new Date(r.due).getTime() - NOW.getTime()).toBe(DAY);
  });

  it('climbs one box per right answer: 1, 2, 4, then 8 days, and stops there', () => {
    let r: DrillRecord | undefined;
    const gaps: number[] = [];
    for (let i = 0; i < 6; i++) {
      r = review(r, true, who, NOW);
      gaps.push((new Date(r.due).getTime() - NOW.getTime()) / DAY);
    }
    expect(gaps).toEqual([1, 2, 4, 8, 8, 8]);
  });

  it('a wrong answer drops to box 1 and the card is due at once', () => {
    let r = review(undefined, true, who, NOW);
    r = review(r, true, who, NOW);
    r = review(r, true, who, NOW);
    expect(isMastered(r)).toBe(true);
    const slipped = review(r, false, who, NOW);
    expect(slipped).toMatchObject({ box: 1, right: 3, wrong: 1 });
    expect(isDue(slipped, NOW)).toBe(true);
    expect(isMastered(slipped)).toBe(false);
  });

  it('counts a card as learned from box 3', () => {
    expect(MASTERED_BOX).toBe(3);
    expect(isMastered(undefined)).toBe(false);
  });

  it('is due only once its time has come', () => {
    const r = review(undefined, true, who, NOW);
    expect(isDue(r, NOW)).toBe(false);
    expect(isDue(r, new Date(NOW.getTime() + DAY))).toBe(true);
  });
});

describe('DrillSession', () => {
  const cards = [
    card('e4 e5 Nf3 Nc6 Bb5'),
    card('e4 e5 Nf3 Nc6 Bc4'),
    card('e4 e5 Nf3 Nf6'),
    card('e4 c5 Nf3 d6'),
  ];
  const none = new Map<string, DrillRecord>();
  const make = (side: 'white' | 'black', random = () => 0) =>
    new DrillSession(cards, side, none, NOW, random);

  it('as White, the learner moves first and every book move is accepted', () => {
    const s = make('white');
    expect(s.learnerToMove()).toBe(true);
    expect(s.book()).toEqual(['e4']);
    expect(s.learnerMove('e4')).toMatchObject({ kind: 'ok', others: false, done: null });
    expect(s.learnerToMove()).toBe(false);
  });

  it('as Black, the opponent plays first and follows a card', () => {
    const s = make('black');
    expect(s.learnerToMove()).toBe(false);
    expect(s.opponentMove()).toBe('e4');
    expect(s.learnerToMove()).toBe(true);
    // The book has two answers; both are accepted.
    expect(s.book().sort()).toEqual(['c5', 'e5']);
    expect(s.learnerMove('c5')).toMatchObject({ kind: 'ok', others: true });
  });

  it('tells the learner when the book has other moves here', () => {
    const s = make('white');
    s.learnerMove('e4');
    s.opponentMove();
    const r = s.learnerMove('Nf3');
    expect(r).toMatchObject({ kind: 'ok', others: false });
    s.opponentMove();
    expect(s.book().sort()).toEqual(['Bb5', 'Bc4']);
  });

  it('a move outside the book is wrong, changes nothing, and is recorded once per card', () => {
    const s = make('white');
    expect(s.learnerMove('d4')).toMatchObject({ kind: 'wrong', book: ['e4'] });
    expect(s.learnerMove('a3')).toMatchObject({ kind: 'wrong' });
    expect(s.moves()).toEqual([]);
    const outcomes = s.drain();
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({ ok: false });
    expect(s.drain()).toEqual([]);
    expect(s.clean).toBe(false);
  });

  it('a clean run to the end of a card records it as right', () => {
    const s = make('white', () => 0);
    const target = s.card;
    let done = null as DrillCard | null;
    while (!done) {
      if (s.learnerToMove()) {
        const r = s.learnerMove(s.expected() as string);
        if (r.kind === 'ok') done = r.done;
      } else if (s.opponentMove() === null) break;
      else done = s.finished();
    }
    expect(done?.key).toBe(target.key);
    expect(s.drain()).toEqual([{ card: target, ok: true }]);
    expect(s.clean).toBe(true);
  });

  it('a run with a mistake does not credit the card it ends on', () => {
    const s = make('white', () => 0);
    s.learnerMove('h4'); // wrong
    s.drain();
    while (!s.finished()) {
      if (s.learnerToMove()) s.learnerMove(s.expected() as string);
      else s.opponentMove();
    }
    expect(s.drain()).toEqual([]);
  });

  it('showing the answer plays the book move and counts as a mistake', () => {
    const s = make('white');
    expect(s.showAnswer()).toBe('e4');
    expect(s.moves()).toEqual(['e4']);
    expect(s.drain()).toHaveLength(1);
    expect(s.showAnswer()).toBeNull(); // not the learner's turn
  });

  it('follows the learner when they choose another book branch', () => {
    const s = make('black', () => 0);
    s.opponentMove();
    s.learnerMove('c5'); // the card the opponent was following had e5
    expect(s.card.moves[1]).toBe('c5');
    expect(s.opponentMove()).toBe('Nf3');
  });

  it('prefers cards that are due, then new ones, over cards already known', () => {
    const known: DrillRecord = {
      id: drillId('white', cards[0]!.key),
      side: 'white',
      family: 'Test',
      right: 3,
      wrong: 0,
      last: NOW.toISOString(),
      box: 3,
      due: new Date(NOW.getTime() + 4 * DAY).toISOString(),
    };
    const dueCard: DrillRecord = {
      ...known,
      id: drillId('white', cards[3]!.key),
      due: new Date(NOW.getTime() - DAY).toISOString(),
    };
    const records = new Map([known, dueCard].map((r) => [r.id, r]));
    let picks = new Map<string, number>();
    for (let i = 0; i < 400; i++) {
      // Spread rolls evenly over [0, 1).
      const s = new DrillSession(cards, 'white', records, NOW, () => i / 400);
      picks.set(s.card.key, (picks.get(s.card.key) ?? 0) + 1);
    }
    // weights: known 1, new 3, new 3, due 6 -> 13 in total
    expect(picks.get(cards[3]!.key)).toBeGreaterThan(picks.get(cards[1]!.key) ?? 0);
    expect(picks.get(cards[1]!.key)).toBeGreaterThan(picks.get(cards[0]!.key) ?? 0);
    picks = new Map();
  });

  it('restart starts a new run from the first move', () => {
    const s = make('white');
    s.learnerMove('e4');
    s.restart();
    expect(s.moves()).toEqual([]);
    expect(s.clean).toBe(true);
    expect(s.learnerToMove()).toBe(true);
  });

  it('refuses an empty set of cards', () => {
    expect(() => new DrillSession([], 'white', none, NOW)).toThrow();
  });
});

describe('the drill data', () => {
  it('has cards that are legal lines, with unique ids and nothing that continues another', async () => {
    const { Chess } = await import('chess.js');
    const data = await loadDrills();
    expect(data.cards.length).toBeGreaterThan(2000);
    const keys = new Set<string>();
    const lines = new Set(data.cards.map((c) => c.moves.join(' ')));
    for (const c of data.cards) {
      expect(keys.has(c.key), c.name).toBe(false);
      keys.add(c.key);
      const chess = new Chess();
      for (const san of c.moves) chess.move(san);
      expect(c.moves.length).toBeGreaterThanOrEqual(4);
      for (let i = 4; i < c.moves.length; i++) {
        expect(lines.has(c.moves.slice(0, i).join(' ')), c.name).toBe(false);
      }
    }
  });

  it("keeps Queen's Gambit lines for both sides, and drops weak lines for the side that suffers", async () => {
    const data = await loadDrills();
    expect(cardsFor(data, "Queen's Gambit", 'white').length).toBeGreaterThan(100);
    expect(cardsFor(data, "Queen's Gambit", 'black').length).toBeGreaterThan(100);
    const all = data.cards.filter((c) => c.family === "King's Gambit");
    const forWhite = cardsFor(data, "King's Gambit", 'white');
    expect(forWhite.length).toBeLessThan(all.length);
    // Tumbleweed (1.e4 e5 2.f4 exf4 3.Kf2?) is a line White should not learn.
    expect(forWhite.some((c) => c.name.includes('Tumbleweed'))).toBe(false);
    expect(
      cardsFor(data, "King's Gambit", 'black').some((c) => c.name.includes('Tumbleweed')),
    ).toBe(true);
  });

  it('applies the gambit allowance only to gambits', () => {
    const quiet = card('e4 e5 Nf3 Nc6', { lossWhite: 100, endWhite: 0 });
    const gambit = card('e4 e5 f4 exf4', {
      name: "King's Gambit Accepted",
      lossWhite: 100,
      endWhite: 0,
    });
    expect(isEligible(quiet, 'white')).toBe(false);
    expect(isEligible(gambit, 'white')).toBe(true);
    // The same card seen from Black: only White's losses count against White.
    expect(isEligible(quiet, 'black')).toBe(true);
  });
});

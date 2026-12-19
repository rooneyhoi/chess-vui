// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setLanguage, setNotationSetting } from '../src/i18n';
import { drillId, loadDrills, cardsFor } from '../src/openings/drill';
import { MemoryRepository } from '../src/storage/memory';
import type { DrillRecord } from '../src/storage/types';
import { familyProgress, openDrillDialog, type DrillChoice } from '../src/ui/drilldialog';
import { drillPanelContent, type DrillPanelState } from '../src/ui/drillpanel';

beforeAll(() => {
  // jsdom has no modal dialogs: open the element so that the tests can look inside it.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  document.body.replaceChildren();
  setLanguage('vi');
  setNotationSetting('auto');
});

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

describe('familyProgress', () => {
  it('counts the learned cards per family and side, biggest family first', async () => {
    const data = await loadDrills();
    const cards = cardsFor(data, "Queen's Gambit", 'white');
    const records = new Map<string, DrillRecord>();
    for (const c of cards.slice(0, 5)) {
      const id = drillId('white', c.key);
      records.set(id, {
        id,
        side: 'white',
        family: c.family,
        right: 3,
        wrong: 0,
        last: '2026-01-01T00:00:00.000Z',
        box: 3,
        due: '2026-02-01T00:00:00.000Z',
      });
    }
    const rows = familyProgress(data, records, 'white');
    expect(rows[0]?.cards.length).toBeGreaterThanOrEqual(rows[1]?.cards.length ?? 0);
    const qg = rows.find((r) => r.family === "Queen's Gambit");
    expect(qg?.learned).toBe(5);
    expect(
      familyProgress(data, new Map(), 'white').find((r) => r.family === "Queen's Gambit")?.learned,
    ).toBe(0);
  });
});

describe('the drill dialog', () => {
  it('lists families with progress, filters by what is typed, and starts a drill', async () => {
    setLanguage('en');
    const repo = new MemoryRepository();
    let chosen: DrillChoice | null = null;
    openDrillDialog({ repo, defaultSide: 'white', onStart: (c) => (chosen = c) });
    await tick();
    await tick();
    const rows = () => [...document.querySelectorAll('#drill-list li')];
    expect(rows().length).toBeGreaterThan(50);
    expect(rows()[0]?.textContent).toMatch(/0\/\d+ lines learned/);

    const search = document.querySelector<HTMLInputElement>('#drill-search');
    if (!search) throw new Error('no search box');
    search.value = 'sicilian';
    search.dispatchEvent(new Event('input'));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain('Sicilian Defense');

    // The family is searchable by its Vietnamese name too.
    setLanguage('vi');
    search.value = 'sicilia';
    search.dispatchEvent(new Event('input'));
    expect(rows().length).toBeGreaterThan(0);

    setLanguage('en');
    search.value = 'sicilian';
    search.dispatchEvent(new Event('input'));
    rows()[0]?.querySelector('button')?.click();
    expect(chosen).not.toBeNull();
    const choice = chosen as unknown as DrillChoice;
    expect(choice.family).toBe('Sicilian Defense');
    expect(choice.side).toBe('white');
    expect(choice.cards.length).toBeGreaterThan(100);
    expect(document.querySelector('dialog')).toBeNull();
  });

  it("shows another side's lines when the side changes, and says when nothing matches", async () => {
    setLanguage('en');
    openDrillDialog({
      repo: new MemoryRepository(),
      defaultSide: 'white',
      onStart: () => undefined,
    });
    await tick();
    await tick();
    const side = document.querySelector<HTMLSelectElement>('#drill-side');
    const search = document.querySelector<HTMLInputElement>('#drill-search');
    if (!side || !search) throw new Error('missing controls');
    side.value = 'black';
    side.dispatchEvent(new Event('change'));
    expect(document.querySelectorAll('#drill-list li').length).toBeGreaterThan(50);
    search.value = 'zzzz';
    search.dispatchEvent(new Event('input'));
    expect(document.querySelectorAll('#drill-list li')).toHaveLength(0);
    expect(document.querySelector('.modal-body')?.textContent).toContain(
      'No opening family matches.',
    );
  });
});

describe('drillPanelContent', () => {
  const base: DrillPanelState = {
    family: "Queen's Gambit",
    side: 'white',
    total: 160,
    learned: 12,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn: 'learner',
    feedback: null,
    hintTier: 0,
    hintSan: 'd4',
    done: null,
  };
  const text = (state: DrillPanelState): string =>
    drillPanelContent(state)
      .map((n) => n.textContent)
      .join(' | ');

  it('shows the family, the side and the progress', () => {
    setLanguage('en');
    expect(text(base)).toContain("Drill: Queen's Gambit · you play White · 12/160 learned");
  });

  it('reveals the hint in two steps, and only when asked for', () => {
    setLanguage('en');
    expect(text(base)).not.toContain('D2');
    expect(text({ ...base, hintTier: 1 })).toContain('D2');
    expect(text({ ...base, hintTier: 1 })).not.toContain('D4');
    expect(text({ ...base, hintTier: 2 })).toContain('Book move: d4');
  });

  it('says what the book plays after a wrong move', () => {
    setLanguage('en');
    const wrong = {
      kind: 'wrong' as const,
      book: ['d4', 'c4'],
      name: "Queen's Gambit",
      eco: 'D06',
    };
    const out = text({ ...base, feedback: wrong });
    expect(out).toContain('Not in the book. The book plays:');
    expect(out).toContain('(d4); ');
    expect(out).toContain('(c4)');
    expect(out).toContain("This line: Queen's Gambit (D06).");
  });

  it('at the end offers to play on, and says whether it was clean', () => {
    setLanguage('en');
    const done = {
      ...base,
      turn: 'done' as const,
      done: { name: "Queen's Gambit", eco: 'D06', clean: true },
    };
    const buttons = drillPanelContent(done).flatMap((n) => [...n.querySelectorAll('button')]);
    expect(buttons.map((b) => b.dataset.action)).toEqual(['playOn', 'another', 'exit']);
    expect(text(done)).toContain('You made no mistakes.');
    expect(text({ ...done, done: { name: "Queen's Gambit", eco: 'D06', clean: false } })).toContain(
      'will come back for review',
    );
  });

  it("offers hint and answer only on the learner's turn", () => {
    const actions = (state: DrillPanelState) =>
      drillPanelContent(state)
        .flatMap((n) => [...n.querySelectorAll('button')])
        .map((b) => b.dataset.action);
    expect(actions(base)).toEqual(['hint', 'answer', 'another', 'exit']);
    expect(actions({ ...base, turn: 'opponent' })).toEqual(['another', 'exit']);
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage, setNotationSetting } from '../src/i18n';
import { loadOpenings } from '../src/openings';
import { ScenarioPanel, type ScenarioSource } from '../src/ui/scenario';

afterEach(() => {
  setLanguage('vi');
  setNotationSetting('auto');
});

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MATED = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setup(line: () => Promise<string[]>) {
  const host = document.createElement('details');
  const calls = { line: 0 };
  const source: ScenarioSource = {
    openings: loadOpenings,
    line: () => {
      calls.line++;
      return line();
    },
  };
  const panel = new ScenarioPanel(host, source);
  const open = async (): Promise<void> => {
    host.open = true;
    host.dispatchEvent(new Event('toggle'));
    await tick();
    await tick();
  };
  return { host, panel, calls, open };
}

describe('ScenarioPanel', () => {
  it('calculates nothing while it is closed', async () => {
    const { panel, calls, host } = setup(() => Promise.resolve(['e2e4']));
    panel.update(START);
    await tick();
    expect(calls.line).toBe(0);
    expect(host.querySelectorAll('h3')).toHaveLength(0);
  });

  it('shows the book moves and the engine line with their own labels', async () => {
    setLanguage('en');
    const { panel, host, open } = setup(() =>
      Promise.resolve(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4']),
    );
    panel.update(START);
    await open();
    const headings = [...host.querySelectorAll('h3')].map((h) => h.textContent);
    expect(headings).toEqual(['From the book', 'Engine suggests']);
    expect(host.textContent).toContain('not opening theory');
    const lists = host.querySelectorAll('ul li, ol li');
    const texts = [...lists].map((li) => li.textContent ?? '');
    expect(texts.some((x) => x.startsWith('e4:'))).toBe(true);
    // Six plies of the engine line, each saying whose move it is.
    const engine = [...host.querySelectorAll('ol li')].map((li) => li.textContent);
    expect(engine).toHaveLength(6);
    expect(engine[0]).toBe('White: the white pawn moves from E2 to E4 (e4)');
    expect(engine[1]?.startsWith('Black:')).toBe(true);
  });

  it('says so when the engine fails, and still shows the book', async () => {
    setLanguage('en');
    const { panel, host, open } = setup(() => Promise.reject(new Error('no engine')));
    panel.update(START);
    await open();
    expect(host.textContent).toContain('Could not work out a sequence.');
    expect(host.querySelectorAll('ul li').length).toBeGreaterThan(0);
  });

  it('drops an answer that arrives after the position changed', async () => {
    setLanguage('en');
    let release: (line: string[]) => void = () => undefined;
    const { panel, host, open } = setup(
      () => new Promise<string[]>((resolve) => (release = resolve)),
    );
    panel.update(START);
    await open();
    panel.update('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    release(['e2e4', 'e7e5']);
    await tick();
    expect(host.querySelectorAll('ol li')).toHaveLength(0);
  });

  it('does not ask the engine about a finished game', async () => {
    setLanguage('en');
    const { panel, host, calls, open } = setup(() => Promise.resolve([]));
    panel.update(MATED);
    await open();
    expect(calls.line).toBe(0);
    expect(host.textContent).toContain('The game is over.');
  });

  it('redraws in another language for the same position', async () => {
    setLanguage('en');
    const { panel, host, open } = setup(() => Promise.resolve(['e2e4']));
    panel.update(START);
    await open();
    setLanguage('vi');
    panel.update(START);
    expect(host.querySelector('h3')?.textContent).toBe('Theo sách');
  });
});

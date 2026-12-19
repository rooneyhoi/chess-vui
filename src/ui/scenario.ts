import { Chess } from 'chess.js';
import { describeMoves } from '../analysis/hints';
import { bookMoves, type OpeningDb } from '../openings';
import { currentLanguage, t } from '../i18n';
import { describeStep } from '../i18n/hint';
import { localizeSan } from '../i18n/notation';
import { openingName } from '../i18n/openingNames';
import { upperFirst } from '../i18n/pieces';

/** Where the panel gets its data. The app wires these to the opening data and the analyzer. */
export interface ScenarioSource {
  openings(): Promise<OpeningDb>;
  /** The engine's best line from the position, in UCI, best move first. */
  line(fen: string): Promise<string[]>;
}

const BOOK_ROWS = 20;
const ENGINE_PLIES = 6;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * "What comes next" for the position on the board, in a collapsed block. Two parts with different
 * labels: "from the book" (moves that lead to a named opening, not ranked) and "the engine
 * suggests" (Stockfish's best line, an opinion, not theory). Nothing is calculated while closed.
 */
export class ScenarioPanel {
  private fen: string | null = null;
  private epoch = 0;
  private engine: { state: 'loading' | 'failed' | 'ready'; line: string[] } = {
    state: 'loading',
    line: [],
  };
  private db: OpeningDb | null = null;

  constructor(
    private readonly host: HTMLDetailsElement,
    private readonly source: ScenarioSource,
  ) {
    this.host.addEventListener('toggle', () => {
      this.render();
      if (this.host.open) this.load();
    });
    this.render();
  }

  /** The position on the board changed (or the language did: pass the same fen to redraw). */
  update(fen: string): void {
    if (fen !== this.fen) {
      this.fen = fen;
      this.epoch++;
      this.engine = { state: 'loading', line: [] };
      if (this.host.open) this.load();
    }
    this.render();
  }

  private load(): void {
    const fen = this.fen;
    if (!fen) return;
    const epoch = this.epoch;
    const current = (): boolean => epoch === this.epoch;
    void this.source
      .openings()
      .then((db) => {
        if (!current()) return;
        this.db = db;
        this.render();
      })
      .catch(() => undefined);
    if (this.isOver(fen)) return;
    this.source
      .line(fen)
      .then((line) => {
        if (current()) this.engine = { state: 'ready', line };
      })
      .catch(() => {
        if (current()) this.engine = { state: 'failed', line: [] };
      })
      .finally(() => {
        if (current()) this.render();
      });
  }

  private isOver(fen: string): boolean {
    try {
      return new Chess(fen).isGameOver();
    } catch {
      return true;
    }
  }

  private render(): void {
    const summary = el('summary', undefined, t('scenario.title'));
    const body: HTMLElement[] = [];
    const fen = this.fen;
    if (this.host.open && fen) {
      if (this.isOver(fen)) {
        body.push(el('p', 'scenario-note', t('scenario.over')));
      } else {
        body.push(...this.bookSection(fen), ...this.engineSection(fen));
      }
    }
    this.host.replaceChildren(summary, ...body);
  }

  private bookSection(fen: string): HTMLElement[] {
    const out: HTMLElement[] = [el('h3', undefined, t('scenario.book'))];
    out.push(el('p', 'scenario-note', t('scenario.bookHint')));
    if (!this.db) {
      out.push(el('p', 'scenario-note', t('scenario.loading')));
      return out;
    }
    const moves = bookMoves(fen, this.db);
    if (moves.length === 0) {
      out.push(el('p', undefined, t('scenario.bookEmpty')));
      return out;
    }
    const lang = currentLanguage();
    const list = el('ul', 'scenario-list');
    for (const move of moves.slice(0, BOOK_ROWS)) {
      list.append(
        el(
          'li',
          undefined,
          t('scenario.bookItem', {
            san: localizeSan(move.san),
            name: openingName(move.name, lang).text,
            eco: move.eco,
          }),
        ),
      );
    }
    out.push(list);
    if (moves.length > BOOK_ROWS) {
      out.push(
        el('p', 'scenario-note', t('scenario.bookMore', { count: moves.length - BOOK_ROWS })),
      );
    }
    return out;
  }

  private engineSection(fen: string): HTMLElement[] {
    const out: HTMLElement[] = [el('h3', undefined, t('scenario.engine'))];
    out.push(el('p', 'scenario-note', t('scenario.engineHint')));
    if (this.engine.state === 'loading') {
      out.push(el('p', 'scenario-note', t('scenario.loading')));
    } else if (this.engine.state === 'failed') {
      out.push(el('p', 'scenario-note hint-error', t('scenario.failed')));
    } else {
      const steps = describeMoves(fen, this.engine.line, 'uci', 'you', ENGINE_PLIES);
      const list = el('ol', 'scenario-list');
      for (const step of steps) {
        const what = describeStep(step);
        list.append(
          el(
            'li',
            undefined,
            t('hint.step.item', {
              who: t(`scenario.${step.color}`),
              what,
              What: upperFirst(what),
              san: localizeSan(step.san),
            }),
          ),
        );
      }
      out.push(list);
    }
    return out;
  }
}

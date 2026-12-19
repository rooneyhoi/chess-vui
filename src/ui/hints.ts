import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { preferBest, type HintData } from '../analysis/hints';
import type { RankedMove } from '../engine/analyzer';
import { t } from '../i18n';
import { HINT_STEPS, TOP_TIER, hintSections } from '../i18n/hint';

/** Where the panel gets its data. The app wires these to the analyzer. */
export interface HintSource {
  hint(fen: string): Promise<HintData | null>;
  top(fen: string): Promise<RankedMove[]>;
}

export interface HintBoard {
  setShapes(shapes: DrawShape[]): void;
}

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

/** Brushes of the three best moves: best first, then two paler ones. */
const TOP_BRUSHES = ['green', 'blue', 'paleBlue'];

/**
 * Tiered hints for the position the player faces. Each press of the button reveals one more step,
 * from "where to look" to the best move and its follow-up, then optionally the best three moves.
 * Nothing is revealed that the player did not ask for, and changing the position starts over.
 */
export class HintPanel {
  private fen: string | null = null;
  private available = false;
  private tier = 0;
  private hint: HintData | null = null;
  private top: RankedMove[] | null = null;
  private loading = false;
  private failed = false;
  /** Bumped when the position changes, so answers for an old position are dropped. */
  private epoch = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly board: HintBoard,
    private readonly source: HintSource,
  ) {
    this.host.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest('button');
      if (!button) return;
      if (button.dataset.action === 'next') void this.advance();
      else if (button.dataset.action === 'hide') this.reset(this.fen);
    });
    this.render();
  }

  /** Call whenever the game state changes: the hint only stays if the position is the same. */
  update(fen: string, available: boolean): void {
    if (fen !== this.fen) this.reset(fen);
    this.available = available;
    this.render();
  }

  /** The step currently shown (0 = nothing). Exposed for tests and for recording hint use later. */
  currentTier(): number {
    return this.tier;
  }

  private reset(fen: string | null): void {
    this.epoch++;
    this.fen = fen;
    this.tier = 0;
    this.hint = null;
    this.top = null;
    this.loading = false;
    this.failed = false;
    this.board.setShapes([]);
    this.render();
  }

  private async advance(): Promise<void> {
    const fen = this.fen;
    if (!fen || this.loading || !this.available || this.tier >= TOP_TIER) return;
    const epoch = this.epoch;
    const target = this.tier + 1;
    this.loading = true;
    this.failed = false;
    this.render();
    try {
      if (target <= HINT_STEPS) {
        this.hint ??= await this.source.hint(fen);
        if (!this.hint) throw new Error('no hint');
      } else {
        if (!this.top) {
          const ranked = await this.source.top(fen);
          this.top = this.hint ? preferBest(ranked, this.hint.bestMove) : ranked;
        }
      }
      if (epoch !== this.epoch) return;
      this.tier = target;
      this.drawShapes();
    } catch {
      if (epoch === this.epoch) this.failed = true;
    } finally {
      if (epoch === this.epoch) {
        this.loading = false;
        this.render();
      }
    }
  }

  /** Step 2 circles the piece, steps 3 and 4 draw the arrow, step 5 draws all three arrows. */
  private drawShapes(): void {
    const hint = this.hint;
    if (!hint || this.tier < 2) return;
    const from = hint.from as Key;
    const to = hint.to as Key;
    if (this.tier >= TOP_TIER && this.top?.length) {
      this.board.setShapes(
        this.top.map((m, i) => ({
          orig: m.move.slice(0, 2) as Key,
          dest: m.move.slice(2, 4) as Key,
          brush: TOP_BRUSHES[i] ?? 'paleBlue',
          label: { text: String(i + 1) },
        })),
      );
    } else if (this.tier >= 3) {
      this.board.setShapes([{ orig: from, dest: to, brush: 'green' }]);
    } else {
      this.board.setShapes([{ orig: from, brush: 'green' }]);
    }
  }

  /** Draws the panel in the current language. Safe to call at any time. */
  render(): void {
    const parts: HTMLElement[] = [];

    const actions = el('div', 'hint-actions');
    const next = el('button', 'hint-next');
    next.type = 'button';
    next.dataset.action = 'next';
    next.textContent = this.loading
      ? t('hint.loading')
      : this.tier === 0
        ? t('hint.first')
        : this.tier < HINT_STEPS
          ? t('hint.next', { step: this.tier + 1 })
          : t('hint.top');
    next.disabled = !this.available || this.loading || this.tier >= TOP_TIER;
    next.hidden = this.tier >= TOP_TIER;
    actions.append(next);
    if (this.tier > 0) {
      const hide = el('button', 'hint-hide', t('hint.hide'));
      hide.type = 'button';
      hide.dataset.action = 'hide';
      actions.append(hide);
    }
    parts.push(actions);

    if (!this.available && this.tier === 0) {
      parts.push(el('p', 'hint-note', t('hint.unavailable')));
    }
    if (this.failed) parts.push(el('p', 'hint-note hint-error', t('hint.failed')));

    if (this.hint && this.tier > 0) {
      const list = el('ol', 'hint-list');
      for (const section of hintSections(this.hint, this.tier, this.top)) {
        const item = el('li');
        item.append(el('strong', undefined, section.title));
        for (const line of section.lines) item.append(el('p', undefined, line));
        list.append(item);
      }
      parts.push(list);
    }
    this.host.replaceChildren(...parts);
  }
}

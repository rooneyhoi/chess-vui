import type { Color } from '../core/types';
import { describeMoves } from '../analysis/hints';
import { t } from '../i18n';
import { describeStep } from '../i18n/hint';
import { localizeSan } from '../i18n/notation';
import { openingName } from '../i18n/openingNames';
import { pieceParams, squareName, upperFirst } from '../i18n/pieces';
import { currentLanguage } from '../i18n';
import { el } from './modal';

export type DrillFeedback =
  { kind: 'right'; others: boolean } | { kind: 'wrong'; book: string[]; name: string; eco: string };

export interface DrillPanelState {
  family: string;
  side: Color;
  total: number;
  learned: number;
  /** Position the learner faces (or the final one when done). */
  fen: string;
  turn: 'learner' | 'opponent' | 'done';
  feedback: DrillFeedback | null;
  /** 0: nothing shown, 1: which piece, 2: the move. */
  hintTier: 0 | 1 | 2;
  /** The book move the hint is about. */
  hintSan: string | null;
  /** Set when the line is over. */
  done: { name: string; eco: string; clean: boolean } | null;
}

function words(fen: string, san: string): { what: string; What: string; san: string } | null {
  const step = describeMoves(fen, [san], 'san', 'you')[0];
  if (!step) return null;
  const what = describeStep(step);
  return { what, What: upperFirst(what), san: localizeSan(san) };
}

function hintLines(state: DrillPanelState): string[] {
  if (state.hintTier === 0 || !state.hintSan) return [];
  const step = describeMoves(state.fen, [state.hintSan], 'san', 'you')[0];
  if (!step) return [];
  const lines = [
    t('drill.hintPiece', {
      ...pieceParams('piece', step.piece, step.color),
      square: squareName(step.from),
    }),
  ];
  if (state.hintTier >= 2) {
    lines.push(t('drill.hintMove', { move: localizeSan(state.hintSan), what: describeStep(step) }));
  }
  return lines;
}

function button(action: string, label: string, primary = false): HTMLButtonElement {
  const b = el('button', primary ? 'hint-next' : undefined, label);
  b.type = 'button';
  b.dataset.action = action;
  return b;
}

/** The content of the drill panel for the current state. Buttons carry `data-action`. */
export function drillPanelContent(state: DrillPanelState): HTMLElement[] {
  const lang = currentLanguage();
  const out: HTMLElement[] = [
    el(
      'h2',
      'drill-heading',
      t('drill.heading', {
        family: openingName(state.family, lang).text,
        side: t(`setup.${state.side}`),
        learned: state.learned,
        total: state.total,
      }),
    ),
  ];
  const { feedback } = state;
  if (feedback?.kind === 'right' && state.turn !== 'done') {
    out.push(el('p', 'drill-right', t(feedback.others ? 'drill.rightOthers' : 'drill.right')));
  } else if (feedback?.kind === 'wrong') {
    const moves = feedback.book
      .map((san) => {
        const w = words(state.fen, san);
        return w ? t('drill.moveItem', w) : localizeSan(san);
      })
      .join('; ');
    out.push(el('p', 'drill-wrong', t('drill.wrong', { moves })));
    out.push(
      el(
        'p',
        'scenario-note',
        t('drill.wrongLine', { name: openingName(feedback.name, lang).text, eco: feedback.eco }),
      ),
    );
  }
  if (state.turn === 'done' && state.done) {
    out.push(
      el(
        'p',
        undefined,
        t('drill.done', { name: openingName(state.done.name, lang).text, eco: state.done.eco }),
      ),
      el('p', 'scenario-note', t(state.done.clean ? 'drill.doneClean' : 'drill.doneMistakes')),
    );
  }
  const hint = hintLines(state);
  if (hint.length > 0) out.push(el('p', 'drill-hint', hint.join(' ')));

  const actions = el('div', 'hint-actions');
  if (state.turn === 'learner') {
    actions.append(button('hint', t('drill.hint')), button('answer', t('drill.answer')));
  }
  if (state.turn === 'done') actions.append(button('playOn', t('drill.playOn'), true));
  actions.append(button('another', t('drill.another'), state.turn === 'done'));
  actions.append(button('exit', t('drill.exit')));
  out.push(actions);
  return out;
}

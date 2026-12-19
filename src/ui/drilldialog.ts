import type { Color } from '../core/types';
import { currentLanguage, t } from '../i18n';
import { openingName } from '../i18n/openingNames';
import { cardsFor, drillId, loadDrills, type DrillCard, type DrillData } from '../openings/drill';
import { isMastered } from '../openings/leitner';
import type { DrillRecord, Repository } from '../storage/types';
import { el, openModal } from './modal';

export interface DrillChoice {
  family: string;
  side: Color;
  cards: DrillCard[];
  /** Progress at the time of the choice, by `drillId`. */
  records: Map<string, DrillRecord>;
}

export interface DrillDialogOptions {
  repo: Repository;
  defaultSide: Color;
  onStart(choice: DrillChoice): void;
}

/** Progress for one family and side: how many of the offered cards are learned. */
export function familyProgress(
  data: DrillData,
  records: ReadonlyMap<string, DrillRecord>,
  side: Color,
): { family: string; cards: DrillCard[]; learned: number }[] {
  return data.families
    .map((family) => {
      const cards = cardsFor(data, family, side);
      const learned = cards.filter((c) => isMastered(records.get(drillId(side, c.key)))).length;
      return { family, cards, learned };
    })
    .filter((row) => row.cards.length > 0)
    .sort((a, b) => b.cards.length - a.cards.length || a.family.localeCompare(b.family));
}

/** The dialog to pick what to drill: a family (searchable) and the side, with progress per family. */
export function openDrillDialog(options: DrillDialogOptions): void {
  const modal = openModal(t('drill.title'));
  modal.body.append(el('p', undefined, t('drill.intro')));
  const sideSelect = el('select');
  sideSelect.id = 'drill-side';
  for (const side of ['white', 'black'] as const) {
    const option = el('option', undefined, t(`setup.${side}`));
    option.value = side;
    sideSelect.append(option);
  }
  sideSelect.value = options.defaultSide;
  const sideLabel = el('label', 'field');
  sideLabel.append(el('span', undefined, t('drill.side')), sideSelect);
  const search = el('input');
  search.type = 'search';
  search.id = 'drill-search';
  search.placeholder = t('drill.search');
  search.setAttribute('aria-label', t('drill.search'));
  const list = el('ul', 'drill-list');
  list.id = 'drill-list';
  const status = el('p', 'scenario-note', t('drill.loading'));
  modal.body.append(sideLabel, search, status, list, el('p', 'scenario-note', t('drill.source')));

  let data: DrillData | null = null;
  let records = new Map<string, DrillRecord>();

  const render = (): void => {
    if (!data) return;
    const side = sideSelect.value === 'black' ? 'black' : 'white';
    const lang = currentLanguage();
    const needle = search.value.trim().toLowerCase();
    const rows = familyProgress(data, records, side)
      .map((row) => ({ ...row, label: openingName(row.family, lang).text }))
      .filter(
        (row) =>
          needle === '' ||
          row.label.toLowerCase().includes(needle) ||
          row.family.toLowerCase().includes(needle),
      );
    status.textContent = rows.length === 0 ? t('drill.empty') : '';
    list.replaceChildren(
      ...rows.map((row) => {
        const item = el('li');
        const text = el('span', 'drill-name', row.label);
        const progress = el(
          'span',
          'scenario-note',
          t('drill.progress', { learned: row.learned, count: row.cards.length }),
        );
        const start = el('button', undefined, t('drill.start'));
        start.type = 'button';
        start.dataset.family = row.family;
        start.addEventListener('click', () => {
          modal.close();
          options.onStart({ family: row.family, side, cards: row.cards, records });
        });
        item.append(text, progress, start);
        return item;
      }),
    );
  };
  sideSelect.addEventListener('change', render);
  search.addEventListener('input', render);

  void Promise.all([loadDrills(), options.repo.getDrills()])
    .then(([loaded, stored]) => {
      data = loaded;
      records = new Map(stored.map((r) => [r.id, r]));
      render();
    })
    .catch(() => {
      status.textContent = t('drill.failed');
    });
}

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { MoveAnalysis } from '../src/analysis/types';
import type { PlayedMove } from '../src/core/types';
import { setLanguage, setNotationSetting } from '../src/i18n';
import { renderMoveList, renderNoteCard } from '../src/ui/notes';

afterEach(() => {
  setLanguage('vi');
  setNotationSetting('auto');
});

const analysis: MoveAnalysis = {
  ply: 1,
  color: 'white',
  played: 'g1f3',
  san: 'Nf3',
  bestMove: 'f1e2',
  bestSan: 'Be2',
  bestLine: ['Be2'],
  fenBefore: '',
  grade: 'blunder',
  evalBefore: 0,
  evalAfter: -4,
  delta: -4,
  allowedMate: false,
  missedMate: false,
  playedBest: false,
  reason: { id: 'hanging_piece', piece: 'N', square: 'f3', threat: 'Qxf3' },
};

const moves = [{ ply: 1, color: 'white', san: 'Nf3', from: 'g1', to: 'f3' }] as PlayedMove[];

describe('stored analysis is redrawn in the new language', () => {
  it('note card', () => {
    const card = document.createElement('div');
    renderNoteCard(card, analysis, 'none');
    expect(card.textContent).toContain('Sai lầm nghiêm trọng');
    expect(card.textContent).toContain('Mã trắng ở F3 không còn được bảo vệ.');

    setLanguage('en');
    renderNoteCard(card, analysis, 'none');
    expect(card.textContent).toContain('Blunder');
    expect(card.textContent).toContain('Your white knight on F3 is no longer protected.');
    expect(card.textContent).not.toContain('Mã');

    setLanguage('de');
    renderNoteCard(card, analysis, 'none');
    expect(card.textContent).toContain('Grober Fehler');
    expect(card.textContent).toContain('Der weiße Springer auf F3 ist nicht mehr gedeckt.');
    expect(card.textContent).toContain('Besser war: Le2.');
  });

  it('pending and failed states', () => {
    const card = document.createElement('div');
    setLanguage('en');
    renderNoteCard(card, null, 'pending');
    expect(card.textContent).toBe('Grading your move…');
    renderNoteCard(card, null, 'failed');
    expect(card.textContent).toBe('This move could not be graded.');
  });

  it('move list: grade tooltip and piece letters', () => {
    const list = document.createElement('ol');
    const analyses = new Map([[1, analysis]]);
    renderMoveList(list, moves, analyses, 'white');
    expect(list.querySelector('.san')?.textContent).toBe('Nf3');
    expect(list.querySelector('.mark')?.getAttribute('title')).toContain('Sai lầm nghiêm trọng');

    setLanguage('de');
    renderMoveList(list, moves, analyses, 'white');
    expect(list.querySelector('.san')?.textContent).toBe('Sf3');
    expect(list.querySelector('.mark')?.getAttribute('title')).toContain('Grober Fehler');

    setNotationSetting('english');
    renderMoveList(list, moves, analyses, 'white');
    expect(list.querySelector('.san')?.textContent).toBe('Nf3');
  });
});

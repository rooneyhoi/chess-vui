import { describe, expect, it } from 'vitest';
import type { MoveAnalysis } from '../src/analysis/types';
import { formatLine, noteSentences, reasonText } from '../src/i18n/note';

function analysis(patch: Partial<MoveAnalysis>): MoveAnalysis {
  return {
    ply: 9,
    color: 'white',
    played: 'e2e4',
    san: 'e4',
    bestMove: 'f1e2',
    bestSan: 'Be2',
    bestLine: ['Be2', 'Nc6', 'O-O'],
    fenBefore: '',
    grade: 'blunder',
    evalBefore: 0,
    evalAfter: -3,
    delta: -3.1,
    allowedMate: false,
    missedMate: false,
    playedBest: false,
    reason: null,
    ...patch,
  };
}

describe('noteSentences', () => {
  it('writes the spec example for a hanging knight', () => {
    const lines = noteSentences(
      analysis({ reason: { id: 'hanging_piece', piece: 'N', square: 'f3', threat: 'Qxf3' } }),
    );
    expect(lines).toEqual([
      'Mã trắng ở F3 không còn được bảo vệ.',
      'Nguy cơ: đối thủ chơi …Qxf3.',
      'Nên đi: Be2.',
    ]);
  });

  it('writes the opponent move without the ellipsis when the opponent is White', () => {
    const lines = noteSentences(
      analysis({
        color: 'black',
        reason: { id: 'hanging_piece', piece: 'N', square: 'f6', threat: 'Qxf6' },
      }),
    );
    expect(lines[1]).toBe('Nguy cơ: đối thủ chơi Qxf6.');
  });

  it('shows the better line when no reason is known', () => {
    const lines = noteSentences(analysis({}));
    expect(lines).toEqual(['Nên đi: Be2.', 'Biến tốt nhất: 5. Be2 Nc6 6. O-O.']);
  });

  it('says nothing for a good move, and no "better move" when the best was played', () => {
    expect(noteSentences(analysis({ grade: 'good', playedBest: true }))).toEqual([]);
    expect(noteSentences(analysis({ grade: 'mistake', playedBest: true, reason: null }))).toEqual(
      [],
    );
  });

  it('does not repeat the threat for a missed mate', () => {
    const lines = noteSentences(analysis({ reason: { id: 'missed_mate', mateIn: 2 } }));
    expect(lines[0]).toBe('Bạn đã bỏ lỡ nước chiếu hết trong 2 nước.');
    expect(lines.some((l) => l.startsWith('Nguy cơ'))).toBe(false);
  });
});

describe('reasonText', () => {
  it('has a sentence without leftover placeholders for every reason', () => {
    const piece = (p: 'N' | 'R' | 'K' | 'Q', square: string) => ({ piece: p, square });
    const cases = [
      { id: 'allowed_mate', mateIn: 1 },
      { id: 'back_rank', square: 'g1' },
      { id: 'missed_mate', mateIn: 3 },
      { id: 'hanging_piece', ...piece('N', 'f3') },
      { id: 'bad_trade', square: 'd5', gave: 'N', got: 'P' },
      { id: 'missed_capture', ...piece('Q', 'd8') },
      {
        id: 'fork',
        by: piece('N', 'c7'),
        targets: [piece('K', 'e8'), piece('R', 'a8')],
      },
      {
        id: 'pin',
        ...piece('N', 'e7'),
        by: piece('R', 'e1'),
        targets: [piece('K', 'e8')],
      },
      {
        id: 'skewer',
        ...piece('Q', 'e5'),
        by: piece('R', 'e1'),
        targets: [piece('R', 'e8')],
      },
      { id: 'discovered_attack', ...piece('Q', 'd8'), by: piece('R', 'd1') },
    ] as Parameters<typeof reasonText>[0][];
    for (const reason of cases) {
      const text = reasonText(reason, 'white');
      expect(text, reason.id).not.toMatch(/\{\{|undefined|NaN/);
      expect(text.length, reason.id).toBeGreaterThan(10);
    }
  });
});

describe('formatLine', () => {
  it('numbers White moves and marks a line that starts with Black', () => {
    expect(formatLine(9, ['Be2', 'Nc6', 'O-O'])).toBe('5. Be2 Nc6 6. O-O');
    expect(formatLine(10, ['Nc6', 'O-O', 'Be7'])).toBe('5… Nc6 6. O-O Be7');
  });

  it('cuts a long line', () => {
    expect(formatLine(1, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'], 4)).toBe('1. e4 e5 2. Nf3 Nc6');
  });
});

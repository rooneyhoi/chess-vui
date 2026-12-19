// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { DrawShape } from '@lichess-org/chessground/draw';
import { buildHint, type HintData, type LineStep } from '../src/analysis/hints';
import type { PlayedMove } from '../src/core/types';
import type { RankedMove } from '../src/engine/analyzer';
import { setLanguage, setNotationSetting } from '../src/i18n';
import { describeStep, hintSections } from '../src/i18n/hint';
import { MOVE_LIST_ROWS, renderMoveList } from '../src/ui/notes';
import { HintPanel, type HintSource } from '../src/ui/hints';

afterEach(() => {
  setLanguage('vi');
  setNotationSetting('auto');
});

const FEN_A = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FEN_B = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

const hintFor = (fen: string, best: string): HintData => {
  const hint = buildHint(fen, { bestMove: best, score: { kind: 'cp', value: 30 }, pv: [best] });
  if (!hint) throw new Error('no hint');
  return hint;
};

const TOP: RankedMove[] = [
  { move: 'g1f3', san: 'Nf3', score: { kind: 'cp', value: 35 }, pv: ['g1f3'] },
  { move: 'e2e4', san: 'e4', score: { kind: 'cp', value: 30 }, pv: ['e2e4'] },
  { move: 'd2d4', san: 'd4', score: { kind: 'cp', value: -5 }, pv: ['d2d4'] },
];

function setup() {
  const host = document.createElement('section');
  const shapes: DrawShape[][] = [];
  const calls = { hint: 0, top: 0 };
  const source: HintSource = {
    hint: (fen) => {
      calls.hint++;
      return Promise.resolve(hintFor(fen, fen === FEN_A ? 'g1f3' : 'b8c6'));
    },
    top: () => {
      calls.top++;
      return Promise.resolve(TOP);
    },
  };
  const panel = new HintPanel(host, { setShapes: (s) => shapes.push(s) }, source);
  const click = async (action: 'next' | 'hide') => {
    (host.querySelector(`button[data-action="${action}"]`) as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
  };
  const items = () => [...host.querySelectorAll('.hint-list > li')];
  return { host, panel, shapes, calls, click, items };
}

describe('HintPanel', () => {
  it('reveals one step per press, in order, and draws on the board', async () => {
    const { panel, host, shapes, click, items } = setup();
    panel.update(FEN_A, true);
    expect(items()).toHaveLength(0);
    expect(host.querySelector('.hint-next')?.textContent).toBe('💡 Gợi ý');

    await click('next');
    expect(panel.currentTier()).toBe(1);
    expect(items()).toHaveLength(1);
    expect(host.textContent).toContain('Hướng nghĩ');
    expect(host.textContent).not.toContain('Nf3'); // the move is not given away yet
    expect(host.querySelector('.hint-next')?.textContent).toBe('Gợi ý tiếp (2/4)');

    await click('next');
    expect(items()).toHaveLength(2);
    expect(host.textContent).toContain('mã trắng ở G1');
    expect(shapes.at(-1)).toEqual([{ orig: 'g1', brush: 'green' }]); // circle on the piece

    await click('next');
    expect(host.textContent).toContain('Nước tốt nhất: Nf3 (mã trắng đi từ G1 đến F3).');
    expect(shapes.at(-1)).toEqual([{ orig: 'g1', dest: 'f3', brush: 'green' }]);

    await click('next');
    expect(items()).toHaveLength(4);
    expect(host.textContent).toContain('Diễn biến tiếp theo:');
    expect(host.textContent).toContain('1. Bạn: mã trắng đi từ G1 đến F3 (Nf3)');
    expect(host.querySelector('.hint-next')?.textContent).toBe('Xem 3 nước tốt nhất');

    await click('next');
    expect(panel.currentTier()).toBe(5);
    expect(host.textContent).toContain('1. Nf3 (+0.3)');
    expect(host.textContent).toContain('3. d4 (−0.1)');
    const arrows = shapes.at(-1) as DrawShape[];
    expect(arrows.map((a) => a.dest)).toEqual(['f3', 'e4', 'd4']);
    expect(arrows.map((a) => a.label?.text)).toEqual(['1', '2', '3']);
    expect((host.querySelector('.hint-next') as HTMLButtonElement).hidden).toBe(true);
  });

  it('asks for the data only once per position', async () => {
    const { panel, calls, click } = setup();
    panel.update(FEN_A, true);
    for (let i = 0; i < 5; i++) await click('next');
    expect(calls).toEqual({ hint: 1, top: 1 });
  });

  it('starts over when the position changes, and clears the arrows', async () => {
    const { panel, host, shapes, click, items } = setup();
    panel.update(FEN_A, true);
    await click('next');
    await click('next');
    panel.update(FEN_A, true); // same position again: the hint stays
    expect(items()).toHaveLength(2);
    panel.update(FEN_B, true);
    expect(panel.currentTier()).toBe(0);
    expect(items()).toHaveLength(0);
    expect(shapes.at(-1)).toEqual([]);
    expect(host.querySelector('.hint-hide')).toBeNull();
  });

  it('hides everything on request', async () => {
    const { panel, shapes, click, items } = setup();
    panel.update(FEN_A, true);
    await click('next');
    await click('next');
    await click('hide');
    expect(panel.currentTier()).toBe(0);
    expect(items()).toHaveLength(0);
    expect(shapes.at(-1)).toEqual([]);
  });

  it("is disabled when it is not the player's turn", async () => {
    const { panel, host, calls } = setup();
    panel.update(FEN_A, false);
    const button = host.querySelector('.hint-next') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(host.textContent).toContain('Gợi ý dùng được khi đến lượt bạn');
    button.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(calls.hint).toBe(0);
  });

  it('shows an error and allows a retry when the hint cannot be made', async () => {
    const host = document.createElement('section');
    let fail = true;
    const panel = new HintPanel(
      host,
      { setShapes: () => undefined },
      {
        hint: (fen) =>
          fail ? Promise.reject(new Error('boom')) : Promise.resolve(hintFor(fen, 'g1f3')),
        top: () => Promise.resolve([]),
      },
    );
    panel.update(FEN_A, true);
    const press = async () => {
      (host.querySelector('button[data-action="next"]') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 0));
    };
    await press();
    expect(host.textContent).toContain('Không tạo được gợi ý.');
    expect(panel.currentTier()).toBe(0);
    fail = false;
    await press();
    expect(panel.currentTier()).toBe(1);
    expect(host.textContent).not.toContain('Không tạo được gợi ý.');
  });

  it('ignores an answer that arrives after the position changed', async () => {
    const host = document.createElement('section');
    let release: (h: HintData) => void = () => undefined;
    const shapes: DrawShape[][] = [];
    const panel = new HintPanel(
      host,
      { setShapes: (s) => shapes.push(s) },
      {
        hint: () => new Promise<HintData>((resolve) => (release = resolve)),
        top: () => Promise.resolve([]),
      },
    );
    panel.update(FEN_A, true);
    (host.querySelector('button[data-action="next"]') as HTMLButtonElement).click();
    expect((host.querySelector('.hint-next') as HTMLButtonElement).textContent).toBe(
      'Đang tìm gợi ý…',
    );
    panel.update(FEN_B, true); // the player moved meanwhile
    release(hintFor(FEN_A, 'g1f3'));
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.currentTier()).toBe(0);
    expect(host.querySelector('.hint-list')).toBeNull();
  });

  it('redraws in another language without asking again', async () => {
    const { panel, host, click, calls } = setup();
    panel.update(FEN_A, true);
    await click('next');
    await click('next');
    setLanguage('de');
    setNotationSetting('german');
    panel.render();
    expect(host.textContent).toContain('Welche Figur');
    expect(host.textContent).toContain('der weiße Springer auf G1');
    expect(host.querySelector('.hint-hide')?.textContent).toBe('Tipps ausblenden');
    expect(calls.hint).toBe(1);
  });
});

describe('hint texts', () => {
  it('read well in every language', () => {
    const hint = hintFor(FEN_A, 'g1f3');
    const expected = {
      vi: ['Hãy phát triển quân', 'Nước tốt nhất: Nf3 (mã trắng đi từ G1 đến F3).'],
      en: ['Develop your pieces', 'Best move: Nf3 (the white knight moves from G1 to F3).'],
      de: ['Entwickle deine Figuren', 'Bester Zug: Sf3 (der weiße Springer zieht von G1 nach F3).'],
    } as const;
    for (const lang of ['vi', 'en', 'de'] as const) {
      setLanguage(lang);
      const text = hintSections(hint, 5, TOP)
        .flatMap((s) => [s.title, ...s.lines])
        .join('\n');
      for (const part of expected[lang]) expect(text, lang).toContain(part);
      expect(text, lang).not.toMatch(/\{\{|undefined|NaN/);
    }
  });

  it('mentions mate with the right number of moves', () => {
    const mate = buildHint('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', {
      bestMove: 'a1a8',
      score: { kind: 'mate', value: 1 },
      pv: ['a1a8'],
    }) as HintData;
    setLanguage('en');
    expect(hintSections(mate, 1, null)[0]?.lines[0]).toBe(
      'There is a forced checkmate in 1 move. Try to find it.',
    );
    expect(hintSections(mate, 4, null)[3]?.lines[0]).toBe(
      'This move leads to checkmate in 1 move.',
    );
  });
});

describe('move list', () => {
  const game = (rows: number): PlayedMove[] =>
    Array.from({ length: rows * 2 }, (_, i) => ({
      ply: i + 1,
      color: i % 2 === 0 ? 'white' : 'black',
      san: i % 2 === 0 ? 'Nf3' : 'Qh4+',
      from: 'g1',
      to: 'f3',
    })) as PlayedMove[];

  it('keeps only the last ten rows and keeps their real numbers', () => {
    const list = document.createElement('ol');
    renderMoveList(list, game(14), new Map(), 'white');
    const rows = [...list.querySelectorAll('li:not(.more)')] as HTMLLIElement[];
    expect(rows).toHaveLength(MOVE_LIST_ROWS);
    expect(rows[0]?.value).toBe(5);
    expect(rows.at(-1)?.value).toBe(14);
    expect(list.querySelector('li.more')?.textContent).toBe('…');
  });

  it('shows everything for a short game, without the ellipsis', () => {
    const list = document.createElement('ol');
    renderMoveList(list, game(3), new Map(), 'white');
    expect(list.querySelectorAll('li')).toHaveLength(3);
    expect(list.querySelector('li.more')).toBeNull();
  });

  it('counts a half row (White has moved, Black has not) as a row', () => {
    const list = document.createElement('ol');
    renderMoveList(list, game(10).concat(game(1).slice(0, 1)), new Map(), 'white');
    const rows = [...list.querySelectorAll('li:not(.more)')];
    expect(rows).toHaveLength(MOVE_LIST_ROWS);
    expect((rows[0] as HTMLLIElement).value).toBe(2);
  });

  it('explains + and # in a tooltip', () => {
    const list = document.createElement('ol');
    const moves = game(1);
    moves[1] = { ...(moves[1] as PlayedMove), san: 'Qh4#' };
    renderMoveList(
      list,
      [moves[0] as PlayedMove, { ...(game(1)[1] as PlayedMove) }],
      new Map(),
      'white',
    );
    expect(list.querySelectorAll('.san')[1]?.getAttribute('title')).toBe('Chiếu');
    renderMoveList(list, moves, new Map(), 'white');
    expect(list.querySelectorAll('.san')[1]?.getAttribute('title')).toBe('Chiếu hết');
    expect(list.querySelectorAll('.san')[0]?.getAttribute('title')).toBeNull();
  });
});

describe('describing the engine line in words', () => {
  const line = (fen: string, pv: string[]) =>
    (buildHint(fen, { bestMove: pv[0] as string, score: { kind: 'cp', value: 0 }, pv }) as HintData)
      .line;
  const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3';

  it('names piece, colour, squares and the piece taken, in each language', () => {
    const steps = line(FEN, ['e5d4', 'f3d4', 'c6d4']);
    const expected = {
      vi: [
        'tốt đen từ E5 ăn tốt trắng ở D4',
        'mã trắng từ F3 ăn tốt đen ở D4',
        'mã đen từ C6 ăn mã trắng ở D4',
      ],
      en: [
        'the black pawn on E5 takes the white pawn on D4',
        'the white knight on F3 takes the black pawn on D4',
        'the black knight on C6 takes the white knight on D4',
      ],
      de: [
        'der schwarze Bauer schlägt von E5 aus den weißen Bauern auf D4',
        'der weiße Springer schlägt von F3 aus den schwarzen Bauern auf D4',
        'der schwarze Springer schlägt von C6 aus den weißen Springer auf D4',
      ],
    } as const;
    for (const lang of ['vi', 'en', 'de'] as const) {
      setLanguage(lang);
      expect(steps.map(describeStep), lang).toEqual(expected[lang]);
    }
  });

  it('adds check, mate, promotion and handles castling and en passant', () => {
    setLanguage('en');
    const mate = line('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', ['a1a8']);
    expect(describeStep(mate[0] as LineStep)).toBe('the white rook moves from A1 to A8, checkmate');
    const check = line('4k3/8/8/8/8/8/8/R3K3 w Q - 0 1', ['a1a8']);
    expect(describeStep(check[0] as LineStep)).toBe('the white rook moves from A1 to A8, check');
    const promo = line('8/P5k1/8/8/8/8/8/4K3 w - - 0 1', ['a7a8q']);
    expect(describeStep(promo[0] as LineStep)).toBe(
      'the white pawn moves from A7 to A8, promoting to a white queen',
    );
    const castle = line('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['e1g1']);
    expect(describeStep(castle[0] as LineStep)).toBe('castles kingside');
    const ep = line('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', ['e5d6']);
    expect(describeStep(ep[0] as LineStep)).toBe(
      'the white pawn on E5 takes en passant, landing on D6',
    );
    setLanguage('de');
    expect(describeStep(promo[0] as LineStep)).toBe(
      'der weiße Bauer zieht von A7 nach A8, Umwandlung in eine weiße Dame',
    );
    expect(describeStep(castle[0] as LineStep)).toBe('kurze Rochade');
    setLanguage('vi');
    expect(describeStep(check[0] as LineStep)).toBe('xe trắng đi từ A1 đến A8, chiếu');
  });

  it('shows who plays each move and the notation in brackets, in the chosen letters', () => {
    const hint = buildHint(FEN, {
      bestMove: 'e5d4',
      score: { kind: 'cp', value: 0 },
      pv: ['e5d4', 'f3d4'],
    }) as HintData;
    const lines = hintSections(hint, 4, null)[3]?.lines ?? [];
    expect(lines).toContain('1. Bạn: tốt đen từ E5 ăn tốt trắng ở D4 (exd4)');
    expect(lines).toContain('2. Đối thủ: mã trắng từ F3 ăn tốt đen ở D4 (Nxd4)');
    setLanguage('de');
    setNotationSetting('german');
    const de = hintSections(hint, 4, null)[3]?.lines ?? [];
    expect(de.at(-1)).toBe(
      '2. Dein Gegner: Der weiße Springer schlägt von F3 aus den schwarzen Bauern auf D4 (Sxd4)',
    );
  });
});

describe('where-to-look hint (step 1)', () => {
  const QUIET = 'r1bq1rk1/ppp2ppp/2n2n2/3p4/3P4/2N1PN2/PPP2PPP/R1BQ1RK1 w - - 0 8';
  const quiet = () =>
    buildHint(QUIET, {
      bestMove: 'h2h3',
      score: { kind: 'cp', value: 10 },
      pv: ['h2h3'],
    }) as HintData;

  it('lists what it found on the board in a quiet position, in each language', () => {
    const expected = {
      vi: [
        'Chưa có đòn gấp. Hãy tự kiểm tra thế cờ:',
        '• Xe trắng ở A1 chưa có quân nào bảo vệ.',
        '• Còn 1 quân nhẹ chưa rời hàng cuối.',
      ],
      en: [
        'Nothing urgent. Check the position yourself:',
        '• Your white rook on A1 is not protected by any piece.',
        '• 1 minor piece has not left the back rank yet.',
      ],
      de: [
        'Nichts ist dringend. Prüfe die Stellung selbst:',
        '• Der weiße Turm auf A1 wird von keiner Figur gedeckt.',
        '• 1 Leichtfigur steht noch auf der Grundreihe.',
      ],
    } as const;
    for (const lang of ['vi', 'en', 'de'] as const) {
      setLanguage(lang);
      expect(hintSections(quiet(), 1, null)[0]?.lines, lang).toEqual(expected[lang]);
    }
  });

  it('says so plainly when there is nothing to point at', () => {
    const calm = buildHint('4k3/pp3ppp/8/8/8/8/PP3PPP/4K3 w - - 0 30', {
      bestMove: 'a2a3',
      score: { kind: 'cp', value: 0 },
      pv: ['a2a3'],
    }) as HintData;
    expect(hintSections(calm, 1, null)[0]?.lines).toEqual([
      'Thế cờ yên tĩnh và không có điểm yếu rõ ràng. Hãy tìm nước làm quân hoạt động hơn hoặc mở đầu một kế hoạch.',
    ]);
  });

  it('never shows the old empty advice any more', () => {
    for (const lang of ['vi', 'en', 'de'] as const) {
      setLanguage(lang);
      const text = hintSections(quiet(), 1, null)
        .flatMap((s) => s.lines)
        .join(' ');
      expect(text).not.toMatch(/worst-placed|đứng tệ nhất|schlechteste Figur/);
    }
  });
});

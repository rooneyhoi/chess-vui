import { afterEach, describe, expect, it } from 'vitest';
import type { MoveAnalysis } from '../src/analysis/types';
import { setLanguage, setNotationSetting } from '../src/i18n';
import { noteSentences } from '../src/i18n/note';

afterEach(() => {
  setLanguage('vi');
  setNotationSetting('auto');
});

function analysis(patch: Partial<MoveAnalysis>): MoveAnalysis {
  return {
    ply: 1,
    color: 'white',
    played: 'h2h3',
    san: 'h3',
    bestMove: 'e2e4',
    bestSan: 'e4',
    bestLine: ['e4', 'e5', 'Nf3'],
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    grade: 'blunder',
    evalBefore: 0.3,
    evalAfter: -1.9,
    delta: -2.2,
    allowedMate: false,
    missedMate: false,
    playedBest: false,
    reason: null,
    ...patch,
  };
}

/** The knight walks into a queen's reach: Nf2?? Qxf2 and nothing takes the queen back. */
const hangsAKnight = analysis({
  ply: 1,
  played: 'e4f2',
  san: 'Nf2',
  bestMove: 'e4c3',
  bestSan: 'Nc3',
  bestLine: ['Nc3', 'Kd7', 'Kb1'],
  fenBefore: '4k3/8/8/8/4N3/8/7q/2K5 w - - 0 1',
  replyLine: ['Qxf2', 'Kb1'],
});

/** The rook steps to d3 and is taken by the bishop; the pawn takes the bishop back. */
const losesTheExchange = analysis({
  played: 'd1d3',
  san: 'Rd3',
  bestMove: 'g1f2',
  bestSan: 'Kf2',
  bestLine: ['Kf2', 'Kg7', 'Ke3'],
  fenBefore: '6k1/8/8/1b6/8/8/2P5/3R2K1 w - - 0 1',
  replyLine: ['Bxd3', 'cxd3'],
});

/** 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7# but without a detector reason attached. */
const getsMated = analysis({
  ply: 6,
  color: 'black',
  played: 'g8f6',
  san: 'Nf6',
  bestMove: 'g7g6',
  bestSan: 'g6',
  bestLine: ['g6', 'Qf3', 'Nf6'],
  fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
  replyLine: ['Qxf7#'],
});

/** A slow move that costs 2.2 pawns without any tactic in sight. */
const quietLoss = analysis({ replyLine: ['e5', 'Nf3', 'Nc6'] });

describe('the three kinds of note', () => {
  it('names the piece that is lost, and spells the better move out in words', () => {
    setLanguage('en');
    expect(noteSentences(hangsAKnight)).toEqual([
      'Risk: your opponent replies: the black queen on H2 takes the white knight on F2 (Qxf2). You then lose your white knight on F2.',
      'Better was: the white knight moves from E4 to C3 (Nc3).',
      'Best line:',
      '• You: the white knight moves from E4 to C3 (Nc3)',
      '• Your opponent: the black king moves from E8 to D7 (Kd7)',
      '• You: the white king moves from C1 to B1 (Kb1)',
    ]);
  });

  it('reports a net loss after the exchanges when no single piece is lost', () => {
    setLanguage('en');
    const lines = noteSentences(losesTheExchange);
    expect(lines[0]).toBe(
      'Risk: your opponent replies: the black bishop on B5 takes the white rook on D3 (Bxd3). After the exchanges you are 2 points of material down.',
    );
  });

  it('reports a checkmate', () => {
    setLanguage('en');
    expect(noteSentences(getsMated)[0]).toBe(
      'Risk: your opponent replies: the white queen on H5 takes the black pawn on F7, checkmate (Qxf7#). You get checkmated within a few moves.',
    );
  });

  it('says plainly that no concrete tactic was found, and gives the best reply', () => {
    setLanguage('en');
    const lines = noteSentences(quietLoss);
    expect(lines[0]).toBe(
      "The engine rates the position after this move about 2.2 pawns worse for you, but it sees no concrete tactic in the next few moves. Your opponent's best reply: the black pawn moves from E7 to E5 (e5).",
    );
    expect(lines[1]).toBe('Better was: the white pawn moves from E2 to E4 (e4).');
    expect(lines).toContain('Best line:');
  });

  it('keeps the detector sentence and the threat when a reason is known', () => {
    setLanguage('en');
    const lines = noteSentences({
      ...hangsAKnight,
      reason: { id: 'hanging_piece', piece: 'N', square: 'f2', threat: 'Qxf2' },
    });
    expect(lines.slice(0, 2)).toEqual([
      'Your white knight on F2 is no longer protected.',
      'Threat: your opponent plays …Qxf2.',
    ]);
    expect(lines[2]).toBe('Better was: the white knight moves from E4 to C3 (Nc3).');
    // With a reason the long line is left out, as before.
    expect(lines).not.toContain('Best line:');
  });
});

describe('analyses stored before the reply line existed', () => {
  it('leave the risk sentence out instead of claiming something', () => {
    setLanguage('en');
    const old: MoveAnalysis = { ...quietLoss };
    delete old.replyLine;
    const lines = noteSentences(old);
    expect(lines[0]).toBe('Better was: the white pawn moves from E2 to E4 (e4).');
    expect(lines.some((l) => l.includes('no concrete tactic'))).toBe(false);
  });

  it('fall back to plain SAN when the position is not stored', () => {
    setLanguage('en');
    const lines = noteSentences(analysis({ fenBefore: '', replyLine: ['e5'] }));
    expect(lines).toEqual(['Better was: e4.', 'Best line: 1. e4 e5 2. Nf3.']);
  });
});

describe('the three languages', () => {
  it('Vietnamese, with no move numbers and a subject for every step', () => {
    setLanguage('vi');
    const lines = noteSentences(hangsAKnight);
    expect(lines[0]).toBe(
      'Nguy cơ: đối thủ đáp hậu đen từ H2 ăn mã trắng ở F2 (Qxf2). Bạn sẽ mất mã trắng ở F2.',
    );
    expect(lines[1]).toBe('Nên đi: mã trắng đi từ E4 đến C3 (Nc3).');
    expect(lines.slice(2, 4)).toEqual(['Biến tốt nhất:', '• Bạn: mã trắng đi từ E4 đến C3 (Nc3)']);
    expect(lines.join(' ')).not.toMatch(/(^|\s)\d+\.\s/);
  });

  it('German, with the right case for the piece and German letters', () => {
    setLanguage('de');
    const lines = noteSentences(hangsAKnight);
    expect(lines[0]).toBe(
      'Risiko: Dein Gegner antwortet: Die schwarze Dame schlägt von H2 aus den weißen Springer auf F2 (Dxf2). Danach verlierst du den weißen Springer auf F2.',
    );
    expect(lines[1]).toBe('Besser war: Der weiße Springer zieht von E4 nach C3 (Sc3).');
  });
});

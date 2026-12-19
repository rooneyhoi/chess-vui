import { describe, expect, it } from 'vitest';
import { buildHint, preferBest, type HintInput } from '../src/analysis/hints';

const cp = (value: number): HintInput['score'] => ({ kind: 'cp', value });

function hint(fen: string, bestMove: string, score = cp(30), pv: string[] = [bestMove]) {
  const result = buildHint(fen, { bestMove, score, pv });
  if (!result) throw new Error('no hint');
  return result;
}

describe('buildHint', () => {
  it('names a forced mate', () => {
    const h = hint('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'a1a8', { kind: 'mate', value: 1 });
    expect(h.direction).toEqual({ id: 'mate', mateIn: 1 });
    expect(h.why).toEqual({ id: 'mate', mateIn: 1 });
    expect(h.san).toBe('Ra8#');
    expect(h.from).toBe('a1');
    expect(h.to).toBe('a8');
    expect(h.piece).toBe('R');
  });

  it("does not call someone else's mate a forced mate for the side to move", () => {
    const h = hint('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'g2g3', { kind: 'mate', value: -2 });
    expect(h.direction.id).not.toBe('mate');
  });

  it('starts with check when the player is in check', () => {
    const h = hint('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1', 'e1e2', cp(500));
    expect(h.direction.id).toBe('in_check');
    expect(h.why).toBeNull();
  });

  it('recognises a free capture as winning material', () => {
    const h = hint('4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1', 'd1d5', cp(900));
    expect(h.direction.id).toBe('win_material');
    expect(h.why?.id).toBe('win_material');
  });

  it('does not call a capture that loses the piece "winning material"', () => {
    // Queen takes a pawn that a pawn protects: not a win.
    const h = hint('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', 'd1d5', cp(-700), ['d1d5', 'c6d5']);
    expect(h.direction.id).not.toBe('win_material');
  });

  it('warns about a threatened piece and proves the best move saves it', () => {
    const h = hint('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', 'e4g3');
    expect(h.direction).toEqual({ id: 'threatened', piece: 'N', square: 'e4' });
    expect(h.why).toEqual({ id: 'threatened_safe', piece: 'N', square: 'g3' });
  });

  it('gives no "why" for a threat that the best move does not solve', () => {
    // The knight stays on e4 under the pawn's attack while the king moves.
    const h = hint('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', 'e1e2');
    expect(h.direction.id).toBe('threatened');
    expect(h.why).toBeNull();
  });

  it('recognises castling', () => {
    const h = hint('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', 'e1g1');
    expect(h.direction.id).toBe('castle');
    expect(h.why?.id).toBe('castle');
    expect(h.san).toBe('O-O');
  });

  it('recognises development of a minor piece early in the game', () => {
    const h = hint('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3');
    expect(h.direction.id).toBe('develop');
    expect(h.why).toEqual({ id: 'develop', piece: 'N' });
  });

  it('does not call a late knight move "development"', () => {
    const h = hint('r1bq1rk1/ppp2ppp/2n5/3p4/3P4/2N5/PPP2PPP/R1BQ1RK1 w - - 0 20', 'c3e2');
    expect(h.direction.id).not.toBe('develop');
  });

  it('falls back to a quiet-position hint without inventing a reason', () => {
    const h = hint('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e4');
    expect(h.direction.id).toBe('quiet');
    expect(h.why).toBeNull();
  });

  it('numbers the move and keeps the engine line to four plies', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const h = hint(fen, 'g1f3', cp(30), ['g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6']);
    expect(h.ply).toBe(3);
    expect(h.line.map((s) => s.san)).toEqual(['Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(h.line.map((s) => s.side)).toEqual(['you', 'opponent', 'you', 'opponent']);
    expect(h.line[1]).toMatchObject({ color: 'black', piece: 'N', from: 'b8', to: 'c6' });
    const black = hint('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'b8c6');
    expect(black.ply).toBe(4);
    expect(black.mover).toBe('black');
  });

  it('starts the line with the best move even if the engine line is missing or stale', () => {
    const h = hint('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e4', cp(0), []);
    expect(h.line.map((s) => s.san)).toEqual(['e4']);
    const stale = hint('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e4', cp(0), ['e2e3']);
    expect(stale.line.map((s) => s.san)).toEqual(['e4']);
  });

  it('returns null when there is no usable best move', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    expect(buildHint(fen, { bestMove: null, score: cp(0), pv: [] })).toBeNull();
    expect(buildHint(fen, { bestMove: 'a1a8', score: cp(0), pv: [] })).toBeNull();
  });
});

describe('preferBest', () => {
  const m = (move: string, value: number) => ({ move, score: cp(value) });

  it('puts the hinted move first when it is within a tie of the top one', () => {
    const ranked = [m('d2d4', 30), m('e2e4', 20), m('g1f3', 18)];
    expect(preferBest(ranked, 'e2e4').map((x) => x.move)).toEqual(['e2e4', 'd2d4', 'g1f3']);
  });

  it('keeps the engine order when the hinted move is clearly worse', () => {
    const ranked = [m('d2d4', 80), m('e2e4', 20), m('g1f3', 10)];
    expect(preferBest(ranked, 'e2e4').map((x) => x.move)).toEqual(['d2d4', 'e2e4', 'g1f3']);
  });

  it('leaves lists alone when the best move is already first, absent, or a mate score', () => {
    const ranked = [m('d2d4', 30), m('e2e4', 20)];
    expect(preferBest(ranked, 'd2d4')).toEqual(ranked);
    expect(preferBest(ranked, 'a2a3')).toEqual(ranked);
    const mates = [{ move: 'a1a8', score: { kind: 'mate', value: 1 } as const }, m('e2e4', 20)];
    expect(preferBest(mates, 'e2e4')).toEqual(mates);
    expect(preferBest([], 'e2e4')).toEqual([]);
  });
});

describe('line steps', () => {
  const step = (fen: string, pv: string[]) => hint(fen, pv[0] as string, cp(0), pv).line;

  it('records what is taken, by whom, and where', () => {
    const [capture, recapture] = step('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', ['e4d5']);
    expect(capture).toMatchObject({
      piece: 'P',
      from: 'e4',
      to: 'd5',
      captured: 'P',
      color: 'white',
    });
    expect(recapture).toBeUndefined();
  });

  it('marks check, checkmate, castling, promotion and en passant', () => {
    expect(step('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', ['a1a8'])[0]).toMatchObject({
      mate: true,
      check: undefined,
    });
    expect(step('4k3/8/8/8/8/8/8/R3K3 w Q - 0 1', ['a1a8'])[0]?.check).toBe(true);
    expect(step('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['e1g1'])[0]?.castle).toBe('short');
    expect(step('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['e1c1'])[0]?.castle).toBe('long');
    expect(step('8/P5k1/8/8/8/8/8/4K3 w - - 0 1', ['a7a8q'])[0]).toMatchObject({
      promotion: 'Q',
      piece: 'P',
    });
    const ep = step('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', ['e5d6'])[0];
    expect(ep).toMatchObject({ enPassant: true, captured: 'P', to: 'd6' });
  });
});

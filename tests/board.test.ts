import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  exchangeNet,
  findLineups,
  pendingWin,
  rayPieces,
  squaresBetween,
} from '../src/analysis/board';
import type { Square } from '../src/core/types';

describe('exchangeNet', () => {
  it('is 0 when nothing can capture on the square', () => {
    expect(exchangeNet(new Chess('4k3/8/8/8/8/8/8/4K3 w - - 0 1'), 'e4' as Square)).toBe(0);
  });

  it('wins a pawn that nobody defends', () => {
    // White rook takes the black pawn on e5; black has no defender.
    const chess = new Chess('4k3/8/8/4p3/8/8/8/K3R3 w - - 0 1');
    expect(exchangeNet(chess, 'e5' as Square)).toBe(1);
  });

  it('refuses a capture that loses the capturing piece to a recapture', () => {
    // Rook takes the pawn on e5, pawn on d6 takes the rook: 1 - 5 < 0, so the net is 0.
    const chess = new Chess('4k3/8/3p4/4p3/8/8/8/K3R3 w - - 0 1');
    expect(exchangeNet(chess, 'e5' as Square)).toBe(0);
  });

  it('leaves the position as it found it', () => {
    const chess = new Chess('4k3/8/3p4/4p3/8/8/8/K3R3 w - - 0 1');
    const fen = chess.fen();
    exchangeNet(chess, 'e5' as Square);
    expect(chess.fen()).toBe(fen);
  });
});

describe('rays', () => {
  it('lists the first two pieces along a ray and the squares between', () => {
    const chess = new Chess('4k3/8/8/8/4n3/8/8/K3R3 w - - 0 1');
    const [first, second] = rayPieces(chess, 'e1' as Square, 0, 1);
    expect(first?.square).toBe('e4');
    expect(second?.square).toBe('e8');
    expect(squaresBetween('e1' as Square, 'e4' as Square)).toEqual(['e2', 'e3']);
    expect(squaresBetween('a1' as Square, 'b3' as Square)).toBeNull();
  });
});

describe('findLineups', () => {
  it('finds a pin: the cheaper piece in front, the dearer one behind', () => {
    const chess = new Chess('4k3/4n3/8/8/8/8/8/K3R3 w - - 0 1');
    const [pin] = findLineups(chess, 'w');
    expect(pin?.kind).toBe('pin');
    expect(pin?.front.square).toBe('e7');
    expect(pin?.back.square).toBe('e8');
    expect(pin?.slider.square).toBe('e1');
  });

  it('finds a skewer: the dearer piece in front, the cheaper one behind', () => {
    const chess = new Chess('k3r3/8/8/4q3/8/8/8/K3R3 w - - 0 1');
    const [skewer] = findLineups(chess, 'w');
    expect(skewer?.kind).toBe('skewer');
    expect(skewer?.front.square).toBe('e5');
    expect(skewer?.back.square).toBe('e8');
  });

  it('ignores pieces of equal value', () => {
    const chess = new Chess('k3r3/8/8/4r3/8/8/8/K3R3 w - - 0 1');
    expect(findLineups(chess, 'w')).toEqual([]);
  });

  it("ignores a line whose first piece is the slider's own", () => {
    const chess = new Chess('k3r3/8/8/4N3/8/8/8/K3R3 w - - 0 1');
    expect(findLineups(chess, 'w')).toEqual([]);
  });
});

describe('pendingWin', () => {
  it('is true when the line ends with the attacker able to win the piece', () => {
    // After Re5 the rook attacks the undefended knight on a5.
    const fen = '4k3/8/8/n7/8/8/8/K3R3 w - - 0 1';
    expect(pendingWin(fen, ['e1e5'], ['a5' as Square], 4, 2)).toBe(true);
  });

  it('is false when the piece is defended well enough', () => {
    const fen = '4k3/8/1p6/n7/8/8/8/K3R3 w - - 0 1';
    expect(pendingWin(fen, ['e1e5'], ['a5' as Square], 4, 2)).toBe(false);
  });
});

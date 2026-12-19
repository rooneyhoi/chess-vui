import { describe, expect, it } from 'vitest';
import { consequence } from '../src/analysis/consequence';

describe('consequence', () => {
  it('names the piece the player loses when nothing is taken back', () => {
    // White just played Nf2; the queen on h2 takes it and nothing recaptures.
    const fenAfter = '4k3/8/8/8/8/8/5N1q/2K5 b - - 1 1';
    expect(consequence(fenAfter, ['Qxf2', 'Kb1'])).toEqual({
      mate: false,
      net: 3,
      lost: { piece: 'N', square: 'f2' },
    });
  });

  it('counts a recapture the line was cut off before', () => {
    // The queen takes the knight on f3, but the bishop on e2 takes the queen next.
    const fenAfter = '4k3/8/8/8/8/5N2/4B3/4K2q b - - 0 1';
    expect(consequence(fenAfter, ['Qxf3'])).toBeNull();
  });

  it('reports a net loss after an exchange without naming a single piece', () => {
    // Bxd3 takes a rook (5), cxd3 takes the bishop back (3): two points down.
    const fenAfter = '6k1/8/8/1b6/8/3R4/2P5/6K1 b - - 0 1';
    expect(consequence(fenAfter, ['Bxd3', 'cxd3'])).toEqual({
      mate: false,
      net: 2,
      lost: undefined,
    });
  });

  it('reports a checkmate against the player', () => {
    // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7#
    const fenAfter = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    expect(consequence(fenAfter, ['Qxf7#'])).toMatchObject({ mate: true });
  });

  it('says nothing when the reply costs nothing', () => {
    const fenAfter = 'rnbqkbnr/pppppppp/8/8/8/7P/PPPPPPP1/RNBQKBNR b KQkq - 0 1';
    expect(consequence(fenAfter, ['e5', 'Nf3', 'Nc6'])).toBeNull();
  });

  it('says nothing for an even trade', () => {
    // Nxc3 takes a bishop, bxc3 takes the knight.
    const fenAfter = '4k3/8/8/8/4n3/2B5/1P6/4K3 b - - 0 1';
    expect(consequence(fenAfter, ['Nxc3', 'bxc3'])).toBeNull();
  });

  it('is null for an empty, illegal or unreadable line', () => {
    const fenAfter = 'rnbqkbnr/pppppppp/8/8/8/7P/PPPPPPP1/RNBQKBNR b KQkq - 0 1';
    expect(consequence(fenAfter, [])).toBeNull();
    expect(consequence(fenAfter, ['Qxh1'])).toBeNull();
    expect(consequence('', ['e5'])).toBeNull();
  });
});

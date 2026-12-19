import { describe, expect, it } from 'vitest';
import { describeEval } from '../src/ui/evalbar';

describe('describeEval', () => {
  it("shows White's point of view whoever is to move", () => {
    const white = describeEval({ kind: 'cp', value: 150 }, 'white');
    const black = describeEval({ kind: 'cp', value: -150 }, 'black');
    expect(white.label).toBe('+1.5');
    expect(black.label).toBe('+1.5');
    expect(white.share).toBeCloseTo(black.share, 10);
    expect(white.whiteAhead).toBe(true);
  });

  it('gives Black the bar when Black is better', () => {
    const e = describeEval({ kind: 'cp', value: 300 }, 'black');
    expect(e.label).toBe('−3.0');
    expect(e.whiteAhead).toBe(false);
    expect(e.share).toBeLessThan(0.5);
  });

  it('is in the middle when equal, and flags it as even', () => {
    const e = describeEval({ kind: 'cp', value: 0 }, 'white');
    expect(e.share).toBe(0.5);
    expect(e.label).toBe('0.0');
    expect(e.even).toBe(true);
    expect(describeEval({ kind: 'cp', value: 25 }, 'white').even).toBe(false);
  });

  it('grows with the advantage but never reaches the edge for a plain score', () => {
    const shares = [0, 100, 300, 600, 1500].map(
      (cp) => describeEval({ kind: 'cp', value: cp }, 'white').share,
    );
    for (let i = 1; i < shares.length; i++)
      expect(shares[i]).toBeGreaterThan(shares[i - 1] as number);
    expect(shares.at(-1)).toBeLessThan(1);
  });

  it('drops the decimal for large scores', () => {
    expect(describeEval({ kind: 'cp', value: 1250 }, 'white').label).toBe('+13');
  });

  it('fills the bar for a forced mate, for the right side', () => {
    expect(describeEval({ kind: 'mate', value: 3 }, 'white')).toMatchObject({
      share: 1,
      label: 'M3',
    });
    expect(describeEval({ kind: 'mate', value: 3 }, 'black')).toMatchObject({
      share: 0,
      label: '−M3',
    });
    expect(describeEval({ kind: 'mate', value: -2 }, 'white')).toMatchObject({
      share: 0,
      label: '−M2',
    });
    expect(describeEval({ kind: 'mate', value: -2 }, 'black')).toMatchObject({
      share: 1,
      label: 'M2',
    });
  });

  it('reads a finished game: the side to move is the one that is mated', () => {
    expect(describeEval({ kind: 'mate', value: 0 }, 'black')).toMatchObject({
      share: 1,
      label: '1–0',
    });
    expect(describeEval({ kind: 'mate', value: 0 }, 'white')).toMatchObject({
      share: 0,
      label: '0–1',
    });
  });
});

import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';

describe('smoke', () => {
  it('chess.js loads and plays a legal move', () => {
    const game = new Chess();
    game.move('e4');
    expect(game.fen()).toContain('4P3');
  });
});

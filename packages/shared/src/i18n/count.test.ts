import { describe, expect, it } from 'vitest';
import { tCount } from './cs.js';

describe('počet ve správném českém tvaru', () => {
  it('1 hráč, 2 až 4 hráči, jinak hráčů', () => {
    expect([0, 1, 2, 4, 5, 12].map((n) => tCount('lobby.playersCount', n))).toEqual(['0 hráčů', '1 hráč', '2 hráči', '4 hráči', '5 hráčů', '12 hráčů']);
  });
});

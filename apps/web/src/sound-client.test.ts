import { describe, expect, it } from 'vitest';
import { quickSounds } from './sound-client';

const s = (id: string, favorite: boolean, lastUsedAt: number | null) => ({ id, favorite, lastUsedAt });

describe('rychlý řádek zvukových emotikon (oblíbené a historie použitých)', () => {
  it('nejdřív oblíbené, potom naposledy použité od nejnovější', () => {
    const list = [s('a', false, 10), s('b', true, null), s('c', false, 30), s('d', false, null), s('e', true, 5)];
    expect(quickSounds(list, 6).map((x) => x.id)).toEqual(['b', 'e', 'c', 'a']);
  });
  it('počet omezuje nastavení; nula znamená žádné ikony', () => {
    const list = [s('a', false, 10), s('b', false, 20), s('c', false, 30)];
    expect(quickSounds(list, 2).map((x) => x.id)).toEqual(['c', 'b']);
    expect(quickSounds(list, 0)).toEqual([]);
  });
  it('bez oblíbených i bez historie nabídne první dostupné zvuky', () => {
    const list = [s('a', false, null), s('b', false, null), s('c', false, null)];
    expect(quickSounds(list, 2).map((x) => x.id)).toEqual(['a', 'b']);
  });
});

import { describe, expect, it } from 'vitest';
import { VOTE_ICON, voteMark, voteRows } from './run-it';

describe('hlasování o run it twice: přehled hlasujících', () => {
  it('stav hlasujícího: souhlasí, nesouhlasí, přemýšlí (dokud se hlasuje), nestihl (po uzavření)', () => {
    expect(voteMark({ userId: 'a', vote: true }, true)).toBe('yes');
    expect(voteMark({ userId: 'a', vote: false }, true)).toBe('no');
    expect(voteMark({ userId: 'a', vote: null }, true)).toBe('wait');
    expect(voteMark({ userId: 'a', vote: null }, false)).toBe('silent');
    expect(voteMark({ userId: 'a', vote: true }, false)).toBe('yes');
  });
  it('řádky jdou podle sedadel a nesou jméno od stolu', () => {
    const seats = [
      { seat: 5, playerId: 'c', name: 'Cyril' },
      { seat: 1, playerId: 'a', name: 'Alena' },
      { seat: 3, playerId: 'b', name: 'Bob' },
    ];
    const rows = voteRows([{ userId: 'c', vote: null }, { userId: 'b', vote: false }, { userId: 'a', vote: true }], true, seats);
    expect(rows).toEqual([
      { userId: 'a', name: 'Alena', mark: 'yes' },
      { userId: 'b', name: 'Bob', mark: 'no' },
      { userId: 'c', name: 'Cyril', mark: 'wait' },
    ]);
  });
  it('hlasující, který už u stolu nesedí, je na konci s otazníkem místo jména', () => {
    const rows = voteRows([{ userId: 'x', vote: null }, { userId: 'a', vote: true }], false, [{ seat: 0, playerId: 'a', name: 'Alena' }]);
    expect(rows.map((r) => `${r.name}:${r.mark}`)).toEqual(['Alena:yes', '?:silent']);
  });
  it('každý stav má vlastní symbol', () => {
    expect(new Set(Object.values(VOTE_ICON)).size).toBe(4);
  });
});

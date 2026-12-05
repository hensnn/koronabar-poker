import { describe, expect, it } from 'vitest';
import type { TableView } from '@kb/game-core';
import { canMarkCards, canShowCardsNow, marksFor, markToSend, toggleMark } from './show-mark';

// Owner's request (5. 12. 2026): a player marks a card during the hand and it is revealed as soon as showing is allowed.
const view = (over: Record<string, unknown> = {}, mine: Record<string, unknown> = {}, others: Record<string, unknown>[] = [{}]): TableView =>
  ({
    handId: 'h1',
    winners: null,
    info: { showCards: true, showCardsFolded: false },
    seats: [{ playerId: 'me', seat: 0, hasCards: true, cards: ['As', 'Kd'], status: 'active', ...mine }, ...others.map((o, i) => ({ playerId: `p${i}`, seat: i + 1, hasCards: true, cards: null, status: 'active', ...o }))],
    ...over,
  }) as unknown as TableView;

describe('karty označené předem k ukázání', () => {
  it('klepnutí kartu označí, druhé klepnutí označení zruší; bez označené karty nezbude nic', () => {
    const one = toggleMark(null, 'h1', 1);
    expect(one).toEqual({ handId: 'h1', cards: [false, true] });
    const both = toggleMark(one, 'h1', 0);
    expect(both).toEqual({ handId: 'h1', cards: [true, true] });
    expect(toggleMark(both, 'h1', 1)).toEqual({ handId: 'h1', cards: [true, false] });
    expect(toggleMark(one, 'h1', 1)).toBeNull();
  });

  it('označení platí jen pro handu, ve které vzniklo (do další handy se nepřenáší)', () => {
    const mark = { handId: 'h1', cards: [true, false] as [boolean, boolean] };
    expect(marksFor(mark, 'h1')).toEqual([true, false]);
    expect(marksFor(mark, 'h2')).toEqual([false, false]);
    expect(marksFor(mark, null)).toEqual([false, false]);
    expect(marksFor(null, 'h1')).toEqual([false, false]);
    // první klepnutí v nové handě začíná od nuly, staré označení se nepřičte
    expect(toggleMark(mark, 'h2', 1)).toEqual({ handId: 'h2', cards: [false, true] });
  });

  it('pošle se jen to, co je označené a ještě neukázané', () => {
    expect(markToSend([true, true])).toBe('both');
    expect(markToSend([true, false])).toBe(0);
    expect(markToSend([false, true])).toBe(1);
    expect(markToSend([false, false])).toBeNull();
    expect(markToSend([true, true], ['As', null])).toBe(1);
    expect(markToSend([true, false], ['As', null])).toBeNull();
    expect(markToSend([true, true], [null, null])).toBe('both');
  });

  it('označovat jde jen v rozehrané handě, s kartami v ruce a u stolu, kde se karty smí ukazovat', () => {
    expect(canMarkCards(view(), 'me')).toBe(true);
    expect(canMarkCards(view({ winners: [{ seat: 0, amount: 10 }] }), 'me')).toBe(false);
    expect(canMarkCards(view({ handId: null }), 'me')).toBe(false);
    expect(canMarkCards(view({ info: { showCards: false } }), 'me')).toBe(false);
    expect(canMarkCards(view({}, { hasCards: false, cards: null }), 'me')).toBe(false);
    // složený hráč karty dál drží, označit si je smí i po foldu
    expect(canMarkCards(view({}, { status: 'folded' }), 'me')).toBe(true);
    // po handě bez showdownu se ukážou i jemu
    expect(canShowCardsNow(view({ winners: [{ seat: 1, amount: 10 }] }, { status: 'folded' }), 'me')).toBe(true);
    // divák ani cizí hráč si nic neoznačí
    expect(canMarkCards(view(), 'nekdo')).toBe(false);
    expect(canMarkCards(view(), undefined)).toBe(false);
  });

  it('ukázat jde až po handě: bez showdownu kdokoli s kartami, po showdownu jen složený u stolu, který to dovoluje', () => {
    const won = { winners: [{ seat: 0, amount: 10 }] };
    expect(canShowCardsNow(view(), 'me')).toBe(false);
    expect(canShowCardsNow(view(won), 'me')).toBe(true);
    expect(canShowCardsNow(view({ ...won, info: { showCards: false } }), 'me')).toBe(false);
    expect(canShowCardsNow(view(won, { hasCards: false }), 'me')).toBe(false);
    // showdown: soupeřovy karty jsou vidět
    const showdown = [{ cards: ['2c', '2d'] }];
    expect(canShowCardsNow(view(won, {}, showdown), 'me')).toBe(false);
    expect(canShowCardsNow(view(won, { status: 'folded' }, showdown), 'me')).toBe(false);
    expect(canShowCardsNow(view({ ...won, info: { showCards: true, showCardsFolded: true } }, { status: 'folded' }, showdown), 'me')).toBe(true);
    expect(canShowCardsNow(view({ ...won, info: { showCards: true, showCardsFolded: true } }, {}, showdown), 'me')).toBe(false);
  });
});

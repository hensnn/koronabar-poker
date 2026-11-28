import { describe, expect, it } from 'vitest';
import type { TableView } from '@kb/game-core';
import { handRunning, ownCardsAllowed, snapshotScene } from './snapshot';

const seat = (n: number, over: Record<string, unknown> = {}) => ({ seat: n, playerId: `u${n}`, name: `Hráč ${n}`, stack: 1000, bet: 0, status: 'active', isDealer: false, cards: null, hasCards: true, timeBank: 0, ...over });
const viewOf = (over: Partial<TableView> = {}): TableView =>
  ({
    handId: 'h1',
    handNumber: 7,
    street: 'FLOP',
    board: ['As', 'Kh', '5d'],
    buttonSeat: 1,
    actingSeat: 2,
    seats: [seat(0, { cards: ['Qs', 'Qh'], bet: 40 }), seat(1), seat(2, { status: 'folded', hasCards: false })],
    totalPot: 200,
    winners: null,
    viewerSeat: 0,
    info: { seatCount: 6, smallBlind: 10, bigBlind: 20, tournament: true },
    ...over,
  }) as unknown as TableView;
const opts = { ownCards: true, inBb: false, title: 'Stůl', when: '28. 11. 21:00', viewerSeat: 0 };

describe('snímek stolu', () => {
  it('scéna popisuje stůl: board, pot, sázky, žetony, dealer, kdo je na tahu a kdo složil', () => {
    const s = snapshotScene(viewOf(), opts);
    expect(s.board).toEqual(['As', 'Kh', '5d']);
    expect(s.pot).toContain('200');
    expect(s.subtitle).toContain('7');
    expect(s.subtitle).toContain('10/20');
    const [me, b, c] = s.seats;
    expect(me).toMatchObject({ name: 'Hráč 0', mine: true, bet: '40', stack: '1000', state: 'active' });
    expect(b).toMatchObject({ dealer: true, bet: null });
    expect(c).toMatchObject({ state: 'folded', acting: true, cards: [] });
  });

  it('cizí karty jsou na snímku jen tehdy, když je stůl ukázal; jinak rub', () => {
    const hidden = snapshotScene(viewOf(), opts);
    expect(hidden.seats[1]!.cards).toEqual([null, null]);
    const shown = snapshotScene(viewOf({ winners: [{ seat: 1, amount: 200, hand: null }], seats: [seat(0, { cards: ['Qs', 'Qh'] }), seat(1, { cards: ['Ad', 'Ac'] }), seat(2, { status: 'folded', hasCards: false })] as never }), opts);
    expect(shown.seats[1]!.cards).toEqual(['Ad', 'Ac']);
    expect(shown.seats[1]!.won).toBe('+200');
    // dobrovolně ukázaná jedna karta po handě
    const exposed = snapshotScene(viewOf({ seats: [seat(0), seat(1, { exposed: ['7c', null] })] as never }), opts);
    expect(exposed.seats[1]!.cards).toEqual(['7c', null]);
  });

  it('vlastní karty: na přání ano, bez přání rub', () => {
    expect(snapshotScene(viewOf(), opts).seats[0]!.cards).toEqual(['Qs', 'Qh']);
    expect(snapshotScene(viewOf(), { ...opts, ownCards: false }).seats[0]!.cards).toEqual([null, null]);
  });

  // The picture for the chat goes to the other players at the table: during a live hand it must never carry my hole cards.
  it('do chatu se během rozehrané handy moje karty nedostanou; po skončení handy a v uloženém obrázku ano', () => {
    const live = viewOf();
    const done = viewOf({ winners: [] as never });
    expect(handRunning(live)).toBe(true);
    expect(handRunning(done)).toBe(false);
    expect(handRunning(viewOf({ handId: null }))).toBe(false);
    expect(ownCardsAllowed(live, true, true)).toBe(false);
    expect(ownCardsAllowed(live, true, false)).toBe(true);
    expect(ownCardsAllowed(done, true, true)).toBe(true);
    expect(ownCardsAllowed(done, false, true)).toBe(false);
    const forChat = snapshotScene(live, { ...opts, ownCards: ownCardsAllowed(live, true, true) });
    expect(forChat.seats[0]!.cards).toEqual([null, null]);
    expect(JSON.stringify(forChat)).not.toContain('Qs');
  });

  it('divák nemá žádné „moje“ sedadlo a vidí jen ruby', () => {
    const s = snapshotScene(viewOf({ viewerSeat: null, seats: [seat(0), seat(1)] as never }), opts);
    expect(s.seats.some((x) => x.mine)).toBe(false);
    expect(s.seats.every((x) => x.cards.every((c) => c === null))).toBe(true);
  });
});

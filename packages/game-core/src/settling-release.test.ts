// The time between the showdown and the pot transfer (cards on display, players choosing show/muck) belongs to the hand:
// nothing may start the next hand before the running one is fully settled (rake, bonuses, `handFinished`), even when the
// table is released from a pause in that very moment and the pause between hands is set shorter than the showdown.
import { describe, expect, it } from 'vitest';
import { accounts, CashService, Ledger } from '@kb/ledger';
import { createDefaultRegistry } from '@kb/shared';
import { FakeClock } from './clock.js';
import { TableActor, type TableEvent } from './table-actor.js';

const reg = createDefaultRegistry();

function make(over: Record<string, number | boolean | string> = {}, seed = 1) {
  const clock = new FakeClock();
  const ledger = new Ledger();
  const cash = new CashService(ledger);
  const settings = { ...reg.defaults(), 'cash.minBuyInBb': 10, 'time.betweenHandsMs': 300, 'time.showdownMs': 4000, 'time.potToWinnerMs': 500, 'odds.enabled': false, 'rake.enabled': true, 'rake.percent': 5, 'rake.cap': 0, ...over };
  const events: TableEvent[] = [];
  let n = seed;
  const rnd = () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const actor = new TableActor({ tableId: 't', settings: () => settings, clock, cash, randomProvider: rnd, onEvent: (e) => events.push(e) });
  ['a', 'b', 'c'].forEach((p, i) => {
    cash.mint(p, 100_000, `m-${p}`);
    actor.join(p, p.toUpperCase(), i, 1000);
  });
  clock.advance(300);
  /** Everybody checks or calls until the hand reaches the showdown. */
  const toShowdown = () => {
    for (let i = 0; i < 40 && actor.currentPhase() === 'hand'; i++) {
      const v = actor.viewFor(null);
      const p = v.seats.find((s) => s.seat === v.actingSeat)?.playerId;
      if (!p) break;
      const legal = actor.viewFor(p).legal!;
      actor.act(p, legal.canCheck ? { type: 'check' } : { type: 'call' });
    }
  };
  const sound = () => {
    expect(actor.hasError()).toBeNull();
    expect(ledger.balance(accounts.table('t'))).toBe(actor.totalChips());
  };
  return { clock, ledger, actor, events, toShowdown, sound };
}

describe('uvolnění stolu během ukazování výsledku handy', () => {
  for (const [name, over] of [
    ['showdown delší než pauza mezi handami', {}],
    ['hráči volí ukázat / muck', { 'special.muckAllowed': true, 'time.showdownChoiceMs': 6000, 'time.showdownMs': 1000 }],
  ] as const) {
    it(`${name}: další handa nezačne, dokud není ta rozehraná celá vyúčtovaná`, () => {
      for (let seed = 1; seed <= 5; seed++) {
        const m = make(over, seed);
        const first = m.actor.viewFor(null).handId;
        m.toShowdown();
        expect(m.actor.currentPhase()).toBe('pause');
        expect(m.events.some((e) => e.type === 'handFinished')).toBe(false);
        // the table is paused and released while the result is on display (director's pause, end of a rebuy decision…)
        m.actor.hold();
        m.clock.advance(50);
        m.actor.release();
        const order: string[] = [];
        let seen = m.events.length;
        for (let i = 0; i < 200; i++) {
          m.clock.advance(100);
          for (const e of m.events.slice(seen)) if (e.type === 'handStart' || e.type === 'handFinished' || e.type === 'rake') order.push(`${e.type}:${'handId' in e ? e.handId : ''}`);
          seen = m.events.length;
          m.sound();
          if (order.some((x) => x.startsWith('handStart'))) break;
        }
        const started = order.findIndex((x) => x.startsWith('handStart'));
        expect(started, `seed ${seed}: ${order.join(' ')}`).toBeGreaterThan(-1);
        // the first hand was closed (and its rake taken) before the next one was dealt
        expect(order.slice(0, started), `seed ${seed}: ${order.join(' ')}`).toContain(`handFinished:${first}`);
        expect(order.slice(0, started).some((x) => x === `rake:${first}`), `seed ${seed}: ${order.join(' ')}`).toBe(true);
        expect(m.actor.currentPhase()).toBe('hand');
      }
    });
  }
});

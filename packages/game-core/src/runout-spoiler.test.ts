// All-in with cards still to come: nothing that leaves the table (hand result for the chat and the hand history, rake,
// jackpot, chips for the tournament standings) may give the outcome away before the table itself shows the winners.
import { describe, expect, it } from 'vitest';
import { CashService, Ledger } from '@kb/ledger';
import { createDefaultRegistry } from '@kb/shared';
import { FakeClock } from './clock.js';
import { TableActor, type TableEvent } from './table-actor.js';

const reg = createDefaultRegistry();
const SPOILERS = new Set(['handEnd', 'rake', 'jackpot', 'bonus', 'bust']);

function make(over: Record<string, number | boolean | string> = {}, seed = 1) {
  const clock = new FakeClock();
  const cash = new CashService(new Ledger());
  const settings = { ...reg.defaults(), 'cash.minBuyInBb': 10, 'time.betweenHandsMs': 100, 'time.showdownMs': 100, 'time.potToWinnerMs': 100, 'time.allInRunoutDelayMs': 50, 'time.allInRiverDramaMs': 50, 'time.runItDelayMs': 50, 'time.runItResultMs': 50, 'odds.enabled': false, ...over };
  const events: TableEvent[] = [];
  let n = seed;
  const rnd = () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const actor = new TableActor({ tableId: 't', settings: () => settings, clock, cash, randomProvider: rnd, onEvent: (e) => events.push(e) });
  ['a', 'b', 'c'].forEach((p, i) => {
    cash.mint(p, 100_000, `m-${p}`);
    actor.join(p, p.toUpperCase(), i, 600 + i * 150);
  });
  clock.advance(100);
  const allIn = () => {
    for (let i = 0; i < 12 && actor.currentPhase() === 'hand'; i++) {
      const v = actor.viewFor(null);
      const p = v.seats.find((s) => s.seat === v.actingSeat)?.playerId;
      if (!p) break;
      const legal = actor.viewFor(p).legal!;
      actor.act(p, legal.callAmount > 0 && legal.callAmount >= legal.maxRaiseTo ? { type: 'call' } : { type: 'allIn' });
    }
  };
  return { clock, actor, events, allIn };
}

describe('all-in s dokládáním karet neprozradí výsledek předem', () => {
  for (const [name, over] of [
    ['běžná hra', {}],
    ['rake a jackpot', { 'rake.enabled': true, 'rake.percent': 5, 'rake.cap': 0, 'rake.jackpotPercent': 50, 'jackpot.highHandEnabled': true, 'jackpot.royalFlushEnabled': true }],
    ['run it twice', { 'special.runItTwice': true, 'special.runItTimes': 2 }],
  ] as const) {
    it(`${name}: výsledek handy, rake ani žetony pro pořadí neodejdou dřív, než stůl ukáže výherce`, () => {
      let checked = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const m = make(over, seed);
        const start = Object.fromEntries(['a', 'b', 'c'].map((u) => [u, m.actor.chipsOf(u)]));
        const handId = m.actor.viewFor(null).handId;
        m.allIn();
        if (m.actor.currentPhase() !== 'runout') continue;
        let hidden = 0;
        for (let i = 0; i < 400 && m.actor.viewFor(null).handId === handId; i++) {
          const v = m.actor.viewFor(null);
          if (v.vote?.status === 'open') for (const u of ['a', 'b', 'c']) try { m.actor.voteRunIt(u, true); } catch { /* not a voter */ }
          if (v.winners === null) {
            hidden++;
            expect(m.actor.outcomeHidden()).toBe(true);
            expect(m.events.filter((e) => SPOILERS.has(e.type)).map((e) => e.type), `seed ${seed}`).toEqual([]);
            for (const u of ['a', 'b', 'c']) expect(m.actor.publicChipsOf(u), `seed ${seed} ${u}`).toBe(start[u]);
          } else {
            expect(m.actor.outcomeHidden()).toBe(false);
            for (const u of ['a', 'b', 'c']) expect(m.actor.publicChipsOf(u)).toBe(m.actor.chipsOf(u));
          }
          m.clock.advance(10);
        }
        expect(hidden).toBeGreaterThan(3);
        // once revealed, everything arrives exactly once and in the order the hand history needs (result first, then rake)
        const types = m.events.map((e) => e.type);
        expect(types.filter((t) => t === 'handEnd')).toHaveLength(1);
        if (types.includes('rake')) expect(types.indexOf('handEnd')).toBeLessThan(types.indexOf('rake'));
        checked++;
      }
      expect(checked).toBeGreaterThan(3);
    });
  }
});

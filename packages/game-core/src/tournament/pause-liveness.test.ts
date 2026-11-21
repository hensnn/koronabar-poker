// Liveness under pauses: whatever moment the director pauses and resumes the tournament (mid-hand, during the showdown,
// while players choose show/muck, while somebody decides about a rebuy and the game waits for them), the table must
// neither stop with an error nor stay idle once nothing holds it any more.
import { describe, expect, it } from 'vitest';
import { CashService, Ledger, TournamentMoney } from '@kb/ledger';
import { createDefaultRegistry, resolveSettings } from '@kb/shared';
import { randomLegalAction, seededRandom } from '../bot.js';
import { FakeClock } from '../clock.js';
import { TableActor, type TableEvent } from '../table-actor.js';
import { Tournament, TournamentError } from './tournament.js';

const reg = createDefaultRegistry();

function run(seed: number, over: Record<string, number | boolean | string>) {
  const clock = new FakeClock();
  const ledger = new Ledger();
  const cash = new CashService(ledger);
  const money = new TournamentMoney(ledger);
  const settings = resolveSettings(reg, [
    {
      scope: 'global',
      values: { 'time.betweenHandsMs': 500, 'time.showdownMs': 2500, 'time.potToWinnerMs': 600, 'time.showdownChoiceMs': 6000, 'time.turnSeconds': 5, 'odds.enabled': false, 'tournament.buyIn': 100, 'tournament.fee': 10, 'tournament.startingStack': 600, 'tournament.levelMinutes': 1, 'tournament.targetMinutes': 20, ...over },
    },
  ]).values;
  const users = ['u1', 'u2', 'u3', 'u4', 'u5'];
  for (const u of users) cash.mint(u, 1_000_000, `mint-${u}`);
  const order: string[] = [];
  const tour = new Tournament({ id: 'T', settings: () => settings, clock, money });
  const table = new TableActor({
    tableId: 'T',
    tournament: true,
    settings: () => tour.tableSettings(),
    clock,
    cash,
    randomProvider: seededRandom(seed),
    onEvent: (e: TableEvent) => {
      if (e.type === 'handStart' || e.type === 'handFinished') order.push(`${e.type}:${e.handId}`);
      tour.onTableEvent(e);
    },
  });
  tour.attachTable(table);
  users.forEach((u) => tour.register(u, u));
  tour.start();
  const rnd = seededRandom(seed + 77);
  const tryIt = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      if (!(e instanceof TournamentError)) throw e;
    }
  };
  let idleSince: number | null = null;
  let worstIdle = 0;
  let pauses = 0;
  for (let step = 0; step < 60_000 && tour.state().status === 'running'; step++) {
    const st = tour.state();
    const v = table.viewFor(null);
    if (table.currentPhase() === 'hand' && v.actingSeat !== null) {
      const p = v.seats.find((s) => s.seat === v.actingSeat)!;
      const legal = table.viewFor(p.playerId).legal;
      if (legal && rnd() < 0.9) table.act(p.playerId, randomLegalAction(legal, rnd));
    }
    for (const p of st.players) if (p.status === 'deciding' && rnd() < 0.15) tryIt(() => (rnd() < 0.8 ? tour.rebuy(p.userId) : tour.declineDecision(p.userId)));
    // the director pauses at a random moment and resumes a moment later
    if (!st.paused && rnd() < 0.05) {
      tryIt(() => tour.pause());
      pauses++;
    } else if (st.paused && rnd() < 0.3) tryIt(() => tour.resume());
    clock.advance(100 + Math.floor(rnd() * 400));
    expect(table.hasError(), `seed ${seed}: ${String((table.hasError() as Error | null)?.stack)}`).toBeNull();
    // nothing holds the game, yet the table neither plays nor has the next hand planned
    const now = tour.state();
    const blocked = now.status !== 'running' || !!now.paused || !!now.onBreak || !!now.breakPending || now.players.some((p) => p.status === 'deciding');
    const withChips = table.playersSeated().filter((s) => s.mode !== 'leaving' && s.chips + s.pendingChips > 0).length;
    const dead = !blocked && table.currentPhase() === 'idle' && table.viewFor(null).nextHandAt === null && withChips >= 2;
    if (dead) idleSince = idleSince ?? clock.now();
    else idleSince = null;
    if (idleSince !== null) worstIdle = Math.max(worstIdle, clock.now() - idleSince);
    expect(worstIdle, `seed ${seed}: stůl stojí, i když ho nic nedrží`).toBeLessThan(5000);
  }
  // every hand is closed before the next one is dealt
  for (let i = 0; i + 1 < order.length; i++) if (order[i]!.startsWith('handStart')) expect(order[i + 1], `seed ${seed}`).toBe(order[i]!.replace('handStart', 'handFinished'));
  return { status: tour.state().status, pauses, hands: order.filter((x) => x.startsWith('handStart')).length };
}

describe('turnaj: pauzy v libovolném okamžiku hru nezaseknou', () => {
  for (const [name, over] of [
    ['freezeout', {}],
    ['hra čeká na rozhodnutí o rebuy', { 'tournament.rebuyEnabled': true, 'tournament.rebuyUntilLevel': 3, 'tournament.rebuyHoldsGame': true, 'tournament.rebuyTimerStops': true, 'tournament.rebuyDecisionSeconds': 10 }],
    ['rebuy bez čekání hry, run it twice a rabbit hunt', { 'tournament.rebuyEnabled': true, 'tournament.rebuyUntilLevel': 2, 'special.runItTwice': true, 'special.runItVoteSeconds': 3, 'special.rabbitHunt': true, 'special.rabbitHuntSeconds': 3 }],
    ['přestávky po každém levelu', { 'tournament.breakEveryLevels': 1, 'tournament.breakMinutes': 1 }],
  ] as const) {
    it(name, () => {
      let pauses = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const r = run(seed, over);
        expect(r.status, `seed ${seed}`).toBe('finished');
        pauses += r.pauses;
      }
      expect(pauses).toBeGreaterThan(8);
    });
  }
});

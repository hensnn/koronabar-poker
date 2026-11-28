import { describe, expect, it } from 'vitest';
import { accounts, CashService, Ledger, TournamentMoney } from '@kb/ledger';
import { createDefaultRegistry, resolveSettings, type SettingValues } from '@kb/shared';
import { randomLegalAction, seededRandom } from '../bot.js';
import { FakeClock } from '../clock.js';
import { TableActor } from '../table-actor.js';
import { poolPart, Tournament, TournamentError, type TournamentEvent } from './tournament.js';

const reg = createDefaultRegistry();
const WALLET = 10_000;

interface Harness {
  clock: FakeClock;
  ledger: Ledger;
  money: TournamentMoney;
  table: TableActor;
  tour: Tournament;
  settings: SettingValues;
  users: string[];
  events: TournamentEvent[];
  handStarts: number[];
  tableBlinds: () => number[];
}

function harness(over: Record<string, number | boolean | string> = {}, count = 6, seed = 1): Harness {
  const clock = new FakeClock();
  const ledger = new Ledger();
  const cash = new CashService(ledger);
  const money = new TournamentMoney(ledger);
  const settings = resolveSettings(reg, [
    {
      scope: 'global',
      values: {
        'time.betweenHandsMs': 100,
        'time.allInRunoutDelayMs': 50,
        'time.allInRiverDramaMs': 50,
        'time.showdownMs': 50,
        'time.potToWinnerMs': 50,
        'time.turnSeconds': 5,
        'odds.enabled': false,
        'tournament.buyIn': 100,
        'tournament.fee': 10,
        'tournament.startingStack': 1500,
        'tournament.levelMinutes': 1,
        'tournament.targetMinutes': 20,
        ...over,
      },
    },
  ]).values;
  const users = Array.from({ length: count }, (_, i) => `u${i + 1}`);
  for (const u of users) cash.mint(u, WALLET, `mint-${u}`);
  const events: TournamentEvent[] = [];
  const handStarts: number[] = [];
  const tour = new Tournament({ id: 'T', settings: () => settings, clock, money, onEvent: (e) => events.push(e) });
  const table = new TableActor({
    tableId: 'T',
    tournament: true,
    settings: () => tour.tableSettings(),
    clock,
    cash,
    randomProvider: seededRandom(seed),
    onEvent: (e) => {
      if (e.type === 'handStart') handStarts.push(clock.now());
      tour.onTableEvent(e);
    },
  });
  tour.attachTable(table);
  const tableBlinds = () => [Number(tour.tableSettings()['table.smallBlind']), Number(tour.tableSettings()['table.bigBlind'])];
  return { clock, ledger, money, table, tour, settings, users, events, handStarts, tableBlinds };
}

const allAccounts = (h: Harness) => [accounts.mint(), accounts.house(), accounts.fund('sezona'), accounts.fund('liga'), accounts.tournament('T'), accounts.bounty('T'), ...h.users.map(accounts.wallet)];

/** Chyba pravidel turnaje (ne programátorská) se při náhodném hraní ignoruje. */
const tryIt = (fn: () => void) => {
  try {
    fn();
  } catch (e) {
    if (!(e instanceof TournamentError)) throw e;
  }
};

/** Žetony, které turnaj dosud přidělil (podle zaplacených vstupů, rebuy a add-onů). */
function granted(h: Harness): number {
  const s = h.settings;
  const chips = { turnaj_buyin: Number(s['tournament.startingStack']), turnaj_rebuy: Number(s['tournament.rebuyChips']), turnaj_addon: Number(s['tournament.addonChips']) };
  const starts = h.tour.state().players.reduce((n, p) => n + p.entries * chips.turnaj_buyin, 0);
  return starts + h.tour.state().payments.filter((p) => !p.refunded && p.kind !== 'turnaj_buyin').reduce((n, p) => n + chips[p.kind], 0);
}

async function play(h: Harness, opts: { seed: number; maxSteps?: number; chaos?: boolean }) {
  const rnd = seededRandom(opts.seed);
  const max = opts.maxSteps ?? 30_000;
  for (let step = 0; step < max && h.tour.state().status === 'running'; step++) {
    const v = h.table.viewFor(null);
    if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
      const p = v.seats.find((s) => s.seat === v.actingSeat)!;
      const legal = h.table.viewFor(p.playerId).legal;
      if (legal && rnd() < 0.85) h.table.act(p.playerId, randomLegalAction(legal, rnd));
    }
    if (opts.chaos) {
      for (const p of h.tour.state().players) {
        const r = rnd();
        if (p.status === 'deciding') {
          if (r < 0.3) tryIt(() => h.tour.rebuy(p.userId));
          else if (r < 0.4) tryIt(() => h.tour.reenter(p.userId));
        } else if (p.status === 'out' && r < 0.02) tryIt(() => h.tour.reenter(p.userId));
        else if (p.status === 'playing' && r < 0.03) tryIt(() => h.tour.addon(p.userId));
        else if (p.status === 'playing' && r < 0.05) tryIt(() => h.tour.rebuy(p.userId));
      }
    }
    h.clock.advance(Math.floor(rnd() * 3000));
    await Promise.resolve();
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
    expect(h.table.hasError(), String((h.table.hasError() as Error | null)?.stack)).toBeNull();
    if (h.tour.state().status === 'running') expect(h.table.totalChips()).toBe(granted(h));
    if (h.tour.state().status === 'running') {
      // Zůstatek účtu bounty = hlavy hráčů + nevylosované mystery hodnoty + nevyplacené odměny (+ případná nepřiřazená hodnota)
      const st = h.tour.state();
      const owned = st.players.reduce((n, p) => n + (p.head ?? 0) + (p.bountyUnpaid ?? 0), 0) + (st.bag ?? []).reduce((a, b) => a + b, 0);
      expect(h.money.bountyBank('T')).toBeGreaterThanOrEqual(owned);
    }
  }
  await Promise.resolve();
}

const registerAll = (h: Harness) => h.users.forEach((u) => h.tour.register(u, u));

describe('turnaj: registrace a peníze', () => {
  it('buy-in jde do prize poolu, poplatek herně; odhlášení před startem vrací vše', () => {
    const h = harness();
    h.tour.register('u1', 'u1');
    expect(h.ledger.balance(accounts.wallet('u1'))).toBe(WALLET - 110);
    expect(h.money.pool('T')).toBe(100);
    expect(h.ledger.balance(accounts.house())).toBe(10);
    expect(() => h.tour.register('u1', 'u1')).toThrow(TournamentError);
    h.tour.unregister('u1');
    expect(h.ledger.balance(accounts.wallet('u1'))).toBe(WALLET);
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.balance(accounts.house())).toBe(0);
  });

  it('bez peněz v peněžence se hráč nepřihlásí, turnaj se nespustí pod minimem', () => {
    const h = harness({ 'tournament.buyIn': 100_000 });
    expect(() => h.tour.register('u1', 'u1')).toThrow(/INSUFFICIENT_FUNDS/);
    expect(h.tour.state().players).toHaveLength(0);
    const g = harness();
    g.tour.register('u1', 'u1');
    expect(() => g.tour.start()).toThrow(/NOT_ENOUGH_PLAYERS/);
  });

  it('plný turnaj další přihlášku odmítne a může se spustit sám', () => {
    const h = harness({ 'table.seats': 3, 'tournament.autoStartWhenFull': true }, 4);
    h.tour.register('u1', 'u1');
    h.tour.register('u2', 'u2');
    h.tour.register('u3', 'u3');
    expect(h.tour.state().status).toBe('running');
    expect(() => h.tour.register('u4', 'u4')).toThrow(TournamentError);
  });


  describe('add-on: režim nabídky', () => {
    const base = { 'tournament.addonEnabled': true, 'tournament.addonFromLevel': 1, 'tournament.addonUntilLevel': 2, 'tournament.addonCost': 100, 'tournament.addonChips': 500, 'tournament.addonOfferSeconds': 30, 'tournament.levelMinutes': 1, 'tournament.breakEveryLevels': 0 };
    const toEndOfLevel = (h: Harness, level: number) => {
      // hodiny turnaje běží i bez hraní; level končí podle času
      for (let i = 0; i < 400 && h.tour.levelNumber() <= level; i++) h.clock.advance(1000);
    };

    it('režim „window“: tlačítko jen v okně, žádná nabídka', () => {
      const h = harness({ ...base, 'tournament.addonMode': 'window' });
      registerAll(h);
      h.tour.start();
      expect(h.tour.canAddon('u1')).toBe(true);
      toEndOfLevel(h, 2);
      expect(h.tour.addonOfferUntil()).toBeNull();
      expect(h.tour.canAddon('u1')).toBe(false);
    });

    it('režim „offer“: dřív nelze, po levelu se nabídne a vyprší', () => {
      const h = harness({ ...base, 'tournament.addonMode': 'offer' });
      registerAll(h);
      h.tour.start();
      expect(h.tour.canAddon('u1')).toBe(false);
      expect(() => h.tour.addon('u1')).toThrow(TournamentError);
      for (let i = 0; i < 400 && h.tour.addonOfferUntil() === null; i++) h.clock.advance(1000);
      expect(h.tour.addonOffered('u1')).toBe(true);
      expect(h.tour.canAddon('u1')).toBe(true);
      h.tour.addon('u1');
      expect(h.tour.canAddon('u1')).toBe(false);
      expect(h.tour.addonOffered('u1')).toBe(false);
      h.clock.advance(31_000);
      expect(h.tour.addonOfferUntil()).toBeNull();
      expect(h.tour.canAddon('u2')).toBe(false);
    });

    it('nabídka add-onu čeká, až se dohraje rozehraná handa', () => {
      const h = harness({ ...base, 'tournament.addonMode': 'offer' });
      registerAll(h);
      h.tour.start();
      h.table.stop(); // jen ruční události níže, bez vlastních hand stolu
      h.tour.onTableEvent({ type: 'handStart', handId: 'h1', handNumber: 1, buttonSeat: 0, players: [] } as never);
      for (let i = 0; i < 400 && h.tour.levelNumber() <= 2; i++) h.clock.advance(1000);
      expect(h.tour.levelNumber()).toBeGreaterThan(2); // level skončil uprostřed handy
      expect(h.tour.addonOfferUntil()).toBeNull(); // nabídka se zatím neukazuje
      h.tour.onTableEvent({ type: 'handEnd', handId: 'h1', board: [], winners: [], showdown: false, record: {} } as never);
      expect(h.tour.addonOfferUntil()).toBeNull(); // výsledek je znám, ale handa se ještě dokládá (run it twice, rabbit hunt…)
      h.tour.onTableEvent({ type: 'handFinished', handId: 'h1' } as never);
      expect(h.tour.addonOfferUntil()).not.toBeNull(); // až po úplném dohrání handy se nabídne
      expect(h.tour.addonOffered('u1')).toBe(true);
    });

    it('add-on: kdyby se rozehraná handa nedohrála, nabídka se ukáže po nastavené době', () => {
      const h = harness({ ...base, 'tournament.addonMode': 'offer', 'tournament.addonOfferMaxWaitSeconds': 60 });
      registerAll(h);
      h.tour.start();
      h.table.stop();
      h.tour.onTableEvent({ type: 'handStart', handId: 'h1', handNumber: 1, buttonSeat: 0, players: [] } as never);
      for (let i = 0; i < 400 && h.tour.levelNumber() <= 2; i++) h.clock.advance(1000);
      expect(h.tour.addonOfferUntil()).toBeNull();
      h.clock.advance(61_000);
      expect(h.tour.addonOfferUntil()).not.toBeNull();
    });

    it('režim „both“: odmítnutí nabídku skryje, koupě dřív se na konec neptá', () => {
      const h = harness({ ...base, 'tournament.addonMode': 'both' });
      registerAll(h);
      h.tour.start();
      h.tour.addon('u1');
      for (let i = 0; i < 400 && h.tour.addonOfferUntil() === null; i++) h.clock.advance(1000);
      expect(h.tour.addonOffered('u1')).toBe(false);
      expect(h.tour.addonOffered('u2')).toBe(true);
      h.tour.declineAddon('u2');
      expect(h.tour.addonOffered('u2')).toBe(false);
      expect(h.tour.canAddon('u2')).toBe(false);
      expect(() => h.tour.declineAddon('u2')).toThrow(TournamentError);
      expect(h.tour.addonOffered('u3')).toBe(true);
    });

  it('rebuy při stacku do konkrétní hranice (rebuyBelowChips), 0 = startovní stack', () => {
    const h = harness({ 'tournament.rebuyEnabled': true, 'tournament.rebuyWhen': 'belowStart', 'tournament.rebuyUntilLevel': 5, 'tournament.rebuyBelowChips': 1000 });
    registerAll(h);
    h.tour.start();
    // všichni mají startovní stack 1500: nad hranicí 1000 rebuy nejde
    expect(h.tour.canRebuy('u1')).toBe(false);
    const h2 = harness({ 'tournament.rebuyEnabled': true, 'tournament.rebuyWhen': 'belowStart', 'tournament.rebuyUntilLevel': 5 });
    registerAll(h2);
    h2.tour.start();
    // hranice 0 = startovní stack, a ten mají všichni právě teď
    expect(h2.tour.canRebuy('u1')).toBe(true);
  });



  // Owner's report (28. 11. 2026): a player who had just lost everything could buy a rebuy in the gap before the next deal.
  // The bust was then never processed and the winner got no bounty.
  describe('rebuy těsně po prohře všech žetonů', () => {
    const cfg = { 'tournament.rebuyEnabled': true, 'tournament.rebuyWhen': 'belowStart', 'tournament.rebuyUntilLevel': 9, 'tournament.rebuyMax': 9, 'tournament.bountyType': 'fixed', 'tournament.bountyPercent': 30 };
    const status = (h: Harness, u: string) => h.tour.state().players.find((p) => p.userId === u)!.status;
    const zeroFor = (h: Harness, loser: string) => {
      (h.table as unknown as { chipsOf: (u: string) => number }).chipsOf = (u) => (u === loser ? 0 : 1500);
      (h.table as unknown as { publicChipsOf: (u: string) => number }).publicChipsOf = (u) => (u === loser ? 0 : 1500);
    };

    it('s nulou žetonů před zpracováním vypadnutí rebuy nejde; po vypadnutí ano', () => {
      const h = harness(cfg);
      registerAll(h);
      h.tour.start();
      zeroFor(h, 'u1');
      expect(h.tour.canRebuy('u1')).toBe(false);
      expect(() => h.tour.rebuy('u1')).toThrow(TournamentError);
      expect(h.tour.state().players.find((p) => p.userId === 'u1')!.rebuys).toBe(0);
      // ostatní se startovním stackem dokoupit smějí (podmínku splňují)
      expect(h.tour.canRebuy('u2')).toBe(true);
      // vypadnutí se zpracuje: hráč rozhoduje a rebuy už jde
      h.tour.onTableEvent({ type: 'bust', players: [{ userId: 'u1', startStack: 3000 }], hand: [] } as never);
      expect(status(h, 'u1')).toBe('deciding');
      expect(h.tour.canRebuy('u1')).toBe(true);
      h.tour.rebuy('u1');
      expect(status(h, 'u1')).toBe('playing');
    });

    it('při skrytém dokládání karet se rozhoduje podle stacku, se kterým hráč do handy šel, takže se výsledek neprozradí', () => {
      const h = harness({ ...cfg, 'tournament.rebuyBelowChips': 1000 });
      registerAll(h);
      h.tour.start();
      const t = h.table as unknown as { chipsOf: (u: string) => number; publicChipsOf: (u: string) => number };
      // u1 šel do handy s 800 (pod hranicí) a ve skutečnosti už prohrál; u2 šel s 3000 (nad hranicí) a také prohrál
      t.chipsOf = (u) => (u === 'u1' || u === 'u2' ? 0 : 1500);
      t.publicChipsOf = (u) => (u === 'u1' ? 800 : u === 'u2' ? 3000 : 1500);
      expect(h.tour.canRebuy('u1')).toBe(true);
      expect(h.tour.canRebuy('u2')).toBe(false);
    });

    it('na skutečných hrách: kdo přijde o všechno, koupí rebuy až po vypadnutí, a každé vypadnutí vyplatí bounty', async () => {
      // Hranice 1 žeton: během hry nesplní podmínku nikdo, kdo má žetony. Dřív ji „splnil“ poražený s nulou před dalším rozdáním.
      const h = harness({ ...cfg, 'tournament.rebuyBelowChips': 1, 'tournament.fee': 0 }, 4, 21);
      registerAll(h);
      h.tour.start();
      const rnd = seededRandom(21);
      let early = 0;
      let afterBust = 0;
      for (let i = 0; i < 20_000 && h.tour.state().status === 'running' && afterBust < 6; i++) {
        const v = h.table.viewFor(null);
        if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
          const p = v.seats.find((s) => s.seat === v.actingSeat)!;
          const legal = h.table.viewFor(p.playerId).legal;
          if (legal) h.table.act(p.playerId, randomLegalAction(legal, rnd));
        }
        // každý hráč zkouší rebuy v každém okamžiku, tedy i v mezeře mezi koncem handy a dalším rozdáním
        for (const pl of h.tour.state().players) {
          const before = pl.status;
          try {
            h.tour.rebuy(pl.userId);
            if (before === 'deciding') afterBust++;
            else early++;
          } catch (e) {
            if (!(e instanceof TournamentError)) throw e;
          }
        }
        h.clock.advance(Math.floor(rnd() * 400));
        await Promise.resolve();
      }
      expect(afterBust).toBeGreaterThanOrEqual(6);
      expect(early).toBe(0);
      // každé vypadnutí (i to s následným rebuy) vyplatilo bounty tomu, kdo hráče porazil
      const knockouts = h.events.filter((e) => (e as { type: string }).type === 'knockout').length;
      expect(knockouts).toBeGreaterThanOrEqual(afterBust);
      // a každé vypadnutí ohlásilo, kdo hráče o žetony připravil (podklad pro odměny na hlavu „při každém vypadnutí“)
      const busted = h.events.filter((e): e is Extract<TournamentEvent, { type: 'busted' }> => e.type === 'busted');
      expect(busted.length).toBeGreaterThanOrEqual(afterBust);
      expect(busted.every((e) => e.by.length > 0 && e.by.every((k) => k.userId !== e.userId))).toBe(true);
      expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
    });
  });

  describe('události pro animace: hodnoty podle nastavení hry', () => {
    it('rebuy, add-on a nový vstup nesou počet žetonů a cenu z nastavení této hry', () => {
      const h = harness({ 'tournament.rebuyEnabled': true, 'tournament.rebuyWhen': 'busted', 'tournament.rebuyUntilLevel': 9, 'tournament.rebuyChips': 2222, 'tournament.rebuyCost': 70, 'tournament.addonEnabled': true, 'tournament.addonMode': 'window', 'tournament.addonFromLevel': 1, 'tournament.addonUntilLevel': 9, 'tournament.addonChips': 777, 'tournament.addonCost': 55, 'tournament.reentryEnabled': true, 'tournament.reentryMax': 2, 'tournament.lateRegLevels': 9, 'tournament.startingStack': 1500, 'tournament.buyIn': 100 });
      registerAll(h);
      h.tour.start();
      h.tour.addon('u2');
      h.tour.onTableEvent({ type: 'bust', players: [{ userId: 'u1', startStack: 100 }], hand: [] } as never);
      h.tour.rebuy('u1');
      h.tour.onTableEvent({ type: 'bust', players: [{ userId: 'u3', startStack: 100 }], hand: [] } as never);
      h.tour.reenter('u3');
      const fx = h.events.filter((e) => e.type === 'rebuy' || e.type === 'addon' || e.type === 'reentry');
      expect(fx).toEqual([
        { type: 'addon', userId: 'u2', name: 'u2', chips: 777, cost: 55 },
        { type: 'rebuy', userId: 'u1', name: 'u1', chips: 2222, cost: 70 },
        { type: 'reentry', userId: 'u3', name: 'u3', chips: 1500, cost: 100 },
      ]);
    });
  });
  describe('rebuy má přednost před add-onem', () => {
    const cfg = { 'tournament.addonEnabled': true, 'tournament.addonFromLevel': 1, 'tournament.addonUntilLevel': 2, 'tournament.addonCost': 100, 'tournament.addonChips': 500, 'tournament.addonOfferSeconds': 30, 'tournament.levelMinutes': 1, 'tournament.breakEveryLevels': 0, 'tournament.addonMode': 'offer', 'tournament.rebuyEnabled': true, 'tournament.rebuyWhen': 'busted', 'tournament.rebuyUntilLevel': 9, 'tournament.rebuyDecisionSeconds': 600, 'tournament.rebuyWaitsForOffline': false };
    const bust = (h: Harness, u: string) => h.tour.onTableEvent({ type: 'bust', players: [{ userId: u, startStack: 100 }], hand: [] } as never);
    const status = (h: Harness, u: string) => h.tour.state().players.find((p) => p.userId === u)!.status;

    it('kdo při nabídce add-onu rozhoduje o rebuy, dostane add-on až po něm a s vlastním plným časem', () => {
      const h = harness(cfg);
      registerAll(h);
      h.tour.start();
      bust(h, 'u1');
      expect(status(h, 'u1')).toBe('deciding');
      for (let i = 0; i < 400 && h.tour.addonOfferUntil() === null; i++) h.clock.advance(1000);
      // ostatním se add-on nabídne hned, vypadávajícímu ne
      expect(h.tour.addonOffered('u2')).toBe(true);
      expect(h.tour.addonOffered('u1')).toBe(false);
      expect(h.tour.canAddon('u1')).toBe(false);
      // celé společné okno uplyne, hráč se stále rozhoduje o rebuy
      h.clock.advance(35_000);
      expect(h.tour.addonOfferUntil()).toBeNull();
      expect(status(h, 'u1')).toBe('deciding');
      h.tour.rebuy('u1', { busted: true });
      expect(status(h, 'u1')).toBe('playing');
      // po rebuy má vlastní okno na add-on
      expect(h.tour.addonOffered('u1')).toBe(true);
      expect(h.tour.addonOfferUntil('u1')).not.toBeNull();
      h.clock.advance(31_000);
      expect(h.tour.addonOffered('u1')).toBe(false);
    });

    describe('poslední level s rebuy i add-onem: vypadnutí se zpracuje až po konci handy', () => {
      const last = { ...cfg, 'tournament.rebuyUntilLevel': 2 };
      const handEvents = (h: Harness, ev: 'handStart' | 'handEnd' | 'handFinished') =>
        h.tour.onTableEvent(
          (ev === 'handStart'
            ? { type: 'handStart', handId: 'h1', handNumber: 1, buttonSeat: 0, players: [{ seat: 0, userId: 'u1', stack: 1500 }, { seat: 1, userId: 'u2', stack: 1500 }] }
            : ev === 'handEnd'
              ? { type: 'handEnd', handId: 'h1', board: [], winners: [], showdown: false, record: {} }
              : { type: 'handFinished', handId: 'h1' }) as never,
        );
      /** Stůl je zastavený (události posíláme ručně), žetony přidávat nemá kam. */
      const manualTable = (h: Harness) => {
        h.table.stop();
        (h.table as unknown as { addTournamentChips: () => void }).addTournamentChips = () => undefined;
      };
      /** Level 2 je rozehrán, skončí uprostřed handy; po ní se otevře nabídka add-onu a teprve potom se zpracuje vypadnutí. */
      const lastHand = (h: Harness) => {
        registerAll(h);
        h.tour.start();
        manualTable(h);
        for (let i = 0; i < 400 && h.tour.levelNumber() < 2; i++) h.clock.advance(1000);
        handEvents(h, 'handStart');
        for (let i = 0; i < 400 && h.tour.levelNumber() <= 2; i++) h.clock.advance(1000);
        expect(h.tour.levelNumber()).toBe(3); // level skončil, hráč vypadne až po jeho konci
        handEvents(h, 'handEnd');
        handEvents(h, 'handFinished');
      };

      it('hráč, který vypadl v handě posledního levelu s rebuy, dostane výběr rebuy a add-on až po něm', () => {
        const h = harness(last);
        lastHand(h);
        expect(h.tour.addonOffered('u2')).toBe(true);
        bust(h, 'u1');
        expect(status(h, 'u1')).toBe('deciding'); // ne vyřazen jen proto, že level mezitím skočil
        expect(h.tour.addonOffered('u1')).toBe(false);
        h.clock.advance(35_000); // společné okno add-onu uplyne, hráč se pořád rozhoduje o rebuy
        expect(status(h, 'u1')).toBe('deciding');
        h.tour.rebuy('u1');
        expect(status(h, 'u1')).toBe('playing');
        expect(h.tour.addonOffered('u1')).toBe(true);
        h.tour.addon('u1');
        expect(h.tour.state().players.find((p) => p.userId === 'u1')!.addon).toBe(true);
      });

      it('rebuy po posledním levelu s rebuy nejde pro ostatní, kteří nevypadli v handě z toho levelu', () => {
        const h = harness(last);
        lastHand(h);
        expect(h.tour.canRebuy('u2')).toBe(false); // level 3 je mimo okno rebuy
        expect(h.tour.canRebuy('u3')).toBe(false);
      });

      it('hráč s nulou žetonů, jehož vypadnutí se ještě nezpracovalo, add-on nevidí a dostane ho po rebuy', () => {
        const h = harness(last);
        const chips = (u: string) => (u === 'u1' ? 0 : 1500);
        (h.table as unknown as { chipsOf: (u: string) => number }).chipsOf = chips;
        lastHand(h);
        expect(h.tour.addonOffered('u1')).toBe(false);
        expect(h.tour.canAddon('u1')).toBe(false);
        expect(h.tour.addonOffered('u2')).toBe(true);
        bust(h, 'u1');
        h.clock.advance(35_000);
        expect(status(h, 'u1')).toBe('deciding');
        (h.table as unknown as { chipsOf: (u: string) => number }).chipsOf = () => 1500;
        h.tour.rebuy('u1');
        expect(h.tour.addonOffered('u1')).toBe(true);
      });

      it('kdo vypadne, když add-on nabídka už běží, dostane ji až po rozhodnutí o rebuy s vlastním časem', () => {
        const h = harness(last);
        lastHand(h);
        h.clock.advance(5_000);
        bust(h, 'u1');
        expect(status(h, 'u1')).toBe('deciding');
        h.clock.advance(60_000);
        expect(h.tour.addonOfferUntil('u1')).toBeNull();
        h.tour.rebuy('u1');
        expect(h.tour.addonOffered('u1')).toBe(true);
        h.clock.advance(31_000);
        expect(h.tour.addonOffered('u1')).toBe(false);
      });

      it('level po handách: vypadnutí po handě, která level ukončila, rebuy neruší', () => {
        const h = harness({ ...last, 'tournament.levelMode': 'hands', 'tournament.levelHands': 1, 'tournament.addonUntilLevel': 1, 'tournament.rebuyUntilLevel': 1 });
        registerAll(h);
        h.tour.start();
        manualTable(h);
        handEvents(h, 'handStart');
        handEvents(h, 'handEnd');
        expect(h.tour.levelNumber()).toBe(2);
        handEvents(h, 'handFinished');
        bust(h, 'u1');
        expect(status(h, 'u1')).toBe('deciding');
        h.tour.rebuy('u1');
        expect(h.tour.addonOffered('u1')).toBe(true);
      });
    });

    it('hráč, který rebuy odmítne a vypadne, add-on nedostane; ostatní kupují normálně', () => {
      const h = harness(cfg);
      registerAll(h);
      h.tour.start();
      bust(h, 'u1');
      for (let i = 0; i < 400 && h.tour.addonOfferUntil() === null; i++) h.clock.advance(1000);
      h.tour.declineDecision('u1');
      expect(status(h, 'u1')).toBe('out');
      expect(h.tour.addonOffered('u1')).toBe(false);
      h.tour.addon('u2');
      expect(h.tour.state().players.find((p) => p.userId === 'u2')!.addon).toBe(true);
    });
  });

  describe('rebuy: odpojený hráč', () => {
    const base = { 'tournament.rebuyEnabled': true, 'tournament.rebuyWhen': 'busted', 'tournament.rebuyUntilLevel': 9, 'tournament.rebuyDecisionSeconds': 60, 'tournament.rebuyOfflineMaxSeconds': 300, 'tournament.rebuyWaitsForOffline': true };
    const bust = (h: Harness, u: string) => h.tour.onTableEvent({ type: 'bust', players: [{ userId: u, startStack: 100 }], hand: [] } as never);
    const conn = (h: Harness, u: string, on: boolean) => {
      h.table.setConnected(u, on);
    };
    const status = (h: Harness, u: string) => h.tour.state().players.find((p) => p.userId === u)!.status;

    it('odpojenému hráči odpočet stojí a po připojení pokračuje', () => {
      const h = harness({ ...base });
      registerAll(h);
      h.tour.start();
      bust(h, 'u1');
      h.clock.advance(20_000);
      conn(h, 'u1', false);
      h.clock.advance(200_000);
      expect(status(h, 'u1')).toBe('deciding');
      conn(h, 'u1', true);
      h.clock.advance(39_000);
      expect(status(h, 'u1')).toBe('deciding');
      h.clock.advance(2_000);
      expect(status(h, 'u1')).toBe('out');
    });

    it('hráč odpojený už při vypadnutí dostane čas až po připojení; rebuy pak projde', () => {
      const h = harness({ ...base });
      registerAll(h);
      h.tour.start();
      conn(h, 'u2', false);
      bust(h, 'u2');
      h.clock.advance(100_000);
      expect(status(h, 'u2')).toBe('deciding');
      conn(h, 'u2', true);
      h.tour.rebuy('u2');
      expect(status(h, 'u2')).toBe('playing');
    });

    it('nejdéle se čeká nastavenou dobu, pak je hráč vyřazen', () => {
      const h = harness({ ...base });
      registerAll(h);
      h.tour.start();
      bust(h, 'u1');
      conn(h, 'u1', false);
      h.clock.advance(299_000);
      expect(status(h, 'u1')).toBe('deciding');
      h.clock.advance(2_000);
      expect(status(h, 'u1')).toBe('out');
    });

    it('bez volby odpojení odpočet nezastaví', () => {
      const h = harness({ ...base, 'tournament.rebuyWaitsForOffline': false });
      registerAll(h);
      h.tour.start();
      bust(h, 'u1');
      conn(h, 'u1', false);
      h.clock.advance(61_000);
      expect(status(h, 'u1')).toBe('out');
    });
  });
  describe('rebuy: čekání hry a odpočet rozhodování', () => {
    const base = { 'tournament.rebuyEnabled': true, 'tournament.rebuyWhen': 'busted', 'tournament.rebuyUntilLevel': 9, 'tournament.rebuyDecisionSeconds': 60 };
    const bust = (h: Harness, u: string) => h.tour.onTableEvent({ type: 'bust', players: [{ userId: u, startStack: 100 }], hand: [] } as never);

    it('hra čeká, dokud se hráč nevyjádří, a po rebuy se uvolní', () => {
      const h = harness({ ...base, 'tournament.rebuyHoldsGame': true });
      registerAll(h);
      h.tour.start();
      bust(h, 'u1');
      expect(h.tour.state().players.find((p) => p.userId === 'u1')!.status).toBe('deciding');
      expect(h.table.isHeld()).toBe(true);
      h.tour.rebuy('u1');
      expect(h.table.isHeld()).toBe(false);
    });

    it('hra se uvolní i po vypršení času a drží se, dokud rozhoduje kdokoli', () => {
      const h = harness({ ...base, 'tournament.rebuyHoldsGame': true });
      registerAll(h);
      h.tour.start();
      bust(h, 'u1');
      h.clock.advance(30_000);
      bust(h, 'u2');
      h.clock.advance(31_000);
      expect(h.tour.state().players.find((p) => p.userId === 'u1')!.status).toBe('out');
      expect(h.table.isHeld()).toBe(true);
      h.clock.advance(30_000);
      expect(h.tour.state().players.find((p) => p.userId === 'u2')!.status).toBe('out');
      expect(h.table.isHeld()).toBe(false);
    });

    it('bez volby hra běží dál', () => {
      const h = harness({ ...base });
      registerAll(h);
      h.tour.start();
      bust(h, 'u1');
      expect(h.table.isHeld()).toBe(false);
    });

    it('společné vypadnutí se stejným stackem a následné rebuy výplaty na konci nedělí', () => {
      // Two players bust in the same hand with equal stacks, both rebuy and play on. One of them wins, the other finishes last:
      // the old tie must be forgotten, otherwise they would share the money for the 1st and the 4th place.
      const run = (stacks: [number, number]) => {
        const h = harness({ ...base }, 4);
        registerAll(h);
        h.tour.start();
        h.tour.onTableEvent({ type: 'bust', players: [{ userId: 'u1', startStack: stacks[0] }, { userId: 'u4', startStack: stacks[1] }], hand: [] } as never);
        h.tour.rebuy('u1', { busted: true });
        h.tour.rebuy('u4', { busted: true });
        for (const u of ['u4', 'u3', 'u2']) {
          bust(h, u);
          h.tour.declineDecision(u);
        }
        const st = h.tour.state();
        expect(st.status).toBe('finished');
        expect(st.results!.map((r) => r.userId)).toEqual(['u1', 'u2', 'u3', 'u4']);
        expect(h.ledger.balance(accounts.tournament('T'))).toBe(0);
        return st.results!.map((r) => r.payout);
      };
      const tied = run([100, 100]);
      expect(tied).toEqual(run([100, 200]));
      expect(tied[0]!).toBeGreaterThan(tied[1]!);
      expect(tied[3]).toBe(0);
    });

    it('kdo si po společném vypadnutí dal rebuy, už se s druhým o výplatu nedělí', () => {
      // u3 and u4 bust together with equal stacks; u4 gives up (4th), u3 rebuys and later finishes 2nd.
      const h = harness({ ...base }, 4);
      registerAll(h);
      h.tour.start();
      h.tour.onTableEvent({ type: 'bust', players: [{ userId: 'u3', startStack: 100 }, { userId: 'u4', startStack: 100 }], hand: [] } as never);
      h.tour.declineDecision('u4');
      h.tour.rebuy('u3', { busted: true });
      for (const u of ['u2', 'u3']) {
        bust(h, u);
        h.tour.declineDecision(u);
      }
      const results = h.tour.state().results!;
      expect(results.map((r) => r.userId)).toEqual(['u1', 'u3', 'u2', 'u4']);
      expect(results[3]!.payout).toBe(0);
      expect(results[1]!.payout).toBeGreaterThan(results[2]!.payout);
    });

    it('pauza zastaví odpočet rozhodování jen s volbou', () => {
      for (const stops of [true, false]) {
        const h = harness({ ...base, 'tournament.rebuyTimerStops': stops });
        registerAll(h);
        h.tour.start();
        bust(h, 'u1');
        h.clock.advance(20_000);
        h.tour.pause();
        h.clock.advance(120_000);
        const status = () => h.tour.state().players.find((p) => p.userId === 'u1')!.status;
        expect(status()).toBe(stops ? 'deciding' : 'out');
        if (stops) {
          h.tour.resume();
          h.clock.advance(39_000);
          expect(status()).toBe('deciding');
          h.clock.advance(2_000);
          expect(status()).toBe('out');
        }
      }
    });
  });
  });
  it('zrušení vrátí všem všechny platby včetně rebuy a add-onu', async () => {
    const h = harness({ 'tournament.rebuyEnabled': true, 'tournament.rebuyWhen': 'belowStart', 'tournament.rebuyUntilLevel': 5, 'tournament.addonEnabled': true, 'tournament.addonFromLevel': 1, 'tournament.addonUntilLevel': 3 });
    registerAll(h);
    h.tour.start();
    h.tour.addon('u1');
    h.tour.rebuy('u2');
    expect(h.money.pool('T')).toBe(6 * 100 + 200);
    h.tour.cancel();
    await Promise.resolve();
    for (const u of h.users) expect(h.ledger.balance(accounts.wallet(u))).toBe(WALLET);
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.balance(accounts.house())).toBe(0);
    expect(h.tour.state().status).toBe('cancelled');
  });
});

const seen = { rebuy: 0, addon: 0, reentry: 0 };

describe('turnaj: průběh a výplaty (simulace s boty)', { timeout: 180_000 }, () => {
  for (const seed of [1, 2, 3]) {
    it(`freezeout, seed ${seed}: jeden vítěz, pool vyplacen do posledního haléře, žetony nikdy v knize`, async () => {
      const h = harness({}, 6, seed);
      registerAll(h);
      h.tour.start();
      await play(h, { seed });
      const st = h.tour.state();
      expect(st.status).toBe('finished');
      const res = st.results!;
      expect(res.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(new Set(res.map((r) => r.userId)).size).toBe(6);
      // standardní výplata pro 6 hráčů: 2 místa (65/35) z poolu 600
      expect(res.map((r) => r.payout)).toEqual([390, 210, 0, 0, 0, 0]);
      expect(h.money.pool('T')).toBe(0);
      expect(h.ledger.balance(accounts.house())).toBe(60);
      for (const r of res) expect(h.ledger.balance(accounts.wallet(r.userId))).toBe(WALLET - 110 + r.payout);
      // v knize jsou jen peněženky, účet turnaje, dům a mint: žádné turnajové žetony
      for (const tx of h.ledger.transactions()) for (const e of tx.entries) expect(/^(wallet:|tournament:|house$|mint$)/.test(e.account)).toBe(true);
      expect(h.events.some((e) => e.type === 'finished')).toBe(true);
      expect(h.events.filter((e) => e.type === 'eliminated')).toHaveLength(5);
      expect(h.events.filter((e) => e.type === 'bubble')).toHaveLength(1);
    });
  }

  for (const seed of [11, 12, 13, 14]) {
    it(`rebuy, add-on a re-entry, seed ${seed}: součty sedí, pool po výplatě nulový`, async () => {
      const h = harness(
        {
          'tournament.rebuyEnabled': true,
          'tournament.rebuyUntilLevel': 4,
          'tournament.rebuyCost': 100,
          'tournament.rebuyChips': 1500,
          'tournament.rebuyMax': 2,
          'tournament.rebuyDecisionSeconds': 20,
          'tournament.addonEnabled': true,
          'tournament.addonFromLevel': 4,
          'tournament.addonUntilLevel': 5,
          'tournament.addonCost': 50,
          'tournament.addonChips': 1000,
          'tournament.reentryEnabled': true,
          'tournament.reentryMax': 1,
          'tournament.lateRegLevels': 4,
          'tournament.payoutPreset': 'top3',
          'tournament.payoutRoundTo': 10,
          'tournament.payoutRemainder': 'spread',
          'tournament.breakEveryLevels': 3,
          'tournament.breakMinutes': 2,
        },
        6,
        seed,
      );
      registerAll(h);
      h.tour.start();
      await play(h, { seed, chaos: true });
      const st = h.tour.state();
      expect(st.status).toBe('finished');
      seen.rebuy += st.payments.filter((p) => p.kind === 'turnaj_rebuy').length;
      seen.addon += st.payments.filter((p) => p.kind === 'turnaj_addon').length;
      seen.reentry += st.players.filter((p) => p.entries > 1).length;
      const paidIn = st.payments.reduce((n, p) => n + poolPart(p), 0);
      const fees = st.payments.reduce((n, p) => n + p.fee, 0);
      const out = st.results!.reduce((n, r) => n + r.payout, 0);
      expect(h.money.pool('T')).toBe(0);
      expect(out).toBe(paidIn);
      expect(h.ledger.balance(accounts.house())).toBe(fees);
      expect(new Set(st.results!.map((r) => r.userId)).size).toBe(st.results!.length);
      const totalWallets = h.users.reduce((n, u) => n + h.ledger.balance(accounts.wallet(u)), 0);
      expect(totalWallets + fees).toBe(WALLET * 6);
    });
  }

  it('simulace skutečně vyzkoušely rebuy, add-on i re-entry', () => {
    expect(seen.rebuy).toBeGreaterThan(0);
    expect(seen.addon).toBeGreaterThan(0);
    expect(seen.reentry).toBeGreaterThan(0);
  });

  it('pozdní registrace: nový hráč dostane místo a startovní stack, po jejím konci už ne', async () => {
    const h = harness({ 'tournament.lateRegLevels': 2 }, 4);
    for (const u of ['u1', 'u2', 'u3']) h.tour.register(u, u);
    h.tour.start();
    expect(h.tour.lateRegOpen()).toBe(true);
    h.tour.register('u4', 'u4');
    expect(h.table.chipsOf('u4')).toBe(1500);
    expect(granted(h)).toBe(4 * 1500);
    h.clock.advance(2 * 60_000 + 1000);
    expect(h.tour.levelNumber()).toBeGreaterThanOrEqual(3);
    expect(h.tour.lateRegOpen()).toBe(false);
  });
});

describe('turnaj: odvod herně, fond a garance', { timeout: 120_000 }, () => {
  it('odvod a fond se oddělí od prize poolu, zrušení vrátí přesně to, co se vybralo', async () => {
    const h = harness({ 'tournament.houseCutPercent': 10, 'tournament.fundPercent': 5, 'tournament.fundId': 'liga', 'tournament.fee': 10 }, 4);
    registerAll(h);
    // 4 × buy-in 100: pool 85, dům 10 + poplatek 10, fond 5 — vše ×4
    expect(h.money.pool('T')).toBe(4 * 85);
    expect(h.ledger.balance(accounts.house())).toBe(4 * 20);
    expect(h.ledger.balance(accounts.fund('liga'))).toBe(4 * 5);
    h.tour.unregister('u1');
    expect(h.ledger.balance(accounts.wallet('u1'))).toBe(WALLET);
    expect(h.ledger.balance(accounts.fund('liga'))).toBe(3 * 5);
    h.tour.register('u1', 'u1');
    h.tour.start();
    h.tour.cancel();
    await Promise.resolve();
    for (const u of h.users) expect(h.ledger.balance(accounts.wallet(u))).toBe(WALLET);
    expect(h.ledger.balance(accounts.house())).toBe(0);
    expect(h.ledger.balance(accounts.fund('liga'))).toBe(0);
    expect(h.money.pool('T')).toBe(0);
  });

  it('po skončení je pool nulový a dům i fond mají svoje', async () => {
    const h = harness({ 'tournament.houseCutPercent': 10, 'tournament.fundPercent': 5, 'tournament.fee': 0 }, 5, 4);
    registerAll(h);
    h.tour.start();
    await play(h, { seed: 4 });
    const st = h.tour.state();
    expect(st.status).toBe('finished');
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.balance(accounts.house())).toBe(5 * 10);
    expect(h.ledger.balance(accounts.fund('sezona'))).toBe(5 * 5);
    expect(st.results!.reduce((n, r) => n + r.payout, 0)).toBe(5 * 85);
  });

  it('garance: chybějící část doplní nejdřív dům, zbytek se vydá jako nová měna; výhra je z garantovaného poolu', async () => {
    const h = harness({ 'tournament.fee': 30, 'tournament.guarantee': 1000, 'tournament.payoutPreset': 'wta' }, 3, 5);
    registerAll(h);
    // vybráno 3 × 100 = 300, poplatky 90 na účtu domu; chybí 700, dům má 90
    h.tour.start();
    await play(h, { seed: 5 });
    const st = h.tour.state();
    expect(st.status).toBe('finished');
    expect(st.overlay).toBe(700);
    expect(st.results![0]!.payout).toBe(1000);
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.balance(accounts.house())).toBe(0);
    // vydáno 610 nové měny; součet všech účtů zůstává nulový
    expect(h.ledger.balance(accounts.mint())).toBe(-(3 * WALLET) - 610);
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
  });
});

describe('turnaj: matice nastavení (simulace s boty)', { timeout: 300_000 }, () => {
  const cases: { name: string; over: Record<string, number | boolean | string>; players: number; chaos?: boolean }[] = [
    { name: 'level po handách s přestávkami', over: { 'tournament.levelMode': 'hands', 'tournament.levelHands': 4, 'tournament.breakEveryLevels': 2, 'tournament.breakMinutes': 1 }, players: 5 },
    { name: 'heads-up, vítěz bere vše', over: { 'table.seats': 2, 'tournament.payoutPreset': 'wta' }, players: 2 },
    { name: 'plný desetimístný stůl, vlastní procenta', over: { 'table.seats': 10, 'tournament.payoutPreset': 'custom', 'tournament.payoutCustom': '40,30,20,10', 'tournament.payoutRoundTo': 5 }, players: 10 },
    { name: 'freeroll s garancí', over: { 'tournament.buyIn': 0, 'tournament.fee': 0, 'tournament.guarantee': 300, 'tournament.payoutPreset': 'top3' }, players: 5 },
    { name: 'odvod, fond a garance větší než pool, zbytek po jednotkách', over: { 'tournament.houseCutPercent': 12, 'tournament.fundPercent': 8, 'tournament.guarantee': 900, 'tournament.payoutRoundTo': 10, 'tournament.payoutRemainder': 'spread' }, players: 6 },
    { name: 'Fischer hodiny a zavolání času', over: { 'time.bankMode': 'fischer', 'time.timeBankSeconds': 20, 'time.incrementSeconds': 3, 'time.callClockEnabled': true }, players: 6 },
    { name: 'časové žetony a doplňování', over: { 'time.bankMode': 'chips', 'time.timeChips': 2, 'time.timeChipSeconds': 4, 'time.bankRefillEveryHands': 3 }, players: 6 },
    { name: 'rebuy, add-on, re-entry a pozdní registrace s přestávkami', over: { 'tournament.rebuyEnabled': true, 'tournament.rebuyUntilLevel': 3, 'tournament.rebuyCost': 100, 'tournament.rebuyChips': 1500, 'tournament.rebuyMax': 2, 'tournament.addonEnabled': true, 'tournament.addonFromLevel': 3, 'tournament.addonUntilLevel': 4, 'tournament.addonCost': 50, 'tournament.addonChips': 1000, 'tournament.reentryEnabled': true, 'tournament.reentryMax': 1, 'tournament.lateRegLevels': 3, 'tournament.breakEveryLevels': 2, 'tournament.breakMinutes': 1, 'tournament.houseCutPercent': 5 }, players: 7, chaos: true },
    { name: 'run it třikrát, bomb pot a ante', over: { 'special.runItTwice': true, 'special.runItTimes': 3, 'special.runItVoteSeconds': 3, 'special.bombPot': true, 'special.bombPotEveryHands': 3, 'special.bombPotAnteBb': 1, 'special.rabbitHunt': true, 'special.showCards': true, 'table.ante': 5 }, players: 6 },
    { name: 'pot limit', over: { 'table.bettingLimit': 'potLimit' }, players: 6 },
    { name: 'fixed limit', over: { 'table.bettingLimit': 'fixedLimit', 'table.limitMaxBets': 3 }, players: 5 },
    { name: 'run it dvakrát na plném stole s rebuy', over: { 'table.seats': 9, 'special.runItTwice': true, 'special.runItVoteSeconds': 3, 'tournament.rebuyEnabled': true, 'tournament.rebuyUntilLevel': 3, 'tournament.rebuyCost': 100, 'tournament.rebuyChips': 1500, 'tournament.rebuyMax': 2 }, players: 9, chaos: true },
  ];
  for (const [i, c] of cases.entries()) {
    it(`${c.name}: dohraje se, pool je nulový, součty sedí`, async () => {
      const h = harness(c.over, c.players, 100 + i);
      registerAll(h);
      h.tour.start();
      await play(h, { seed: 100 + i, chaos: c.chaos });
      const st = h.tour.state();
      expect(st.status).toBe('finished');
      expect(h.money.pool('T')).toBe(0);
      const res = st.results!;
      expect(new Set(res.map((r) => r.userId)).size).toBe(res.length);
      expect(res.map((r) => r.place)).toEqual(res.map((_, k) => k + 1));
      const paid = res.reduce((n, r) => n + r.payout, 0);
      const pooled = st.payments.reduce((n, p) => n + poolPart(p), 0);
      expect(paid).toBeGreaterThanOrEqual(pooled);
      expect(paid - pooled).toBe(st.overlay ?? 0);
      expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
      expect(h.table.hasError()).toBeNull();
    });
  }
});

describe('turnaj: bounty', { timeout: 300_000 }, () => {
  const kinds: { name: string; over: Record<string, number | boolean | string> }[] = [
    { name: 'fixní, hned', over: { 'tournament.bountyType': 'fixed', 'tournament.bountyPercent': 30 } },
    { name: 'fixní, na konci turnaje', over: { 'tournament.bountyType': 'fixed', 'tournament.bountyPercent': 40, 'tournament.bountyPayout': 'end' } },
    { name: 'PKO 50 %', over: { 'tournament.bountyType': 'pko', 'tournament.bountyPercent': 50, 'tournament.pkoCashPercent': 50 } },
    { name: 'PKO 100 % hned (jako fixní) s dělením podle výhry', over: { 'tournament.bountyType': 'pko', 'tournament.bountyPercent': 25, 'tournament.pkoCashPercent': 100, 'tournament.bountySplit': 'byWinnings' } },
    { name: 'mystery', over: { 'tournament.bountyType': 'mystery', 'tournament.bountyPercent': 40, 'tournament.mysteryLadder': '0.5, 1, 1, 2, 5' } },
    { name: 'fixní pevnou částkou 25', over: { 'tournament.bountyType': 'fixed', 'tournament.bountyMode': 'amount', 'tournament.bountyAmount': 25 } },
    { name: 'PKO pevnou částkou 40', over: { 'tournament.bountyType': 'pko', 'tournament.bountyMode': 'amount', 'tournament.bountyAmount': 40, 'tournament.pkoCashPercent': 50 } },
  ];
  for (const [i, k] of kinds.entries()) {
    it(`${k.name}: součty sedí, účet bounty je po skončení nulový, hráči dostanou bounty`, async () => {
      const h = harness({ ...k.over, 'tournament.fee': 10 }, 6, 200 + i);
      registerAll(h);
      h.tour.start();
      await play(h, { seed: 200 + i });
      const st = h.tour.state();
      expect(st.status).toBe('finished');
      expect(h.money.bountyBank('T')).toBe(0);
      expect(h.money.pool('T')).toBe(0);
      const part = k.over['tournament.bountyMode'] === 'amount' ? Number(k.over['tournament.bountyAmount']) : Math.floor((100 * Number(k.over['tournament.bountyPercent'])) / 100);
      const totalBounty = part * 6;
      // všechna bounty skončila v peněženkách hráčů
      const earned = st.results!.reduce((n, r) => n + (r.bounty ?? 0), 0);
      expect(earned).toBe(totalBounty);
      const bountyTx = h.ledger.transactions().filter((t) => t.kind === 'bounty');
      const paidBack = bountyTx.reduce((n, t) => n + t.entries.filter((e) => e.account.startsWith('wallet:')).reduce((a, e) => a + e.amount, 0), 0);
      expect(paidBack).toBe(totalBounty);
      const prize = st.results!.reduce((n, r) => n + r.payout, 0);
      expect(prize).toBe((100 - part) * 6);
      expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
      // celkově: vybráno 6 × (100 + 10) = prize pool + bounty + poplatky
      const wallets = h.users.reduce((n, u) => n + h.ledger.balance(accounts.wallet(u)), 0);
      expect(wallets + h.ledger.balance(accounts.house())).toBe(6 * WALLET);
    });
  }

  it('PKO: hlava vyřazujícího roste o nevyplacenou část', async () => {
    const h = harness({ 'tournament.bountyType': 'pko', 'tournament.bountyPercent': 50, 'tournament.pkoCashPercent': 50, 'tournament.fee': 0 }, 4, 77);
    registerAll(h);
    h.tour.start();
    const heads = () => Object.fromEntries(h.tour.state().players.map((p) => [p.userId, p.head ?? 0]));
    expect(Object.values(heads())).toEqual([50, 50, 50, 50]);
    let sawGrowth = false;
    const rnd = seededRandom(77);
    for (let i = 0; i < 20_000 && h.tour.state().status === 'running'; i++) {
      const v = h.table.viewFor(null);
      if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
        const p = v.seats.find((s) => s.seat === v.actingSeat)!;
        const legal = h.table.viewFor(p.playerId).legal;
        if (legal) h.table.act(p.playerId, randomLegalAction(legal, rnd));
      }
      h.clock.advance(Math.floor(rnd() * 3000));
      await Promise.resolve();
      if (Object.values(heads()).some((x) => x > 50)) sawGrowth = true;
    }
    expect(sawGrowth).toBe(true);
    expect(h.tour.state().status).toBe('finished');
  });

  it('odhlášení před startem vrací i bounty část, zrušení po vyřazeních vrací všechno včetně vyplacené bounty', async () => {
    const h = harness({ 'tournament.bountyType': 'fixed', 'tournament.bountyPercent': 30, 'tournament.fee': 10 }, 4, 5);
    registerAll(h);
    h.tour.unregister('u1');
    expect(h.ledger.balance(accounts.wallet('u1'))).toBe(WALLET);
    expect(h.money.bountyBank('T')).toBe(3 * 30);
    h.tour.register('u1', 'u1');
    h.tour.start();
    // pár minut hry, než někdo vypadne
    const rnd = seededRandom(5);
    for (let i = 0; i < 20_000 && h.tour.state().eliminations.length < 1 && h.tour.state().status === 'running'; i++) {
      const v = h.table.viewFor(null);
      if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
        const p = v.seats.find((s) => s.seat === v.actingSeat)!;
        const legal = h.table.viewFor(p.playerId).legal;
        if (legal) h.table.act(p.playerId, randomLegalAction(legal, rnd));
      }
      h.clock.advance(Math.floor(rnd() * 3000));
      await Promise.resolve();
    }
    expect(h.tour.state().eliminations.length).toBeGreaterThanOrEqual(1);
    h.tour.cancel();
    await Promise.resolve();
    expect(h.money.bountyBank('T')).toBe(0);
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
    // domu nezůstane nic z vrácených vstupů a vyplacená bounty se hráčům vzala zpět: každý je přesně tam, kde začal
    expect(h.ledger.balance(accounts.house())).toBe(0);
    for (const u of h.users) expect(h.ledger.balance(accounts.wallet(u))).toBe(WALLET);
  });

  it('zrušení s rebuy a bounty: všichni dostanou zpět přesně to, co zaplatili', async () => {
    const h = harness({ 'tournament.bountyType': 'fixed', 'tournament.bountyPercent': 30, 'tournament.fee': 10, 'tournament.rebuyEnabled': true, 'tournament.rebuyUntilLevel': 5, 'tournament.rebuyCost': 100, 'tournament.rebuyChips': 1500, 'tournament.rebuyMax': 5 }, 4, 9);
    registerAll(h);
    h.tour.start();
    const rnd = seededRandom(9);
    for (let i = 0; i < 20_000 && h.tour.state().status === 'running'; i++) {
      const v = h.table.viewFor(null);
      if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
        const p = v.seats.find((s) => s.seat === v.actingSeat)!;
        const legal = h.table.viewFor(p.playerId).legal;
        if (legal) h.table.act(p.playerId, randomLegalAction(legal, rnd));
      }
      for (const pl of h.tour.state().players) if (pl.status === 'deciding') h.tour.rebuy(pl.userId);
      h.clock.advance(Math.floor(rnd() * 3000));
      await Promise.resolve();
      if (h.tour.state().players.reduce((n, pl) => n + pl.rebuys, 0) >= 3) break;
    }
    const st = h.tour.state();
    expect(st.status).toBe('running');
    expect(st.players.reduce((n, pl) => n + (pl.bountyEarned ?? 0), 0)).toBeGreaterThan(0);
    h.tour.cancel();
    expect(h.tour.state().status).toBe('cancelled');
    for (const u of h.users) expect(h.ledger.balance(accounts.wallet(u))).toBe(WALLET);
    expect(h.money.bountyBank('T')).toBe(0);
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.balance(accounts.house())).toBe(0);
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
  });

  it('zrušení vrací i odvod domu a příspěvek do fondu (dům i fond skončí na nule)', async () => {
    const h = harness({ 'tournament.bountyType': 'fixed', 'tournament.bountyPercent': 20, 'tournament.fee': 10, 'tournament.houseCutPercent': 10, 'tournament.fundPercent': 5, 'tournament.fundId': 'sezona' }, 4, 5);
    registerAll(h);
    expect(h.ledger.balance(accounts.house())).toBeGreaterThan(0);
    expect(h.ledger.balance(accounts.fund('sezona'))).toBeGreaterThan(0);
    h.tour.start();
    h.tour.cancel();
    for (const u of h.users) expect(h.ledger.balance(accounts.wallet(u))).toBe(WALLET);
    expect(h.ledger.balance(accounts.house())).toBe(0);
    expect(h.ledger.balance(accounts.fund('sezona'))).toBe(0);
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
  });

  it('zrušení, když dům mezitím poplatky utratil: zrušení nespadne', async () => {
    const h = harness({ 'tournament.fee': 10, 'tournament.houseCutPercent': 10 }, 4, 5);
    registerAll(h);
    h.tour.start();
    const bal = h.ledger.balance(accounts.house());
    h.ledger.post({ kind: 'manual_adjustment', idempotencyKey: 'house-spent', entries: [{ account: accounts.house(), amount: -bal }, { account: accounts.mint(), amount: bal }] });
    expect(() => h.tour.cancel()).not.toThrow();
    expect(h.tour.state().status).toBe('cancelled');
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
    for (const u of h.users) expect(h.ledger.balance(accounts.wallet(u))).toBeGreaterThanOrEqual(0);
  });

  it('zrušení: držitel už vyplacenou bounty utratil; vezme se, co je, zbytek se rozdělí poměrně a kniha zůstane vyrovnaná', async () => {
    const h = harness({ 'tournament.bountyType': 'fixed', 'tournament.bountyPercent': 30, 'tournament.fee': 10 }, 4, 5);
    registerAll(h);
    h.tour.start();
    const rnd = seededRandom(5);
    for (let i = 0; i < 20_000 && h.tour.state().eliminations.length < 1 && h.tour.state().status === 'running'; i++) {
      const v = h.table.viewFor(null);
      if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
        const p = v.seats.find((s) => s.seat === v.actingSeat)!;
        const legal = h.table.viewFor(p.playerId).legal;
        if (legal) h.table.act(p.playerId, randomLegalAction(legal, rnd));
      }
      h.clock.advance(Math.floor(rnd() * 3000));
      await Promise.resolve();
    }
    const hunter = h.tour.state().players.find((pl) => (pl.bountyEarned ?? 0) > 0);
    expect(hunter).toBeDefined();
    // držitel peníze utratil (peněženka na nulu)
    const bal = h.ledger.balance(accounts.wallet(hunter!.userId));
    h.ledger.post({ kind: 'manual_adjustment', idempotencyKey: 'spend-all', entries: [{ account: accounts.wallet(hunter!.userId), amount: -bal }, { account: accounts.mint(), amount: bal }] });
    h.tour.cancel();
    expect(h.tour.state().status).toBe('cancelled');
    expect(h.money.bountyBank('T')).toBe(0);
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
    // nikdo nezůstal v mínusu
    for (const u of h.users) expect(h.ledger.balance(accounts.wallet(u))).toBeGreaterThanOrEqual(0);
  });

  it('bounty se sčítá i s rebuy, re-entry a pozdní registrací', async () => {
    const over = { 'tournament.bountyType': 'pko', 'tournament.bountyPercent': 30, 'tournament.pkoCashPercent': 60, 'tournament.rebuyEnabled': true, 'tournament.rebuyUntilLevel': 3, 'tournament.rebuyCost': 100, 'tournament.rebuyChips': 1500, 'tournament.rebuyMax': 2, 'tournament.reentryEnabled': true, 'tournament.reentryMax': 1, 'tournament.lateRegLevels': 3, 'tournament.fee': 10 };
    for (const seed of [301, 302, 303]) {
      const h = harness(over, 6, seed);
      registerAll(h);
      h.tour.start();
      await play(h, { seed, chaos: true });
      const st = h.tour.state();
      expect(st.status).toBe('finished');
      expect(h.money.bountyBank('T')).toBe(0);
      const bountyIn = st.payments.reduce((n, p) => n + (p.bounty ?? 0), 0);
      const earned = st.results!.reduce((n, r) => n + (r.bounty ?? 0), 0);
      expect(earned).toBe(bountyIn);
      expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
    }
  });
});

describe('turnaj: dohoda (deal)', { timeout: 300_000 }, () => {
  const DEAL = { 'tournament.dealEnabled': true, 'tournament.dealMaxPlayers': 4, 'tournament.dealVoteSeconds': 30, 'tournament.dealCooldownSeconds': 60 };
  const started = (over: Record<string, number | boolean | string> = {}, players = 4, seed = 1) => {
    const h = harness({ ...DEAL, ...over }, players, seed);
    registerAll(h);
    h.tour.start();
    return h;
  };
  const voteAll = (h: Harness, yes = true) => {
    for (const u of h.users) {
      try {
        h.tour.voteDeal(u, yes);
      } catch (e) {
        if (!(e instanceof TournamentError)) throw e;
      }
    }
  };

  it('dohoda rovným dílem ukončí turnaj: každý dostane stejně, pool je nulový, součty sedí', async () => {
    const h = started();
    expect(h.tour.dealBlocker()).toBeNull();
    const opt = h.tour.dealOptions('u1');
    expect(opt.total).toBe(400);
    expect(opt.methods.equal).toEqual({ u1: 100, u2: 100, u3: 100, u4: 100 });
    h.tour.proposeDeal('u1', { method: 'equal' });
    expect(h.tour.state().status).toBe('running');
    voteAll(h);
    await Promise.resolve();
    const st = h.tour.state();
    expect(st.status).toBe('finished');
    expect(st.results!.map((r) => r.payout)).toEqual([100, 100, 100, 100]);
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
    for (const u of h.users) expect(h.ledger.balance(accounts.wallet(u))).toBe(WALLET - 110 + 100);
    expect(h.events.some((e) => e.type === 'dealAccepted')).toBe(true);
  });

  it('podklady dohody nesou finanční údaje: výplaty za místa, referenční ICM a zbytek bounty; návrh si je pamatuje', () => {
    const h = started();
    const opt = h.tour.dealOptions('u1');
    // výplaty za 1. až 4. místo dávají dělenou částku; bez dohody dostane hráč nejméně poslední a nejvíc první
    expect(opt.places).toHaveLength(4);
    expect(opt.places.reduce((a, b) => a + b, 0)).toBe(opt.total);
    expect(Math.max(...opt.places)).toBe(opt.places[0]);
    // vyplácí se jen první dvě místa: třetí a čtvrtý hráč by bez dohody nedostali nic
    expect(opt.places).toEqual([260, 140, 0, 0]);
    // ICM je k dispozici vždy (i kdyby ho metoda nenabízela) a rozdává přesně dělenou částku
    expect(opt.fair).not.toBeNull();
    expect(Object.values(opt.fair!).reduce((a, b) => a + b, 0)).toBe(opt.total);
    expect(opt.bountyBank).toBe(0);
    h.tour.proposeDeal('u1', { method: 'equal' });
    const payload = h.tour.dealOptions('u1').vote!.payload as { places?: number[]; fair?: Record<string, number>; total: number };
    expect(payload.places).toEqual(opt.places);
    expect(payload.fair).toEqual(opt.fair);
    expect(payload.total).toBe(opt.total);
  });

  it('jediné ne dohodu zamítne, pak platí pauza mezi návrhy', async () => {
    const h = started();
    h.tour.proposeDeal('u1', { method: 'chipChop' });
    h.tour.voteDeal('u2', true);
    h.tour.voteDeal('u3', false);
    expect(h.tour.state().status).toBe('running');
    expect(h.tour.dealBlocker()).toBe('DEAL_COOLDOWN');
    expect(() => h.tour.proposeDeal('u2', { method: 'equal' })).toThrow(/DEAL_COOLDOWN/);
    h.clock.advance(61_000);
    expect(h.tour.dealBlocker()).toBeNull();
    h.tour.proposeDeal('u2', { method: 'equal' });
    expect(h.tour.dealBlocker()).toBe('DEAL_ACTIVE');
  });

  it('kdo neodpoví do limitu, nesouhlasí', () => {
    const h = started();
    h.tour.proposeDeal('u1', { method: 'equal' });
    h.tour.voteDeal('u2', true);
    h.tour.voteDeal('u3', true);
    h.clock.advance(31_000);
    expect(h.tour.state().status).toBe('running');
    expect(h.tour.dealOptions('u1').vote!.status).toBe('expired');
    expect(h.events.some((e) => e.type === 'dealRejected')).toBe(true);
  });

  it('část ponechaná na hru: dohoda platí, hraje se dál a vítěz dostane svůj díl i ponechanou částku', async () => {
    const h = started({ 'tournament.dealKeepMaxPercent': 25, 'tournament.payoutRoundTo': 1 });
    const opt = h.tour.dealOptions('u1');
    expect(opt.keepMax).toBe(100);
    expect(() => h.tour.proposeDeal('u1', { method: 'equal', keep: 101 })).toThrow(/DEAL_INVALID/);
    h.tour.proposeDeal('u1', { method: 'equal', keep: 100 });
    voteAll(h);
    expect(h.tour.state().status).toBe('running');
    expect(h.tour.state().deal).toMatchObject({ keep: 100, method: 'equal' });
    expect(h.tour.state().deal!.amounts).toEqual({ u1: 75, u2: 75, u3: 75, u4: 75 });
    expect(h.tour.dealBlocker()).toBe('DEAL_DONE');
    await play(h, { seed: 9 });
    const st = h.tour.state();
    expect(st.status).toBe('finished');
    const pays = st.results!.map((r) => r.payout).sort((x, y) => y - x);
    expect(pays).toEqual([175, 75, 75, 75]);
    expect(h.money.pool('T')).toBe(0);
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
  });

  it('ICM dává velkému stacku víc než rovný díl, ale míň než chip chop', () => {
    const h = started({ 'tournament.payoutPreset': 'top3' }, 3);
    // upravit žetony: u1 velký, ostatní malé
    const t = h.table as unknown as { seats: Map<string, { chips: number }> };
    t.seats.get('u1')!.chips = 3500;
    t.seats.get('u2')!.chips = 700;
    t.seats.get('u3')!.chips = 300;
    const o = h.tour.dealOptions('u1');
    expect(o.methods.icm!.u1!).toBeGreaterThan(o.methods.equal!.u1!);
    expect(o.methods.icm!.u1!).toBeLessThan(o.methods.chipChop!.u1!);
    for (const m of ['icm', 'chipChop', 'equal'] as const) expect(Object.values(o.methods[m]!).reduce((a, b) => a + b, 0)).toBe(o.total);
  });

  it('vlastní částky: kontrola součtu; vyřazení hráče během hlasování návrh zruší', async () => {
    const h = started();
    expect(() => h.tour.proposeDeal('u1', { method: 'custom', custom: { u1: 200, u2: 100, u3: 100, u4: 1 } })).toThrow(/DEAL_INVALID/);
    h.tour.proposeDeal('u1', { method: 'custom', custom: { u1: 250, u2: 50, u3: 50, u4: 50 } });
    expect(h.tour.dealOptions('u1').vote!.status).toBe('open');
    // simulace: hra pokračuje, dokud někdo nevypadne
    const rnd = seededRandom(3);
    for (let i = 0; i < 20_000 && h.tour.state().eliminations.length === 0 && h.tour.state().status === 'running'; i++) {
      const v = h.table.viewFor(null);
      if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
        const p = v.seats.find((x) => x.seat === v.actingSeat)!;
        const legal = h.table.viewFor(p.playerId).legal;
        if (legal) h.table.act(p.playerId, randomLegalAction(legal, rnd));
      }
      h.clock.advance(Math.floor(rnd() * 800));
      await Promise.resolve();
    }
    if (h.tour.state().eliminations.length > 0) {
      const vote = h.tour.dealOptions('u1').vote;
      expect(vote === null || vote.status !== 'open').toBe(true);
    }
  });

  it('vypnuté metody dohody (ICM, chip chop, rovným dílem, vlastní) nejdou navrhnout ani se nenabízejí', () => {
    const h = started({ 'tournament.dealIcm': false, 'tournament.dealChipChop': false, 'tournament.dealEqual': true, 'tournament.dealCustom': false });
    const opt = h.tour.dealOptions('u1');
    expect(opt.allowed).toEqual(['equal']);
    expect(Object.keys(opt.methods)).toEqual(['equal']);
    expect(() => h.tour.proposeDeal('u1', { method: 'icm' })).toThrow(/DEAL_INVALID/);
    expect(() => h.tour.proposeDeal('u1', { method: 'chipChop' })).toThrow(/DEAL_INVALID/);
    expect(() => h.tour.proposeDeal('u1', { method: 'custom', custom: { u1: 100, u2: 100, u3: 100, u4: 100 } })).toThrow(/DEAL_INVALID/);
    expect(() => h.tour.proposeDeal('u1', { method: 'equal' })).not.toThrow();
  });

  it('dohodu zablokuje rebuy, pozdní registrace i počet hráčů; vypnutá dohoda', () => {
    const rebuy = started({ 'tournament.rebuyEnabled': true, 'tournament.rebuyUntilLevel': 2 });
    expect(rebuy.tour.dealBlocker()).toBe('DEAL_WINDOWS_OPEN');
    const late = started({ 'tournament.lateRegLevels': 2 });
    expect(late.tour.dealBlocker()).toBe('DEAL_WINDOWS_OPEN');
    const many = started({ 'tournament.dealMaxPlayers': 3 });
    expect(many.tour.dealBlocker()).toBe('DEAL_PLAYERS');
    const off = started({ 'tournament.dealEnabled': false });
    expect(off.tour.dealBlocker()).toBe('DEAL_DISABLED');
    expect(() => many.tour.proposeDeal('u1', { method: 'equal' })).toThrow(/DEAL_PLAYERS/);
    expect(() => started().tour.proposeDeal('nobody', { method: 'equal' })).toThrow(/FORBIDDEN/);
  });

  /** Hraje náhodně, dokud podmínka neplatí (nebo turnaj neskončí); vrací, zda nastala. */
  const playUntil = async (h: Harness, seed: number, done: () => boolean, max = 40_000) => {
    const rnd = seededRandom(seed);
    for (let i = 0; i < max && h.tour.state().status === 'running'; i++) {
      if (done()) return true;
      const v = h.table.viewFor(null);
      if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
        const p = v.seats.find((x) => x.seat === v.actingSeat)!;
        const legal = h.table.viewFor(p.playerId).legal;
        if (legal) h.table.act(p.playerId, randomLegalAction(legal, rnd));
      }
      h.clock.advance(100);
      await Promise.resolve();
    }
    return done();
  };
  /** Hráč, který v handě přišel o všechno, ale jeho vyřazení se ještě nezpracovalo (dokládání karet, ukázání výsledku). */
  const bustedButPlaying = (h: Harness) => h.tour.state().players.find((p) => p.status === 'playing' && h.table.chipsOf(p.userId) === 0)?.userId ?? null;
  const SLOW = { 'time.betweenHandsMs': 3000, 'time.showdownMs': 3000, 'time.potToWinnerMs': 1000 };

  // Reported from play: a player who had just lost all chips could still propose a deal, because the bust is only processed
  // at the hand boundary (after the runout and the result pause).
  it('hráč bez žetonů, jehož vyřazení se teprve zpracuje, dohodu nenavrhne a nikdo ji s ním nenavrhne', async () => {
    let checked = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const h = started(SLOW, 4, seed);
      if (!(await playUntil(h, seed + 100, () => bustedButPlaying(h) !== null))) continue;
      const loser = bustedButPlaying(h)!;
      const other = h.users.find((u) => u !== loser && (h.table.chipsOf(u) ?? 0) > 0)!;
      checked++;
      expect(h.tour.dealBlocker()).toBe('DEAL_BUST_PENDING');
      expect(h.tour.dealOptions(loser).blocked).toBe('DEAL_BUST_PENDING');
      expect(() => h.tour.proposeDeal(loser, { method: 'equal' })).toThrow(/DEAL_BUST_PENDING/);
      expect(() => h.tour.proposeDeal(other, { method: 'equal' })).toThrow(/DEAL_BUST_PENDING/);
      expect(() => h.tour.proposeDeal(null, { method: 'equal' })).toThrow(/DEAL_BUST_PENDING/);
      expect(h.tour.dealOptions(loser).vote).toBeNull();
    }
    expect(checked).toBeGreaterThan(2);
  });

  it('vyřazený hráč dohodu nenavrhne ani o ní nehlasuje', () => {
    const h = started();
    h.tour.onTableEvent({ type: 'bust', players: [{ userId: 'u4', startStack: 100 }], hand: [] } as never);
    expect(h.tour.state().players.find((p) => p.userId === 'u4')!.status).toBe('out');
    expect(() => h.tour.proposeDeal('u4', { method: 'equal' })).toThrow(/FORBIDDEN/);
    h.tour.proposeDeal('u1', { method: 'equal' });
    expect(h.tour.dealOptions('u4').vote!.voters.map((v) => v.userId)).toEqual(['u1', 'u2', 'u3']);
    expect(h.tour.dealOptions('u4').vote!.canVote).toBe(false);
    expect(() => h.tour.voteDeal('u4', true)).toThrow(/NOT_VOTER/);
    expect(h.tour.dealOptions('u1').vote!.status).toBe('open');
  });

  // Nobody may wait for the result of a hand and agree only when it went badly: the amounts were counted from the chips
  // at the time of the proposal, so once a hand changes them the proposal is void.
  it('návrh dohody platí jen pro žetony, ze kterých se počítal: po handě, která je změní, se zruší a nejde dohlasovat', async () => {
    let checked = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const h = started(SLOW, 4, seed);
      const before = Object.fromEntries(h.users.map((u) => [u, h.table.chipsOf(u)]));
      h.tour.proposeDeal('u1', { method: 'equal' });
      h.tour.voteDeal('u2', true);
      h.tour.voteDeal('u3', true);
      // u4 waits for the result of the hand
      const changed = await playUntil(h, seed + 200, () => h.users.some((u) => h.table.chipsOf(u) !== before[u]) || h.tour.dealOptions('u1').vote?.status !== 'open', 4000);
      if (!changed || h.tour.state().status !== 'running') continue;
      checked++;
      const voteNow = h.tour.dealOptions('u4').vote!;
      if (voteNow.status === 'open') expect(() => h.tour.voteDeal('u4', true)).toThrow(/DEAL_STALE/);
      else expect(() => h.tour.voteDeal('u4', true)).toThrow(/NO_VOTE/);
      expect(h.tour.dealOptions('u4').vote!.status).toBe('cancelled');
      expect(h.tour.state().deal).toBeUndefined();
      expect(h.tour.state().status).toBe('running');
      expect(h.events.some((e) => e.type === 'dealOutdated') || h.tour.state().eliminations.length > 0).toBe(true);
    }
    expect(checked).toBeGreaterThan(2);
  });

  // All-in with cards still to come: the engine already knows the result, the table shows it a few seconds later. Until
  // then the standings, the deal dialog and the answers of the server must look as they did before the hand.
  it('při dokládání karet po all-inu turnaj neprozradí výsledek: pořadí i podklady dohody ukazují žetony před handou', async () => {
    let checked = 0;
    let wouldLeak = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const h = started(SLOW, 4, seed);
      let before: Record<string, number | null> = {};
      const hidden = await playUntil(h, seed + 300, () => {
        if (h.table.currentPhase() === 'hand') before = Object.fromEntries(h.users.map((u) => [u, h.table.chipsOf(u)]));
        return h.table.outcomeHidden();
      });
      if (!hidden) continue;
      checked++;
      expect(h.table.viewFor(null).winners).toBeNull();
      const playing = h.tour.state().players.filter((p) => p.status === 'playing').map((p) => p.userId);
      if (playing.some((u) => h.table.chipsOf(u) !== before[u])) wouldLeak++;
      for (const row of h.tour.standings()) if (playing.includes(row.userId)) expect(row.chips, `seed ${seed} ${row.userId}`).toBe(before[row.userId]);
      for (const row of h.tour.dealOptions('u1').participants) expect(row.chips, `seed ${seed} ${row.userId}`).toBe(before[row.userId]);
      // the same answer whoever is winning, so the refusal itself tells nothing
      expect(h.tour.dealBlocker()).toBe('DEAL_BUST_PENDING');
      for (const u of playing) expect(() => h.tour.proposeDeal(u, { method: 'equal' })).toThrow(/DEAL_BUST_PENDING/);
    }
    expect(checked).toBeGreaterThan(3);
    expect(wouldLeak).toBeGreaterThan(2);
  });

  it('při dokládání karet už nejde dohlasovat dřívější návrh dohody (hráči vidí, kdo vede)', async () => {
    let checked = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const h = started(SLOW, 4, seed);
      h.tour.proposeDeal('u1', { method: 'equal' });
      h.tour.voteDeal('u2', true);
      const hidden = await playUntil(h, seed + 300, () => h.table.outcomeHidden() || h.tour.dealOptions('u1').vote?.status !== 'open', 4000);
      if (!hidden || !h.table.outcomeHidden() || h.tour.dealOptions('u1').vote?.status !== 'open') continue;
      checked++;
      expect(() => h.tour.voteDeal('u3', true)).toThrow(/DEAL_STALE/);
      expect(h.tour.dealOptions('u1').vote!.status).toBe('cancelled');
      expect(h.tour.state().deal).toBeUndefined();
    }
    expect(checked).toBeGreaterThan(1);
  });

  // At `handEnd` the table still reports the chips of the running hand (stack plus what went into the pot, although the
  // pot is already paid out), so judging the proposal there cancelled it even when the hand changed nothing (split pot).
  it('konec handy sám návrh dohody neruší; rozhoduje až stav po úplném dohrání handy', () => {
    const h = started(SLOW);
    h.tour.proposeDeal('u1', { method: 'equal' });
    const real = h.table.chipsOf.bind(h.table);
    (h.table as unknown as { chipsOf: (u: string) => number | null }).chipsOf = (u) => (real(u) ?? 0) + 40;
    h.tour.onTableEvent({ type: 'handEnd', handId: 'x', board: [], winners: [], showdown: true, record: {} } as never);
    (h.table as unknown as { chipsOf: (u: string) => number | null }).chipsOf = real;
    expect(h.tour.dealOptions('u1').vote!.status).toBe('open');
    h.tour.onTableEvent({ type: 'handFinished', handId: 'x' } as never);
    expect(h.tour.dealOptions('u1').vote!.status).toBe('open');
    expect(h.events.some((e) => e.type === 'dealOutdated')).toBe(false);
  });

  it('dohoda přijatá během téže handy (žetony se nezměnily) platí', async () => {
    const h = started(SLOW);
    await playUntil(h, 5, () => h.table.currentPhase() === 'hand');
    h.tour.proposeDeal('u1', { method: 'equal' });
    voteAll(h);
    await Promise.resolve();
    expect(h.tour.state().status).toBe('finished');
    expect(h.tour.state().results!.map((r) => r.payout)).toEqual([100, 100, 100, 100]);
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
  });

  it('hráč, který vypadl a rozhoduje se o rebuy, zruší rozjednané hlasování a hlasovat nesmí', () => {
    const h = started({ 'tournament.rebuyEnabled': true, 'tournament.rebuyUntilLevel': 1, 'tournament.rebuyWhen': 'busted', 'tournament.breakEveryLevels': 0 });
    // the level moves on while the hand from level 1 is still being played: rebuy is closed for new hands (a deal may be
    // proposed), but whoever busts in that hand still decides by the level the hand was played in
    for (let i = 0; i < 200 && h.tour.levelNumber() < 2; i++) h.clock.advance(1000);
    expect(h.tour.levelNumber()).toBe(2);
    (h.tour as unknown as { playedLevel: Map<string, number> }).playedLevel.set('u2', 1);
    expect(h.tour.dealBlocker()).toBeNull();
    h.tour.proposeDeal('u1', { method: 'equal' });
    expect(h.tour.dealOptions('u1').vote!.status).toBe('open');
    h.tour.onTableEvent({ type: 'bust', players: [{ userId: 'u2', startStack: 100 }], hand: [] } as never);
    expect(h.tour.state().players.find((p) => p.userId === 'u2')!.status).toBe('deciding');
    expect(h.tour.dealOptions('u1').vote!.status).toBe('cancelled');
    expect(() => h.tour.voteDeal('u2', true)).toThrow(/NO_VOTE/);
    expect(h.tour.dealBlocker()).toBe('DEAL_PLAYERS');
  });

  it('dohoda s PKO bounty: zbývající hlavy se vyplatí zbývajícím a účet bounty je nulový', async () => {
    const h = started({ 'tournament.bountyType': 'pko', 'tournament.bountyPercent': 40, 'tournament.pkoCashPercent': 50 });
    h.tour.proposeDeal('u1', { method: 'equal' });
    voteAll(h);
    await Promise.resolve();
    expect(h.tour.state().status).toBe('finished');
    expect(h.money.bountyBank('T')).toBe(0);
    const earned = h.tour.state().results!.reduce((n, r) => n + (r.bounty ?? 0), 0);
    expect(earned).toBe(4 * 40);
    expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
  });

  it('návrh organizátora (bez hráče) nemá automatický souhlas', () => {
    const h = started();
    h.tour.proposeDeal(null, { method: 'equal' });
    const v = h.tour.dealOptions('u1').vote!;
    expect(v.proposer).toBeNull();
    expect(v.voters.every((x) => !x.voted)).toBe(true);
  });

  // Found by the random simulation (payout-sim.test.ts): a deal with a kept part agreed while the one-off add-on offer
  // was still open; add-ons bought afterwards stayed on the tournament account and nobody got them.
  it('dohodu nejde navrhnout, dokud běží jednorázová nabídka add-onu', () => {
    const h = started({ 'tournament.addonEnabled': true, 'tournament.addonFromLevel': 1, 'tournament.addonUntilLevel': 1, 'tournament.addonCost': 100, 'tournament.addonChips': 500, 'tournament.addonMode': 'offer', 'tournament.addonOfferSeconds': 30, 'tournament.levelMinutes': 1, 'tournament.breakEveryLevels': 0 });
    for (let i = 0; i < 400 && h.tour.addonOfferUntil() === null; i++) h.clock.advance(1000);
    expect(h.tour.addonOffered('u1')).toBe(true);
    expect(h.tour.dealOptions('u1').blocked).toBe('DEAL_WINDOWS_OPEN');
    expect(() => h.tour.proposeDeal('u1', { method: 'equal' })).toThrow(/DEAL_WINDOWS_OPEN/);
    h.tour.addon('u2');
    h.clock.advance(31_000);
    expect(h.tour.addonOfferUntil()).toBeNull();
    expect(h.tour.dealOptions('u1').blocked).toBeNull();
    // the deal now counts with the add-on money
    expect(h.tour.dealOptions('u1').total).toBe(500);
  });

  it('po uzavřené dohodě už do prize poolu nikdo nepřidá a nová platba zruší rozjednané hlasování', async () => {
    const pay = (h: Harness, key: string) => (h.tour as unknown as { pay(userId: string, kind: string, cost: number, fee: number, key: string): number }).pay('u1', 'turnaj_addon', 100, 0, key);
    // a payment while the vote is open makes the proposal outdated
    const open = started();
    open.tour.proposeDeal('u1', { method: 'equal' });
    expect(open.tour.dealOptions('u1').vote!.status).toBe('open');
    pay(open, 'test:during-vote');
    expect(open.tour.dealOptions('u1').vote!.status).toBe('cancelled');
    expect(open.tour.state().deal).toBeUndefined();
    // after a deal that leaves a part in play nothing more can be paid in, and the whole pool is paid out at the end
    const h = started({ 'tournament.dealKeepMaxPercent': 20 });
    h.tour.proposeDeal('u1', { method: 'equal', keep: 40 });
    voteAll(h);
    expect(h.tour.state().deal).toMatchObject({ keep: 40 });
    expect(h.tour.state().status).toBe('running');
    expect(() => pay(h, 'test:after-deal')).toThrow(/DEAL_DONE/);
    await play(h, { seed: 5 });
    const st = h.tour.state();
    expect(st.status).toBe('finished');
    expect(st.results!.reduce((a, r) => a + r.payout, 0)).toBe(400);
    expect(h.money.pool('T')).toBe(0);
    expect(st.results![0]!.payout).toBe(90 + 40);
  });
});

describe('turnaj zdarma', () => {
  // Found by the random simulation: a re-entry into a tournament with no buy-in and no fee crashed on a zero payment.
  it('nový vstup (re-entry) nic neúčtuje a nespadne', () => {
    const h = harness({ 'tournament.buyIn': 0, 'tournament.fee': 0, 'tournament.guarantee': 300, 'tournament.reentryEnabled': true, 'tournament.reentryMax': 1, 'tournament.lateRegLevels': 3 }, 4);
    registerAll(h);
    h.tour.start();
    h.tour.onTableEvent({ type: 'bust', players: [{ userId: 'u1', startStack: 100 }], hand: [] } as never);
    h.tour.reenter('u1');
    const me = h.tour.state().players.find((p) => p.userId === 'u1')!;
    expect(me.status).toBe('playing');
    expect(me.entries).toBe(2);
    expect(h.tour.state().payments).toHaveLength(0);
    expect(h.ledger.balance(accounts.wallet('u1'))).toBe(WALLET);
    expect(() => h.tour.reenter('u1')).toThrow(TournamentError);
  });
});

describe('turnaj: odložená přestávka (ruční události stolu)', () => {
  const setup = (over: Record<string, number | boolean | string> = {}) => {
    const h = harness({ 'tournament.structure': '10/20, 20/40, 30/60', 'tournament.breakEveryLevels': 1, 'tournament.breakMinutes': 3, ...over }, 3);
    registerAll(h);
    h.tour.start();
    h.table.stop(); // jen ruční události níže
    h.tour.onTableEvent({ type: 'handStart', handId: 'h1', handNumber: 1, buttonSeat: 0, players: [] } as never);
    return h;
  };

  it('level skončí uprostřed handy: přestávka nezačne ani po handEnd, až po handFinished', () => {
    const h = setup();
    h.clock.advance(60_000 + 10);
    expect(h.tour.state().onBreak).toBe(false);
    expect(h.tour.state().breakPending).toBe(true);
    h.tour.onTableEvent({ type: 'handEnd', handId: 'h1', board: [], winners: [], showdown: true, record: {} } as never);
    expect(h.tour.state().onBreak).toBe(false); // handa se ještě dokládá
    h.tour.onTableEvent({ type: 'handFinished', handId: 'h1' } as never);
    expect(h.tour.state().onBreak).toBe(true);
    expect(h.tour.state().breakPending).toBe(false);
    expect(h.events.some((e) => e.type === 'break')).toBe(true);
  });

  it('přestávka i nabídka add-onu se spustí společně až po konci handy (nejdřív add-on, pak přestávka)', () => {
    const h = setup({ 'tournament.addonEnabled': true, 'tournament.addonMode': 'offer', 'tournament.addonFromLevel': 1, 'tournament.addonUntilLevel': 1, 'tournament.addonOfferSeconds': 30, 'tournament.addonCost': 50, 'tournament.addonChips': 500 });
    h.clock.advance(60_000 + 10);
    expect(h.tour.addonOfferUntil()).toBeNull();
    expect(h.tour.state().onBreak).toBe(false);
    h.tour.onTableEvent({ type: 'handFinished', handId: 'h1' } as never);
    expect(h.tour.addonOfferUntil()).not.toBeNull();
    expect(h.tour.state().onBreak).toBe(true);
  });

  it('nedohraná handa (pojistka): přestávka začne po nastavené době', () => {
    const h = setup({ 'tournament.addonOfferMaxWaitSeconds': 45 });
    h.clock.advance(60_000 + 10);
    expect(h.tour.state().onBreak).toBe(false);
    h.clock.advance(46_000);
    expect(h.tour.state().onBreak).toBe(true);
  });

  it('bez rozehrané handy začne přestávka hned', () => {
    const h = setup();
    h.tour.onTableEvent({ type: 'handFinished', handId: 'h1' } as never);
    h.clock.advance(60_000 + 10);
    expect(h.tour.state().onBreak).toBe(true);
  });
});

/** Posouvá hodiny po vteřině, dokud neplatí podmínka (přestávka začne až po dohrání rozehrané handy, takže o pár vteřin později než hodiny levelu). */
const advanceUntil = (h: Harness, cond: () => boolean, maxSeconds = 300) => {
  for (let i = 0; i < maxSeconds && !cond(); i++) h.clock.advance(1000);
};

describe('turnaj: hodiny a přestávky', () => {
  it('level roste podle času, přestávka zastaví rozdávání a hodiny, pauza zmrazí čas', () => {
    const h = harness({ 'tournament.structure': '10/20, 20/40, 30/60, 40/80', 'tournament.breakEveryLevels': 2, 'tournament.breakMinutes': 3 }, 3);
    registerAll(h);
    h.tour.start();
    expect(h.tour.currentLevel()).toEqual({ smallBlind: 10, bigBlind: 20, ante: 0 });
    expect(h.tableBlinds()).toEqual([10, 20]);
    h.clock.advance(60_000);
    expect(h.tour.levelNumber()).toBe(2);
    expect(h.tableBlinds()).toEqual([20, 40]);
    // konec 2. levelu = přestávka (rozdávání stojí, level se nemění); začne po dohrání rozehrané handy
    advanceUntil(h, () => h.tour.state().onBreak);
    expect(h.tour.state().onBreak).toBe(true);
    expect(h.tour.levelNumber()).toBe(2);
    const startsBefore = h.handStarts.length;
    h.clock.advance(2 * 60_000);
    expect(h.handStarts.length).toBeLessThanOrEqual(startsBefore + 1);
    advanceUntil(h, () => !h.tour.state().onBreak);
    expect(h.tour.state().onBreak).toBe(false);
    expect(h.tour.levelNumber()).toBe(3);
    // pauza zmrazí hodiny
    const left = h.tour.clockRemainingMs()!;
    h.tour.pause();
    h.clock.advance(10 * 60_000);
    expect(h.tour.clockRemainingMs()).toBe(left);
    h.tour.resume();
    h.clock.advance(left + 10);
    expect(h.tour.levelNumber()).toBe(4);
    // konec 4. levelu = přestávka (i za posledním zadaným levelem); pak se blindy dál zdvojnásobují (turnaj se vždy dohraje)
    advanceUntil(h, () => h.tour.state().onBreak);
    expect(h.tour.state().onBreak).toBe(true);
    advanceUntil(h, () => h.tour.levelNumber() >= 5);
    expect(h.tour.levelNumber()).toBe(5);
    expect(h.tour.currentLevel()).toEqual({ smallBlind: 80, bigBlind: 160, ante: 0 });
    expect(h.tableBlinds()).toEqual([80, 160]);
  });

  it('přestávka jen jednou: po N-tém levelu, pak už ne', () => {
    const h = harness({ 'tournament.structure': '10/20, 20/40, 30/60, 40/80, 50/100', 'tournament.breakEveryLevels': 2, 'tournament.breakMinutes': 3, 'tournament.breakRepeat': false }, 3);
    registerAll(h);
    h.tour.start();
    advanceUntil(h, () => h.tour.state().onBreak);
    expect(h.tour.state().onBreak).toBe(true);
    advanceUntil(h, () => h.tour.levelNumber() >= 3);
    expect(h.tour.levelNumber()).toBe(3);
    h.clock.advance(2 * 60_000 + 10);
    expect(h.tour.state().onBreak).toBe(false);
    expect(h.tour.levelNumber()).toBe(5);
  });

  it('level podle počtu hand', async () => {
    const h = harness({ 'tournament.structure': '10/20, 20/40, 30/60', 'tournament.levelMode': 'hands', 'tournament.levelHands': 3 }, 3);
    registerAll(h);
    h.tour.start();
    const hands = () => h.events.filter((e) => e.type === 'level').length;
    expect(hands()).toBe(1);
    for (let i = 0; i < 4000 && h.tour.levelNumber() < 2 && h.tour.state().status === 'running'; i++) {
      const v = h.table.viewFor(null);
      if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
        const p = v.seats.find((s) => s.seat === v.actingSeat)!;
        h.table.act(p.playerId, { type: 'fold' });
      }
      h.clock.advance(300);
    }
    expect(h.tour.levelNumber()).toBe(2);
  });

  it('chybná struktura a výplaty se odmítnou při ověření', () => {
    expect(() => harness({ 'tournament.structure': '50/25' }).tour.validate()).toThrow(/BAD_STRUCTURE/);
    expect(() => harness({ 'tournament.payoutPreset': 'custom', 'tournament.payoutCustom': '50,30' }).tour.validate()).toThrow(/BAD_PAYOUT/);
    expect(() => harness().tour.validate()).not.toThrow();
  });
});

describe('turnaj: nové volby rebuy a add-onu (simulace s boty)', { timeout: 300_000 }, () => {
  const combos: { mode: string; hold: boolean; stops: boolean; below: number }[] = [];
  for (const mode of ['window', 'offer', 'both']) for (const hold of [false, true]) for (const stops of [false, true]) for (const below of [0, 3000]) combos.push({ mode, hold, stops, below });
  combos.forEach((c, i) => {
    it(`add-on ${c.mode}, čekání ${c.hold}, zastavení odpočtu ${c.stops}, rebuy do ${c.below}: dohraje se a součty sedí`, async () => {
      const seed = 200 + i;
      const h = harness(
        {
          'tournament.rebuyEnabled': true,
          'tournament.rebuyWhen': 'belowStart',
          'tournament.rebuyBelowChips': c.below,
          'tournament.rebuyUntilLevel': 4,
          'tournament.rebuyMax': 2,
          'tournament.rebuyDecisionSeconds': 20,
          'tournament.rebuyHoldsGame': c.hold,
          'tournament.rebuyTimerStops': c.stops,
          'tournament.addonEnabled': true,
          'tournament.addonMode': c.mode,
          'tournament.addonFromLevel': 3,
          'tournament.addonUntilLevel': 4,
          'tournament.addonOfferSeconds': 15,
          'tournament.addonCost': 50,
          'tournament.addonChips': 1000,
          'tournament.payoutPreset': 'top3',
          'tournament.breakEveryLevels': 3,
          'tournament.breakMinutes': 1,
        },
        6,
        seed,
      );
      registerAll(h);
      h.tour.start();
      // náhodná pauza a obnovení, ať se vyzkouší i zastavení odpočtu
      const rnd = seededRandom(seed);
      for (let k = 0; k < 40 && h.tour.state().status === 'running'; k++) {
        await play(h, { seed: seed + k, chaos: true, maxSteps: 150 });
        if (h.tour.state().status !== 'running') break;
        if (rnd() < 0.5) {
          h.tour.pause();
          h.clock.advance(30_000);
          h.tour.resume();
        }
      }
      await play(h, { seed, chaos: true });
      const st = h.tour.state();
      expect(st.status).toBe('finished');
      expect(h.money.pool('T')).toBe(0);
      expect(h.ledger.totalIsZero(allAccounts(h))).toBe(true);
    });
  });
});

describe('turnaj: přestávka a nabídka add-onu až po úplném dohrání handy', () => {
  /** Rozehraje turnaj po malých krocích a zaznamená, v jaké fázi stolu začala přestávka a otevřela se nabídka add-onu. */
  async function watch(over: Record<string, number | boolean | string>, seed: number, steps = 6000) {
    const h = harness(
      {
        'tournament.structure': '10/20, 20/40, 40/80, 80/160, 160/320, 320/640',
        'tournament.startingStack': 4000,
        'tournament.rebuyEnabled': true,
        'tournament.rebuyUntilLevel': 6,
        'tournament.rebuyMax': 20,
        'tournament.rebuyCost': 100,
        'tournament.rebuyChips': 1000,
        'tournament.breakEveryLevels': 1,
        'tournament.breakMinutes': 1,
        'tournament.addonEnabled': true,
        'tournament.addonMode': 'both',
        'tournament.addonFromLevel': 1,
        'tournament.addonUntilLevel': 1,
        'tournament.addonOfferSeconds': 20,
        'tournament.addonCost': 100,
        'tournament.addonChips': 300,
        'special.runItTwice': true,
        'special.runItVoteSeconds': 2,
        'special.rabbitHunt': true,
        'special.rabbitHuntSeconds': 3,
        'time.runItDelayMs': 400,
        'time.showdownMs': 600,
        'time.potToWinnerMs': 400,
        ...over,
      },
      6,
      seed,
    );
    for (const u of h.users) h.tour.register(u, u);
    h.tour.start();
    const rnd = seededRandom(seed);
    const bad: string[] = [];
    let wasBreak = false;
    let hadOffer = false;
    let breaks = 0;
    let offers = 0;
    for (let i = 0; i < steps && h.tour.state().status === 'running'; i++) {
      const v = h.table.viewFor(null);
      if (h.table.currentPhase() === 'hand' && v.actingSeat !== null) {
        const p = v.seats.find((x) => x.seat === v.actingSeat)!;
        const legal = h.table.viewFor(p.playerId).legal;
        if (legal) h.table.act(p.playerId, randomLegalAction(legal, rnd));
      }
      for (const p of h.tour.state().players) if (p.status === 'deciding') tryIt(() => h.tour.rebuy(p.userId));
      h.clock.advance(50 + Math.floor(rnd() * 250));
      await Promise.resolve();
      const phase = h.table.currentPhase();
      const mid = phase === 'hand' || phase === 'runout' || !!h.table.viewFor(null).choice || !!h.table.viewFor(null).vote;
      const onBreak = h.tour.state().onBreak;
      if (onBreak && !wasBreak) {
        breaks++;
        if (mid) bad.push(`přestávka začala za běhu handy (fáze ${phase}, krok ${i})`);
      }
      wasBreak = onBreak;
      const offer = h.tour.addonOfferUntil() !== null;
      if (offer && !hadOffer) {
        offers++;
        if (mid) bad.push(`nabídka add-onu se otevřela za běhu handy (fáze ${phase}, krok ${i})`);
      }
      hadOffer = offer;
    }
    return { h, bad, breaks, offers };
  }

  for (const seed of [3, 7, 11, 21]) {
    it(`seed ${seed}: přestávka ani nabídka add-onu nezačne, dokud se hraje handa (all-in, run it twice, showdown)`, async () => {
      const { bad, breaks } = await watch({}, seed);
      expect(breaks).toBeGreaterThan(0);
      expect(bad).toEqual([]);
    });
  }
});


describe('pozdní registrace: platba až po ověření místa (audit 2. 11. 2026)', () => {
  it('plný stůl odmítne pozdní registraci před platbou a peněženka zůstane beze změny', async () => {
    const h = harness({ 'tournament.lateRegLevels': 3, 'table.seats': 2, 'tournament.minPlayers': 2 }, 3);
    h.tour.register('u1', 'U1');
    h.tour.register('u2', 'U2');
    h.tour.start();
    expect(h.tour.lateRegOpen()).toBe(true);
    const before = h.ledger.balance(accounts.wallet('u3'));
    expect(() => h.tour.register('u3', 'U3')).toThrowError(expect.objectContaining({ code: 'FULL' }));
    expect(h.ledger.balance(accounts.wallet('u3'))).toBe(before);
    expect(h.tour.state().players.some((p) => p.userId === 'u3')).toBe(false);
  });

  it('když usazení selže až po platbě, platba se vrátí a hráč není v turnaji', () => {
    const clock = new FakeClock();
    const ledger = new Ledger();
    const money = new TournamentMoney(ledger);
    const settings = resolveSettings(reg, [{ scope: 'global', values: { 'tournament.buyIn': 100, 'tournament.fee': 10, 'tournament.startingStack': 1500, 'tournament.lateRegLevels': 3, 'tournament.minPlayers': 2, 'tournament.levelMinutes': 1 } }]).values;
    const cash = new CashService(ledger);
    for (const u of ['u1', 'u2', 'u3']) cash.mint(u, 1000, `m-${u}`);
    const tour = new Tournament({ id: 'T', settings: () => settings, clock, money });
    const seated = new Map<string, number>();
    let failNext = false;
    // stůl, který hlásí volné místo, ale usazení selže (stav se mezitím změnil)
    tour.attachTable({
      seatTournamentPlayer: (userId, _name, seat) => {
        if (failNext) throw new Error('INVALID_SEAT');
        seated.set(userId, seat);
      },
      addTournamentChips: () => undefined,
      removeTournamentPlayer: (userId) => void seated.delete(userId),
      chipsOf: () => 1500,
      hold: () => undefined,
      release: () => undefined,
      playersSeated: () => [...seated].map(([userId, seat]) => ({ userId, seat })),
      close: () => undefined,
      canSeat: () => true,
    });
    tour.register('u1', 'U1');
    tour.register('u2', 'U2');
    tour.start();
    failNext = true;
    expect(() => tour.register('u3', 'U3')).toThrowError(expect.objectContaining({ code: 'FULL' }));
    expect(ledger.balance(accounts.wallet('u3'))).toBe(1000);
    expect(tour.state().players.some((p) => p.userId === 'u3')).toBe(false);
    expect(ledger.balance(accounts.tournament('T'))).toBe(200);
    expect(ledger.balance(accounts.house())).toBe(20);
    // po uvolnění místa už registrace projde
    failNext = false;
    tour.register('u3', 'U3');
    expect(ledger.balance(accounts.wallet('u3'))).toBe(890);
    expect(ledger.balance(accounts.tournament('T'))).toBe(300);
  });
});

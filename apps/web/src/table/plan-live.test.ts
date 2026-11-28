import { describe, expect, it } from 'vitest';
// Skutečný stůl a účetní kniha leží v jiných balíčcích než web; test je bere přímo ze zdrojů.
import { CashService, Ledger } from '../../../../packages/ledger/src/index';
import { createDefaultRegistry, type SettingValues } from '@kb/shared';
import { randomLegalAction, seededRandom } from '../../../../packages/game-core/src/bot';
import { FakeClock } from '../../../../packages/game-core/src/clock';
import { TableActor } from '../../../../packages/game-core/src/table-actor';
import type { PlayerAction, TableView } from '@kb/game-core';
import { offeredPlans, planCallAmount, planTarget, resolvePlan, stepPlan, type PlanState } from './plan';

const reg = createDefaultRegistry();

/**
 * Celé hry se skutečným stolem: hráč u0 má pořád zvolený plán „Check / Fold“ a jeho plán se vyhodnocuje stejně jako v prohlížeči
 * (stepPlan na skutečném pohledu stolu). Plán smí složit jen tehdy, když hráč opravdu musí něco doplatit; když je check zadarmo, musí checkovat.
 */
function play(seed: number, over: Record<string, number | boolean | string> = {}) {
  const rnd = seededRandom(seed);
  const clock = new FakeClock();
  const cash = new CashService(new Ledger());
  const settings = { ...reg.defaults(), 'cash.minBuyInBb': 5, 'cash.maxBuyInBb': 500, 'time.betweenHandsMs': 100, 'time.showdownMs': 100, 'time.potToWinnerMs': 100, 'time.allInRunoutDelayMs': 50, 'time.allInRiverDramaMs': 50, 'odds.enabled': false, ...over } as SettingValues;
  const actor = new TableActor({ tableId: 't', settings: () => settings, clock, cash, randomProvider: seededRandom(seed + 1) });
  const bb = Number(settings['table.bigBlind']);
  const n = 3 + (seed % 4);
  for (let i = 0; i < n; i++) {
    cash.mint(`u${i}`, 1_000_000, `m${i}`);
    actor.join(`u${i}`, `U${i}`, i, bb * 100);
  }
  const ME = 'u0';
  let plan = null as PlanState | null;
  let checks = 0;
  let folds = 0;
  let dropsOnTurn = 0;
  const problems: string[] = [];
  for (let step = 0; step < 1500; step++) {
    clock.advance(60);
    const v = actor.viewFor(ME) as TableView;
    const publicView = actor.viewFor(null) as TableView;
    if (actor.currentPhase() === 'hand' && publicView.actingSeat !== null) {
      const acting = publicView.seats.find((s) => s.seat === publicView.actingSeat)!;
      if (acting.playerId === ME) {
        // Prohlížeč: pohled dorazí, plán se vyhodnotí a případně se pošle akce.
        if (!plan) plan = { plan: 'checkFold', tableId: 't', handId: v.handId!, callAmount: 0, street: v.street };
        const chosenOn = plan.street;
        const stepRes = stepPlan(plan, v, 't');
        if (stepRes.kind === 'drop') {
          plan = null;
          dropsOnTurn++;
        }
        if (stepRes.kind === 'act') {
          plan = null;
          if (chosenOn !== v.street) problems.push(`seed ${seed}: plán z kola ${chosenOn} se provedl v kole ${v.street}`);
          const legal = v.legal!;
          const action = stepRes.action as PlayerAction;
          if (action.type === 'check') checks++;
          else if (action.type === 'fold') {
            folds++;
            if (legal.canCheck || legal.callAmount === 0) problems.push(`seed ${seed}: plán složil, ač šlo zadarmo checkovat (${v.street})`);
          } else problems.push(`seed ${seed}: plán poslal neočekávanou akci ${action.type}`);
          actor.act(ME, action, v.handId ?? undefined);
          continue;
        }
        if (stepRes.kind === 'keep') {
          // mimo tah to nenastane; tady by hráč stejně musel odehrát sám
          actor.act(ME, randomLegalAction(v.legal!, rnd));
          continue;
        }
        // plán se zrušil (jiná handa nebo další kolo sázek): hráč hraje sám
        actor.act(ME, randomLegalAction(v.legal!, rnd));
        continue;
      }
      // Čekám na soupeře: plán se zvolí dopředu (jako klik na tlačítko), vázaný na právě rozehranou handu a kolo sázek.
      // Nezvolí se znovu, dokud se neprovede nebo nezruší: když soupeřova akce kolo sázek uzavře, čeká plán z minulého kola
      // až do mého tahu v dalším kole a tam se musí zrušit.
      const target = planTarget(v);
      if (!plan && target !== null) plan = { plan: 'checkFold', tableId: 't', handId: target, callAmount: 0, street: v.street };
      const legal = actor.viewFor(acting.playerId).legal;
      if (legal) actor.act(acting.playerId, randomLegalAction(legal, rnd));
    }
  }
  return { checks, folds, problems, dropsOnTurn };
}

describe('plán Check / Fold na skutečných hrách', () => {
  for (const [name, over] of [
    ['základní', {}],
    ['straddle a ante', { 'table.straddleEnabled': true, 'table.straddleMandatory': true, 'table.ante': 2 }],
    ['pot-limit', { 'table.bettingLimit': 'potLimit' }],
  ] as [string, Record<string, number | boolean | string>][]) {
    it(`${name}: skládá jen tehdy, když je co doplácet, jinak checkuje`, () => {
      let checks = 0;
      let folds = 0;
      let dropsOnTurn = 0;
      const problems: string[] = [];
      for (let seed = 1; seed <= 10; seed++) {
        const r = play(seed, over);
        checks += r.checks;
        folds += r.folds;
        dropsOnTurn += r.dropsOnTurn;
        problems.push(...r.problems);
      }
      expect(problems.slice(0, 5)).toEqual([]);
      // oba případy se opravdu vyskytly, takže test něco dokazuje
      expect(checks).toBeGreaterThan(10);
      expect(folds).toBeGreaterThan(10);
      // i plán zvolený v minulém kole sázek (nebo minulé handě) opravdu přišel na řadu a zrušil se, místo aby se provedl
      expect(dropsOnTurn).toBeGreaterThan(10);
    });
  }
});

/**
 * Nabídka plánovaných tahů na skutečných hrách: všichni hrají náhodně a v každém stavu stolu se ověřuje, že
 * - každý nabízený tah jde na tahu opravdu provést a částka u „Call“ sedí s tím, co chce stůl,
 * - „Check“ se nabízí právě tehdy, když je zadarmo,
 * - hráč nepřijde na tah v handě, o které nabídka tvrdila, že v ní už na tah nepřijde (plán by se vázal na špatnou handu).
 */
function playOffers(seed: number, over: Record<string, number | boolean | string> = {}) {
  const rnd = seededRandom(seed);
  const clock = new FakeClock();
  const cash = new CashService(new Ledger());
  const settings = { ...reg.defaults(), 'cash.minBuyInBb': 5, 'cash.maxBuyInBb': 500, 'time.betweenHandsMs': 100, 'time.showdownMs': 100, 'time.potToWinnerMs': 100, 'time.allInRunoutDelayMs': 50, 'time.allInRiverDramaMs': 50, 'odds.enabled': false, ...over } as SettingValues;
  const actor = new TableActor({ tableId: 't', settings: () => settings, clock, cash, randomProvider: seededRandom(seed + 1) });
  const bb = Number(settings['table.bigBlind']);
  const n = 2 + (seed % 5);
  for (let i = 0; i < n; i++) {
    cash.mint(`u${i}`, 1_000_000, `m${i}`);
    // různě hluboké stacky, aby docházelo k all-inům a krátkým blindům
    actor.join(`u${i}`, `U${i}`, i, bb * (5 + ((seed * 7 + i * 13) % 60)));
  }
  const ME = 'u0';
  const problems: string[] = [];
  const noMoreTurn = new Set<string>();
  let turns = 0;
  let waits = 0;
  let nextHandOffers = 0;
  for (let step = 0; step < 1500; step++) {
    clock.advance(60);
    const v = actor.viewFor(ME) as TableView;
    const offered = offeredPlans(v);
    const where = `seed ${seed}, handa ${v.handNumber}, ${v.street}`;
    if (v.legal) {
      turns++;
      if (planTarget(v) !== v.handId) problems.push(`${where}: jsem na tahu, ale plánovat by nešlo`);
      if (v.handId && noMoreTurn.has(v.handId)) problems.push(`${where}: na tahu v handě, kde už tah neměl přijít`);
      for (const p of offered) if (resolvePlan(p, v.legal) === null) problems.push(`${where}: nabízený tah ${p} nejde provést`);
      if (offered.includes('check') !== v.legal.canCheck) problems.push(`${where}: Check nabízen=${offered.includes('check')}, dovolen=${v.legal.canCheck}`);
      if (offered.includes('call') !== v.legal.callAmount > 0) problems.push(`${where}: Call nabízen=${offered.includes('call')}, k dorovnání ${v.legal.callAmount}`);
      if (planCallAmount(v) !== v.legal.callAmount) problems.push(`${where}: Call ukazuje ${planCallAmount(v)}, stůl chce ${v.legal.callAmount}`);
    } else if (v.handId !== null && v.winners === null) {
      if (planTarget(v) === null) {
        noMoreTurn.add(v.handId);
        nextHandOffers++;
        if (offered.length > 0) problems.push(`${where}: plánované tahy nabízeny, i když už na tah nepřijdu (${offered.join(', ')})`);
      } else waits++;
    }
    const publicView = actor.viewFor(null) as TableView;
    if (actor.currentPhase() === 'hand' && publicView.actingSeat !== null) {
      const acting = publicView.seats.find((s) => s.seat === publicView.actingSeat)!;
      const legal = actor.viewFor(acting.playerId).legal;
      if (legal) actor.act(acting.playerId, randomLegalAction(legal, rnd));
    }
    // kdo zkrachoval, dokoupí se, aby se hrálo dál
    for (const s of publicView.seats) if (s.stack === 0 && actor.currentPhase() !== 'hand') try { actor.topUp(s.playerId, bb * 20); } catch { /* dokoupení není vždy možné */ }
  }
  return { problems, turns, waits, nextHandOffers };
}

describe('nabídka plánovaných tahů na skutečných hrách', () => {
  for (const [name, over] of [
    ['no-limit', {}],
    ['straddle a ante', { 'table.straddleEnabled': true, 'table.straddleMandatory': true, 'table.ante': 2 }],
    ['pot-limit', { 'table.bettingLimit': 'potLimit' }],
    ['fixed-limit', { 'table.bettingLimit': 'fixedLimit' }],
  ] as [string, Record<string, number | boolean | string>][]) {
    it(`${name}: nabízené tahy jdou provést a plán se váže na správnou handu`, () => {
      const problems: string[] = [];
      let turns = 0;
      let waits = 0;
      let nextHandOffers = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const r = playOffers(seed, over);
        problems.push(...r.problems);
        turns += r.turns;
        waits += r.waits;
        nextHandOffers += r.nextHandOffers;
      }
      expect(problems.slice(0, 8)).toEqual([]);
      expect(turns).toBeGreaterThan(100);
      expect(waits).toBeGreaterThan(100);
      expect(nextHandOffers).toBeGreaterThan(100);
    });
  }
});

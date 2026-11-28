import { describe, expect, it } from 'vitest';
import type { LegalActions, TableView } from '@kb/game-core';
import { autoPrefKeys, cardPrefKeys, currentCallAmount, currentPlan, offeredPlans, planCallAmount, planFor, planTarget, resolvePlan, setPlan, stepPlan, tapHeld, type PlanState } from './plan';

const legal = (over: Partial<LegalActions> = {}): LegalActions => ({ canFold: true, canCheck: false, callAmount: 0, canBet: false, canRaise: false, minRaiseTo: 0, maxRaiseTo: 0, ...over });

describe('plánovaný tah', () => {
  it('check/fold: checkne, když to jde, jinak foldne', () => {
    expect(resolvePlan('checkFold', legal({ canCheck: true }))).toEqual({ type: 'check' });
    expect(resolvePlan('checkFold', legal({ callAmount: 20 }))).toEqual({ type: 'fold' });
  });
  it('check jen když je zadarmo; call i když je to zadarmo (check), jinak dorovná', () => {
    expect(resolvePlan('check', legal({ callAmount: 20 }))).toBeNull();
    expect(resolvePlan('check', legal({ canCheck: true }))).toEqual({ type: 'check' });
    expect(resolvePlan('call', legal({ callAmount: 20 }))).toEqual({ type: 'call' });
    expect(resolvePlan('call', legal({ canCheck: true }))).toEqual({ type: 'check' });
  });
  it('all-in jen když je co sázet nebo dorovnat', () => {
    expect(resolvePlan('allIn', legal({ canRaise: true }))).toEqual({ type: 'allIn' });
    expect(resolvePlan('allIn', legal({ callAmount: 20 }))).toEqual({ type: 'allIn' });
    expect(resolvePlan('allIn', legal())).toBeNull();
  });
  it('fold vždy, pokud je dovolený', () => {
    expect(resolvePlan('fold', legal())).toEqual({ type: 'fold' });
    expect(resolvePlan('fold', legal({ canFold: false }))).toBeNull();
  });
});

const seat = (n: number, bet: number, over: Record<string, unknown> = {}) => ({ seat: n, bet, stack: 1000, status: 'active', ...over });
const viewOf = (over: Partial<TableView> = {}): TableView =>
  ({ handId: 'h1', winners: null, legal: null, viewerSeat: 0, street: 'FLOP', info: { bigBlind: 20, bettingLimit: 'noLimit' }, seats: [seat(0, 20), seat(1, 60)], ...over }) as unknown as TableView;
const state = (over: Partial<PlanState> = {}): PlanState => ({ plan: 'call', tableId: 't1', handId: 'h1', callAmount: 40, street: 'FLOP', ...over });

describe('vazba plánu na stůl a handu', () => {
  it('kolik bych teď dorovnal: nejvyšší sázka minus moje', () => {
    expect(currentCallAmount(viewOf())).toBe(40);
    expect(currentCallAmount(viewOf({ seats: [seat(0, 60), seat(1, 60)] as never }))).toBe(0);
  });
  it('mezi handami (i při ukázání výsledku) není co plánovat: plán bez rozehrané handy nevznikne', () => {
    expect(planTarget(viewOf({ handId: null }))).toBeNull();
    expect(planTarget(viewOf({ winners: [] as never }))).toBeNull();
    expect(planTarget(viewOf())).toBe('h1');
    setPlan('fold', { tableId: 't1', handId: null });
    expect(currentPlan()).toBeNull();
    setPlan('fold', { tableId: 't1', handId: 'h1', street: 'FLOP' });
    expect(currentPlan()).toEqual({ plan: 'fold', tableId: 't1', handId: 'h1', callAmount: 0, street: 'FLOP' });
    setPlan(null, { tableId: 't1', handId: null });
    expect(currentPlan()).toBeNull();
  });
  it('konec handy plán vynuluje: při ukázání výsledku, mezi handami ani v další handě se nic neprovede', () => {
    for (const plan of ['fold', 'checkFold', 'check', 'allIn'] as const) {
      const s = state({ plan, callAmount: 0 });
      expect(stepPlan(s, viewOf({ winners: [] as never }), 't1')).toEqual({ kind: 'drop' });
      expect(stepPlan(s, viewOf({ handId: null, street: null as never }), 't1')).toEqual({ kind: 'drop' });
      // další handa, jsem hned na tahu ve stejném kole sázek: plán z minulé handy se neprovede
      expect(stepPlan(s, viewOf({ handId: 'h2', legal: legal({ canCheck: true }) }), 't1')).toEqual({ kind: 'drop' });
    }
  });
  it('u jiného stolu nebo v jiné handě se plán zruší a nic se nepošle', () => {
    expect(stepPlan(state(), viewOf(), 't2')).toEqual({ kind: 'drop' });
    expect(stepPlan(state(), viewOf({ handId: 'h2', legal: legal({ canCheck: true }) }), 't1')).toEqual({ kind: 'drop' });
  });
  it('„Call“ dorovná jen částku, kterou hráč viděl; po navýšení se zruší', () => {
    expect(stepPlan(state(), viewOf({ legal: legal({ callAmount: 40 }) }), 't1')).toEqual({ kind: 'act', action: { type: 'call' } });
    expect(stepPlan(state(), viewOf({ legal: legal({ callAmount: 120 }) }), 't1')).toEqual({ kind: 'drop' });
    expect(stepPlan(state({ plan: 'fold' }), viewOf({ legal: legal({ callAmount: 120 }) }), 't1')).toEqual({ kind: 'act', action: { type: 'fold' } });
  });
  it('navýšení zruší plán „Call“ hned, i když hráč ještě není na tahu', () => {
    const raised = viewOf({ seats: [seat(0, 20), seat(1, 200)] as never });
    expect(stepPlan(state(), raised, 't1')).toEqual({ kind: 'drop' });
    expect(stepPlan(state({ plan: 'fold' }), raised, 't1')).toEqual({ kind: 'keep' });
  });
  it('mimo tah se čeká', () => {
    expect(stepPlan(state(), viewOf(), 't1')).toEqual({ kind: 'keep' });
    expect(planFor(state(), 't1')).toBe('call');
    expect(planFor(state(), 't2')).toBeNull();
    expect(planFor(null, 't1')).toBeNull();
  });
});

describe('nabídka plánovaných tahů: jen to, co půjde provést', () => {
  const noBet = viewOf({ seats: [seat(0, 0), seat(1, 0)] as never });
  const fixed = { info: { bigBlind: 20, bettingLimit: 'fixedLimit' } } as never as Partial<TableView>;

  it('nikdo nevsadil: Fold, Check / Fold, Check a All-in; Call ne (byl by to jen Check)', () => {
    expect(offeredPlans(noBet)).toEqual(['fold', 'checkFold', 'check', 'allIn']);
  });
  it('čelím sázce: Fold, Call a All-in; Check ani Check / Fold už ne', () => {
    expect(offeredPlans(viewOf())).toEqual(['fold', 'call', 'allIn']);
  });
  it('před flopem: big blind bez navýšení smí checkovat, ostatní musí dorovnat', () => {
    const pre = (mine: number) => viewOf({ street: 'PREFLOP', seats: [seat(0, mine), seat(1, 20)] as never });
    expect(offeredPlans(pre(20))).toEqual(['fold', 'checkFold', 'check', 'allIn']);
    expect(offeredPlans(pre(10))).toEqual(['fold', 'call', 'allIn']);
    expect(offeredPlans(pre(0))).toEqual(['fold', 'call', 'allIn']);
  });
  // Found by review: the table view carries the big blind of the CURRENT tournament level, which can rise in the middle of a
  // hand. Mixing it into the amount to call made a "Call" plan appear where nothing was owed, and it then fired on the flop.
  it('zvýšení levelu uprostřed handy nic nemění: počítají se jen sázky na stole, ne big blind z nastavení', () => {
    const limped = viewOf({ street: 'PREFLOP', info: { bigBlind: 200, bettingLimit: 'noLimit' } as never, seats: [seat(0, 100), seat(1, 100), seat(2, 100)] as never });
    expect(currentCallAmount(limped)).toBe(0);
    expect(offeredPlans(limped)).toEqual(['fold', 'checkFold', 'check', 'allIn']);
  });
  it('„Call“ nepřechází na další ulici: sázku na flopu, kterou hráč neviděl, nedorovná', () => {
    const pre = state({ plan: 'call', callAmount: 100, street: 'PREFLOP' });
    const flopBet = viewOf({ street: 'FLOP', seats: [seat(0, 0), seat(1, 60)] as never, legal: legal({ callAmount: 60 }) });
    expect(stepPlan(pre, flopBet, 't1')).toEqual({ kind: 'drop' });
    // na stejné ulici dál platí
    expect(stepPlan(state({ plan: 'call', callAmount: 40, street: 'FLOP' }), viewOf({ legal: legal({ callAmount: 40 }) }), 't1')).toEqual({ kind: 'act', action: { type: 'call' } });
  });
  // Owner's request (28. 11. 2026): a plan chosen after my own action used to survive into the next betting round and
  // fired before I could look at the new card. Every plan now ends with the betting round it was chosen in.
  it('konec kola sázek vynuluje každý plán: s novou kartou na stole se neprovede, ani když jsem hned na tahu', () => {
    const quiet = [seat(0, 0), seat(1, 0)];
    for (const plan of ['fold', 'checkFold', 'check', 'allIn'] as const) {
      const pre = state({ plan, callAmount: 0, street: 'PREFLOP' });
      // ještě před flopem, čekám: plán drží; na tahu se provede
      expect(stepPlan(pre, viewOf({ street: 'PREFLOP', seats: quiet as never }), 't1')).toEqual({ kind: 'keep' });
      expect(stepPlan(pre, viewOf({ street: 'PREFLOP', seats: quiet as never, legal: legal({ canCheck: true, canBet: true }) }), 't1').kind).toBe('act');
      // flop: plán končí, ať čekám, nebo jsem na tahu
      expect(stepPlan(pre, viewOf({ street: 'FLOP', seats: quiet as never }), 't1')).toEqual({ kind: 'drop' });
      expect(stepPlan(pre, viewOf({ street: 'FLOP', seats: quiet as never, legal: legal({ canCheck: true, canBet: true }) }), 't1')).toEqual({ kind: 'drop' });
    }
    for (const [from, to] of [['FLOP', 'TURN'], ['TURN', 'RIVER']] as const) {
      expect(stepPlan(state({ plan: 'checkFold', callAmount: 0, street: from }), viewOf({ street: to, seats: quiet as never, legal: legal({ canCheck: true }) }), 't1')).toEqual({ kind: 'drop' });
    }
  });
  it('Call ukazuje nejvýš všechny moje žetony', () => {
    expect(planCallAmount(viewOf({ seats: [seat(0, 20, { stack: 300 }), seat(1, 800)] as never }))).toBe(300);
    expect(planCallAmount(viewOf())).toBe(40);
  });
  it('pevný limit: All-in jen když dorovnání znamená vsadit všechno', () => {
    expect(offeredPlans(viewOf({ ...fixed, seats: [seat(0, 0), seat(1, 0)] as never }))).toEqual(['fold', 'checkFold', 'check']);
    expect(offeredPlans(viewOf(fixed))).toEqual(['fold', 'call']);
    expect(offeredPlans(viewOf({ ...fixed, seats: [seat(0, 20, { stack: 30 }), seat(1, 60)] as never }))).toEqual(['fold', 'call', 'allIn']);
    expect(offeredPlans(viewOf({ ...fixed, handId: null }))).toEqual([]);
  });
  it('mezi handami, po složení a po all-inu se nenabízí nic: plán do další handy nepřechází', () => {
    expect(offeredPlans(viewOf({ handId: null }))).toEqual([]);
    expect(offeredPlans(viewOf({ winners: [] as never }))).toEqual([]);
    expect(offeredPlans(viewOf({ seats: [seat(0, 20, { status: 'folded' }), seat(1, 60)] as never }))).toEqual([]);
    expect(offeredPlans(viewOf({ seats: [seat(0, 20, { status: 'allIn', stack: 0 }), seat(1, 60)] as never }))).toEqual([]);
  });
});

describe('plán patří handě, ve které ještě přijdu na tah', () => {
  it('po složení, po all-inu, bez karet a na showdownu už na tah nepřijdu a plánovat není co', () => {
    for (const status of ['folded', 'allIn', 'waiting', 'sittingOut']) expect(planTarget(viewOf({ seats: [seat(0, 20, { status }), seat(1, 60)] as never }))).toBeNull();
    expect(planTarget(viewOf({ street: 'SHOWDOWN' }))).toBeNull();
    expect(planTarget(viewOf({ viewerSeat: null }))).toBeNull();
  });
  it('dokládání karet (ostatní all-in a není co dorovnat) už tah nepřinese; když je co dorovnat, tah ještě přijde', () => {
    const others = (bet: number) => viewOf({ seats: [seat(0, 60), seat(1, bet, { status: 'allIn', stack: 0 }), seat(2, 0, { status: 'folded' })] as never });
    expect(planTarget(others(60))).toBeNull();
    expect(planTarget(others(200))).toBe('h1');
  });
  it('plán pro handu, ve které už na tah nepřijdu (čas vypršel a složilo mě to, all-in), se zruší', () => {
    expect(stepPlan(state({ plan: 'fold' }), viewOf({ seats: [seat(0, 20, { status: 'folded' }), seat(1, 60)] as never }), 't1')).toEqual({ kind: 'drop' });
    expect(stepPlan(state({ plan: 'checkFold' }), viewOf({ seats: [seat(0, 60, { status: 'allIn', stack: 0 }), seat(1, 60)] as never }), 't1')).toEqual({ kind: 'drop' });
  });
  it('„Check“ se zruší hned, jak někdo vsadí; „Check / Fold“ zůstává a složí', () => {
    const quiet = viewOf({ seats: [seat(0, 0), seat(1, 0)] as never });
    expect(stepPlan(state({ plan: 'check', callAmount: 0 }), quiet, 't1')).toEqual({ kind: 'keep' });
    expect(stepPlan(state({ plan: 'check', callAmount: 0 }), viewOf(), 't1')).toEqual({ kind: 'drop' });
    expect(stepPlan(state({ plan: 'checkFold', callAmount: 0 }), viewOf(), 't1')).toEqual({ kind: 'keep' });
    expect(stepPlan(state({ plan: 'checkFold', callAmount: 0 }), viewOf({ legal: legal({ callAmount: 40 }) }), 't1')).toEqual({ kind: 'act', action: { type: 'fold' } });
  });
});

describe('předvolby u stolu: nabízí se jen to, co stůl a turnaj umí', () => {
  const tour = (rebuy: boolean, reentry: boolean, addon: boolean) => ({ rebuy: { enabled: rebuy }, reentry: { enabled: reentry }, addon: { enabled: addon } });

  it('automatické odpovědi: jen funkce zapnuté v turnaji', () => {
    expect(autoPrefKeys({ tournament: true }, tour(true, true, true))).toEqual(['ui.autoRebuy', 'ui.autoReenter', 'ui.autoAddon']);
    expect(autoPrefKeys({ tournament: true }, tour(true, false, true))).toEqual(['ui.autoRebuy', 'ui.autoAddon']);
    expect(autoPrefKeys({ tournament: true }, tour(false, true, false))).toEqual(['ui.autoReenter']);
    expect(autoPrefKeys({ tournament: true }, tour(false, false, false))).toEqual([]);
  });

  it('automatické odpovědi: u cash stolu ani před načtením turnaje se nenabízí nic', () => {
    expect(autoPrefKeys({}, tour(true, true, true))).toEqual([]);
    expect(autoPrefKeys({ tournament: false }, null)).toEqual([]);
    expect(autoPrefKeys({ tournament: true }, null)).toEqual([]);
  });

  it('karty: výherní jen s povoleným ukázáním, run it jen když je zapnutý, poražené jen s povoleným muckem', () => {
    expect(cardPrefKeys({ showCards: true, runIt: 2, muckAllowed: true })).toEqual(['ui.showdownWinning', 'ui.runItResponse', 'ui.showdownLosing']);
    expect(cardPrefKeys({ showCards: false, runIt: 0, muckAllowed: false })).toEqual([]);
    expect(cardPrefKeys({ showCards: true, runIt: 0, muckAllowed: false })).toEqual(['ui.showdownWinning']);
    expect(cardPrefKeys({ muckAllowed: true })).toEqual(['ui.showdownLosing']);
    expect(cardPrefKeys({})).toEqual([]);
  });
});

describe('pojistka proti překliknutí z plánovaného tahu na akci', () => {
  it('po začátku tahu akční tlačítka chvíli nereagují, pak už ano', () => {
    expect(tapHeld(1_000_100, 1_000_000, 400)).toBe(true);
    expect(tapHeld(1_000_399, 1_000_000, 400)).toBe(true);
    expect(tapHeld(1_000_400, 1_000_000, 400)).toBe(false);
  });
  it('vypnutá pojistka (0) a lišta, která se nepřepnula (načtení stránky na tahu), nic nezdržují', () => {
    expect(tapHeld(1_000_100, 1_000_000, 0)).toBe(false);
    expect(tapHeld(1_000_100, 0, 400)).toBe(false);
  });
});

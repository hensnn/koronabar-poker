import { useEffect, useSyncExternalStore } from 'react';
import type { LegalActions, PlayerAction, TableView } from '@kb/game-core';
import { table } from '../net';

/** Plánovaný tah: hráč si ho zvolí dopředu, provede se sám, až bude na tahu (pokud je ještě platný). */
/**
 * Pojistka proti překliknutí: akční tlačítka se objeví přesně tam, kde byly plánované tahy, takže klepnutí mířené na
 * plánovaný tah by ve chvíli, kdy hráč přijde na tah, provedlo rovnou akci. Po tuto dobu od začátku tahu proto akční
 * tlačítka na klepnutí nereagují (`guardMs` 0 = bez pojistky; `since` 0 = lišta se nepřepnula, např. po načtení stránky).
 */
export function tapHeld(now: number, since: number, guardMs: number): boolean {
  return guardMs > 0 && since > 0 && now - since < guardMs;
}

export type Plan = 'fold' | 'checkFold' | 'check' | 'call' | 'allIn';

/**
 * Plán je vázaný na stůl a handu: u jiného stolu ani v další handě se neprovede. Plán zvolený mezi handami
 * (`handId` null) platí pro příští handu a při jejím rozdání se k ní připne. U „Call“ se pamatuje částka,
 * kterou hráč viděl: když mezitím někdo navýší, plán se zruší, aby hráč nedorovnal víc, než chtěl.
 */
export interface PlanState {
  plan: Plan;
  tableId: string;
  handId: string | null;
  callAmount: number;
  /** Ulice, na které plán platí (u plánu pro rozehranou handu); „Call“ nikdy nepřechází na další ulici. */
  street?: string | null;
  /** Handa, během které byl zvolen plán „pro příští handu“ (null = mezi handami): platí jen pro handu hned po ní. */
  fromHand?: string | null;
}

let state: PlanState | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Plánované tahy v pořadí, v jakém se nabízejí; které se zobrazí, určují osobní nastavení `ui.plan*`. */
export const PLAN_OPTIONS: { plan: Plan; setting: string }[] = [
  { plan: 'fold', setting: 'ui.planFold' },
  { plan: 'checkFold', setting: 'ui.planCheckFold' },
  { plan: 'check', setting: 'ui.planCheck' },
  { plan: 'call', setting: 'ui.planCall' },
  { plan: 'allIn', setting: 'ui.planAllIn' },
];

const mySeat = (view: TableView) => view.seats.find((s) => s.seat === view.viewerSeat);

/**
 * Kolik by hráč teď musel dorovnat (nejvyšší sázka u stolu minus jeho vlastní); mimo tah to engine neposílá.
 * Počítá se jen ze sázek, které na stole opravdu leží. Big blind z nastavení stolu se sem nesmí míchat: v turnaji se
 * uprostřed handy může zvýšit level a hodnota by pak neodpovídala rozehrané handě (plán „Call“ by vznikl i tam, kde není
 * co dorovnat). Vzácný krátký all-in na big blindu proto vyjde o něco níž; plán se pak na tahu jen zruší.
 */
export function currentCallAmount(view: TableView): number {
  const mine = mySeat(view)?.bet ?? 0;
  const top = view.seats.reduce((m, s) => Math.max(m, s.bet), 0);
  return Math.max(0, top - mine);
}

/**
 * Handa, ke které se plán váže: rozehraná handa, ve které hráč ještě může přijít na tah. Jinak jde o příští handu (null):
 * mezi handami a při ukázání výsledku, po složení, po all-inu, a když už se jen dokládají karty (ostatní jsou all-in a není co dorovnat).
 */
export function planTarget(view: TableView): string | null {
  if (view.handId === null || view.winners !== null || view.street === 'SHOWDOWN') return null;
  const me = mySeat(view);
  if (!me || me.status !== 'active') return null;
  const othersCanBet = view.seats.some((s) => s.seat !== me.seat && s.status === 'active');
  if (!othersCanBet && currentCallAmount(view) === 0) return null;
  return view.handId;
}

/**
 * Které plánované tahy má smysl nabídnout: jen ty, které půjdou provést.
 * - V rozehrané handě: „Check“ a „Check / Fold“ jen dokud není co dorovnat; „Call“ jen když je co dorovnat (bez sázky je to totéž co Check).
 * - Pro příští handu: „Call“ se nenabízí, částku ještě nikdo nezná (plán by se při rozdání hned zrušil).
 * - „All-in“ ve hře s pevným limitem jen tehdy, když dorovnání znamená vsadit všechno (jinak tam all-in nejde).
 */
export function offeredPlans(view: TableView): Plan[] {
  const fixed = view.info.bettingLimit === 'fixedLimit';
  if (planTarget(view) === null) return fixed ? ['fold', 'checkFold', 'check'] : ['fold', 'checkFold', 'check', 'allIn'];
  const toCall = currentCallAmount(view);
  const out: Plan[] = toCall === 0 ? ['fold', 'checkFold', 'check'] : ['fold', 'call'];
  if (!fixed || (toCall > 0 && toCall >= (mySeat(view)?.stack ?? 0))) out.push('allIn');
  return out;
}

/** Částka u plánu „Call“: kolik hráč opravdu doplatí (nejvýš všechny své žetony). */
export function planCallAmount(view: TableView): number {
  return Math.min(currentCallAmount(view), mySeat(view)?.stack ?? 0);
}

export function setPlan(next: Plan | null, ctx: { tableId: string; handId: string | null; callAmount?: number; street?: string | null; fromHand?: string | null }): void {
  state = next ? { plan: next, tableId: ctx.tableId, handId: ctx.handId, callAmount: ctx.callAmount ?? 0, street: ctx.street ?? null, fromHand: ctx.fromHand ?? null } : null;
  notify();
}

/** Plán zvolený pro tento stůl (u jiného stolu null). */
export function planFor(s: PlanState | null, tableId: string): Plan | null {
  return s && s.tableId === tableId ? s.plan : null;
}

export function usePlan(): PlanState | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** Akce odpovídající plánu podle toho, co je právě dovolené; null = plán už nejde splnit. */
export function resolvePlan(p: Plan, legal: LegalActions): PlayerAction | null {
  switch (p) {
    case 'fold':
      return legal.canFold ? { type: 'fold' } : null;
    case 'checkFold':
      return legal.canCheck ? { type: 'check' } : legal.canFold ? { type: 'fold' } : null;
    case 'check':
      return legal.canCheck ? { type: 'check' } : null;
    case 'allIn':
      return legal.canBet || legal.canRaise || legal.callAmount > 0 ? { type: 'allIn' } : null;
    case 'call':
      return legal.canCheck ? { type: 'check' } : legal.callAmount > 0 ? { type: 'call' } : null;
  }
}

/**
 * Co s plánem při novém stavu stolu: `keep` (čekat dál), `bind` (plán z přestávky připnout k právě rozdané handě),
 * `drop` (jiný stůl, jiná handa, navýšení nad plánovaný call, sázka proti plánovanému checku, nebo hráč už na tah nepřijde), nebo akce k odeslání.
 */
export function stepPlan(s: PlanState, view: TableView, tableId: string): { kind: 'keep' } | { kind: 'bind'; handId: string } | { kind: 'drop' } | { kind: 'act'; action: PlayerAction | null } {
  if (s.tableId !== tableId) return { kind: 'drop' };
  if (s.handId === null) {
    const target = planTarget(view);
    if (target !== null) return { kind: 'bind', handId: target };
    // Plán „pro příští handu“ platí jen pro handu hned po té, ve které vznikl. Když se rozdá další handa a já v ní nehraju
    // (sit out, bez žetonů), plán končí; jinak by o mnoho hand později nečekaně složil nebo šel all-in.
    const otherHandRunning = view.handId !== null && view.winners === null && view.handId !== (s.fromHand ?? null);
    return otherHandRunning ? { kind: 'drop' } : { kind: 'keep' };
  }
  if (view.handId !== s.handId) return { kind: 'drop' };
  // „Call“ platí jen pro sázku na ulici, kde ho hráč zvolil: na další ulici by dorovnal sázku, kterou nikdy neviděl.
  if (s.plan === 'call' && s.street && view.street !== s.street) return { kind: 'drop' };
  // V téhle handě už hráč na tah nepřijde (složil mu čas, je all-in, dokládají se karty): plán se neprovede a nesmí vypadat jako plán na příští handu.
  if (!view.legal && planTarget(view) === null) return { kind: 'drop' };
  // Navýšení nad plánovaný call plán zruší hned (ne až na tahu), aby tlačítko neukazovalo částku, která už neplatí.
  const toCall = currentCallAmount(view);
  if (s.plan === 'call' && toCall > s.callAmount) return { kind: 'drop' };
  // Stejně tak „Check“: jakmile někdo vsadí, check už nepůjde.
  if (s.plan === 'check' && toCall > 0) return { kind: 'drop' };
  if (!view.legal) return { kind: 'keep' };
  if (s.plan === 'call' && view.legal.callAmount > s.callAmount) return { kind: 'drop' };
  return { kind: 'act', action: resolvePlan(s.plan, view.legal) };
}

/** Provede plán, jakmile přijde tah; s jinou handou nebo jiným stolem se plán ruší. */
export function usePlanExecutor(view: TableView | undefined, tableId: string): void {
  const s = usePlan();
  useEffect(() => {
    if (!view || !s) return;
    const step = stepPlan(s, view, tableId);
    if (step.kind === 'keep') return;
    if (step.kind === 'bind') {
      setPlan(s.plan, { tableId, handId: step.handId, callAmount: s.callAmount, street: view.street });
      return;
    }
    setPlan(null, { tableId, handId: null });
    if (step.kind === 'act' && step.action) void table.act(tableId, step.action, view.handId);
  }, [view, s, tableId]);
  // Odchod ze stránky stolu plán ruší: po návratu (třeba za hodinu) nesmí nic provést.
  useEffect(() => () => setPlan(null, { tableId, handId: null }), [tableId]);
}

/** Údaje o turnaji, podle kterých se rozhoduje, které automatické odpovědi se nabízejí. */
interface AutoTour {
  rebuy: { enabled: boolean };
  reentry: { enabled: boolean };
  addon: { enabled: boolean };
}

/**
 * Které předvolby automatických odpovědí na turnajové dotazy se hráči nabídnou: jen u turnajového stolu a jen pro funkce,
 * které jsou v daném turnaji zapnuté (rebuy, reentry, add-on). U cash stolu nebo dokud se údaje o turnaji nenačtou, žádné.
 */
export function autoPrefKeys(info: { tournament?: boolean }, tour: AutoTour | null): string[] {
  if (!info.tournament || !tour) return [];
  const keys: string[] = [];
  if (tour.rebuy.enabled) keys.push('ui.autoRebuy');
  if (tour.reentry.enabled) keys.push('ui.autoReenter');
  if (tour.addon.enabled) keys.push('ui.autoAddon');
  return keys;
}

/**
 * Které předvolby karet se nabídnou podle nastavení stolu: výherní karty bez showdownu jen když stůl dovoluje ukázat karty,
 * souhlas s run it twice jen když je zapnutý, poražené karty (ukázat / zeptat se / muck) jen když je muck povolený.
 */
export function cardPrefKeys(info: { showCards?: boolean; runIt?: number; muckAllowed?: boolean }): string[] {
  const keys: string[] = [];
  if (info.showCards) keys.push('ui.showdownWinning');
  if ((info.runIt ?? 0) > 1) keys.push('ui.runItResponse');
  if (info.muckAllowed) keys.push('ui.showdownLosing');
  return keys;
}

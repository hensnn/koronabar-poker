import { describe, expect, it } from 'vitest';
import { CashService, Ledger } from '@kb/ledger';
import { createDefaultRegistry, resolveSettings } from '@kb/shared';
import { randomLegalAction, seededRandom } from './bot.js';
import { FakeClock } from './clock.js';
import { GameError } from './types.js';
import { TableActor, type HandRecordData } from './table-actor.js';

/**
 * Přesná kontrola rozdělení banku nezávislým výpočtem: z toho, kolik kdo do handy vložil, kdo složil a jaké měl karty,
 * se tady znovu spočítají vedlejší banky a jejich vítězové (vlastním vyhodnocením kombinací, bez herní knihovny)
 * a porovnají se s tím, co stůl hráčům skutečně připsal. Odchylka smí být jen v nedělitelných žetonech.
 */

const RANKS = '23456789TJQKA';
/** Síla pětice karet jako číslo (vyšší = lepší): kategorie a po ní rozhodující hodnoty karet. */
function score5(cards: string[]): number {
  const vals = cards.map((c) => RANKS.indexOf(c[0]!)).sort((a, b) => b - a);
  const flush = cards.every((c) => c[1] === cards[0]![1]);
  const uniq = [...new Set(vals)];
  let straightHigh = -1;
  if (uniq.length === 5) {
    if (vals[0]! - vals[4]! === 4) straightHigh = vals[0]!;
    else if (vals.join(',') === '12,3,2,1,0') straightHigh = 3; // A-2-3-4-5
  }
  const counts = new Map<number, number>();
  for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
  // skupiny podle počtu a pak hodnoty: [čtveřice, …], [trojice, dvojice], …
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join('');
  const order = groups.map((g) => g[0]);
  let cat: number;
  let tie: number[];
  if (straightHigh >= 0 && flush) [cat, tie] = [8, [straightHigh]];
  else if (shape === '41') [cat, tie] = [7, order];
  else if (shape === '32') [cat, tie] = [6, order];
  else if (flush) [cat, tie] = [5, vals];
  else if (straightHigh >= 0) [cat, tie] = [4, [straightHigh]];
  else if (shape === '311') [cat, tie] = [3, order];
  else if (shape === '221') [cat, tie] = [2, order];
  else if (shape === '2111') [cat, tie] = [1, order];
  else [cat, tie] = [0, vals];
  return [cat, ...tie, 0, 0, 0, 0, 0].slice(0, 6).reduce((n, v) => n * 15 + v, 0);
}
/** Nejlepší pětice ze sedmi karet. */
function score7(cards: string[]): number {
  let best = -1;
  for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) best = Math.max(best, score5(cards.filter((_, i) => i !== a && i !== b)));
  return best;
}


function play(seed: number, over: Record<string, number | boolean | string>, playersCount: number, steps = 2500) {
  const reg = createDefaultRegistry();
  const rnd = seededRandom(seed);
  const clock = new FakeClock();
  const cash = new CashService(new Ledger());
  const settings = resolveSettings(reg, [{ scope: 'global', values: { 'cash.minBuyInBb': 2, 'cash.maxBuyInBb': 400, 'time.betweenHandsMs': 100, 'time.allInRunoutDelayMs': 50, 'time.allInRiverDramaMs': 50, 'time.showdownMs': 50, 'time.potToWinnerMs': 50, 'time.turnSeconds': 5, 'odds.enabled': false, 'special.showCards': false, ...over } }]).values;
  const bb = Number(settings['table.bigBlind']);
  const hands: { id: string; board: string[]; showdown: boolean; record: HandRecordData }[] = [];
  const actor = new TableActor({ tableId: 't', settings: () => settings, clock, cash, randomProvider: seededRandom(seed * 31 + 7), onEvent: (e) => e.type === 'handEnd' && hands.push({ id: e.handId, board: e.board, showdown: e.showdown, record: e.record }) });
  const users = Array.from({ length: playersCount }, (_, i) => `u${i}`);
  users.forEach((u, i) => {
    cash.mint(u, 10_000_000, `m-${u}`);
    // záměrně nestejné stacky (3 až 150 big blindů), ať vznikají vedlejší banky
    actor.join(u, u.toUpperCase(), i, bb * (3 + Math.floor(rnd() * 148)));
  });
  for (let step = 0; step < steps; step++) {
    const v = actor.viewFor(null);
    if (actor.currentPhase() === 'hand' && v.actingSeat !== null) {
      const p = v.seats.find((s) => s.seat === v.actingSeat)!;
      const legal = actor.viewFor(p.playerId).legal;
      if (legal) actor.act(p.playerId, randomLegalAction(legal, rnd));
    } else {
      // hlasování o run it twice: všichni souhlasí
      const vv = actor.viewFor(null).vote;
      if (vv && vv.status === 'open') for (const voter of vv.voters) if (!voter.voted) { try { actor.voteRunIt(voter.userId, VOTE_YES(rnd)); } catch (e) { if (!(e instanceof GameError)) throw e; } }
      // mezi handami si ten, kdo je bez žetonů, dokoupí náhodný stack
      for (const s of actor.playersSeated()) {
        if (s.chips + s.pendingChips > 0) continue;
        try {
          actor.topUp(s.userId, bb * (3 + Math.floor(rnd() * 100)));
        } catch (e) {
          if (!(e instanceof GameError)) throw e;
        }
      }
    }
    clock.advance(60);
  }
  return hands;
}


type Rec = HandRecordData['players'][number];
/** Při hlasování o run it twice většina simulovaných hráčů souhlasí. */
const VOTE_YES = (rnd: () => number) => rnd() < 0.9;

/**
 * Kolik má každý hráč dostat: vedlejší banky po úrovních vkladů; každý bank (a při více bězích každý jeho díl) si rovným dílem
 * rozdělí nejlepší z těch, kdo na něj mají nárok. `dead(p)` říká, kolik z vkladu hráče jsou mrtvé peníze (ante): ty se do
 * vedlejších banků nepočítají a připadnou vítězi hlavního banku.
 */
function expectedDead(players: Rec[], boards: string[][], dead: (p: Rec) => number) {
  const live = players.filter((p) => p.hole && p.status !== 'folded' && p.status !== 'sittingOut');
  const amounts = new Map(players.map((p) => [p.userId, 0]));
  const bets = new Map(players.map((p) => [p.userId, p.invested - dead(p)]));
  const deadTotal = players.reduce((n, p) => n + dead(p), 0);
  const levels = [...new Set([...bets.values()].filter((n) => n > 0))].sort((a, b) => a - b);
  let pots = 0;
  const award = (size: number, claim: Rec[]) => {
    boards.forEach((board, i) => {
      const part = size / boards.length;
      const best = claim.length === 1 || board.length < 5 ? claim : (() => { const sc = claim.map((p) => score7([...p.hole!, ...board])); const top = Math.max(...sc); return claim.filter((_, k) => sc[k] === top); })();
      for (const p of best) amounts.set(p.userId, amounts.get(p.userId)! + part / best.length);
      void i;
    });
  };
  let prev = 0;
  let first = true;
  for (const level of levels) {
    let size = players.reduce((n, p) => n + Math.max(0, Math.min(bets.get(p.userId)!, level) - prev), 0);
    const eligible = live.filter((p) => bets.get(p.userId)! >= level);
    prev = level;
    if (first) { size += deadTotal; first = false; }
    if (size === 0) continue;
    pots++;
    award(size, eligible.length > 0 ? eligible : live);
  }
  if (first && deadTotal > 0) { pots++; award(deadTotal, live); }
  return { amounts, pots };
}

describe('přesné rozdělení banku (nezávislý výpočet vedlejších banků a vítězů)', { timeout: 600_000 }, () => {
  /** `dead`: kolik z vkladu hráče jsou mrtvé peníze; null = u této varianty se ověřuje jen, že součty sedí (výše ante závisí na pozici). */
  const CONFIGS: [name: string, over: Record<string, number | boolean | string>, dead: ((p: Rec) => number) | null, needRuns?: boolean][] = [
    ['no-limit', {}, () => 0],
    ['pot-limit', { 'table.bettingLimit': 'potLimit' }, () => 0],
    ['fixed-limit', { 'table.bettingLimit': 'fixedLimit' }, () => 0],
    ['povinný straddle', { 'table.straddleEnabled': true, 'table.straddleMandatory': true }, () => 0],
    ['stejné blindy 10/10', { 'table.smallBlind': 10, 'table.bigBlind': 10 }, () => 0],
    ['ante 2', { 'table.ante': 2 }, (p) => Math.min(2, p.startStack)],
    ['run it twice', { 'special.runItTwice': true, 'special.runItTimes': 2, 'special.runItVoteSeconds': 5 }, () => 0, true],
    ['run it třikrát', { 'special.runItTwice': true, 'special.runItTimes': 3, 'special.runItVoteSeconds': 5 }, () => 0, true],
    ['big blind ante', { 'table.ante': 10, 'table.bbAnte': true }, null],
    ['bomb pot', { 'special.bombPot': true, 'special.bombPotEveryHands': 3, 'special.bombPotAnteBb': 2 }, null],
  ];
  for (const [name, over, dead, needRuns] of CONFIGS) {
    it(`${name}: ${dead ? 'každý hráč dostane přesně svůj díl z každého banku' : 'co se vložilo, to se vyplatilo'}`, () => {
      const problems: string[] = [];
      let checked = 0;
      let showdowns = 0;
      let sidePots = 0;
      let multiRun = 0;
      for (let seed = 1; seed <= 14; seed++) {
        for (const h of play(seed, over, 2 + (seed % 8))) {
          const r = h.record;
          checked++;
          const invested = r.players.reduce((n, p) => n + p.invested, 0);
          const won = r.players.reduce((n, p) => n + p.won, 0);
          if (invested !== won) problems.push(`${name} seed ${seed} ${h.id}: vloženo ${invested}, vyplaceno ${won}`);
          if (h.showdown) showdowns++;
          if (!dead) continue;
          const boards = r.runBoards?.length ? r.runBoards.map((x) => x.board) : [h.board];
          if (boards.length > 1) multiRun++;
          const { amounts, pots } = expectedDead(r.players, boards, dead);
          if (pots > 2) sidePots++;
          // nedělitelné žetony: nejvýš jeden žeton na bank, běh a hráče
          const tolerance = pots * boards.length + 1;
          for (const p of r.players) {
            const want = amounts.get(p.userId)!;
            if (Math.abs(p.won - want) > tolerance) problems.push(`${name} seed ${seed} ${h.id} ${p.userId}: dostal ${p.won}, má dostat ${want} | boardy ${boards.map((x) => x.join('')).join(' / ')} | ${JSON.stringify(r.players.map((x) => [x.userId, x.status, x.startStack, x.invested, x.won, x.hole?.join('')]))}`);
          }
        }
      }
      expect(problems.slice(0, 6)).toEqual([]);
      // test opravdu něco prověřil: stovky hand, showdowny, víc vedlejších banků a u run it skutečně víc běhů
      expect(checked).toBeGreaterThan(needRuns ? 150 : 300);
      expect(showdowns).toBeGreaterThan(40);
      if (dead && !needRuns) expect(sidePots).toBeGreaterThan(5);
      if (needRuns) expect(multiRun).toBeGreaterThan(40);
    });
  }
});

import { describe, expect, it } from 'vitest';
import type { TableView } from '@kb/game-core';
import { createDefaultRegistry } from '@kb/shared';
import { SFX_THEMES, detectSfx, loudLevelOf, sfxLengthMs, statusSfxDelay, statusSfxDue, statusSfxVolume, warningMarks, warningPlan } from './sfx';
import { takeoverMs } from './status-takeover';
import { isUrgent } from './TimerRing';


const view = (over: Record<string, unknown> = {}): TableView =>
  ({
    handId: 'h1',
    street: 'PREFLOP',
    board: [],
    actingSeat: null,
    viewerSeat: 0,
    bankActive: false,
    winners: null,
    seats: [
      { seat: 0, bet: 0, status: 'active' },
      { seat: 1, bet: 0, status: 'active' },
    ],
    ...over,
  }) as unknown as TableView;

describe('zvuky hry: co se stane mezi dvěma pohledy', () => {
  it('při prvním pohledu je ticho', () => {
    expect(detectSfx(null, view({ actingSeat: 0 }))).toEqual([]);
  });

  it('nová handa a otočení karet na stole', () => {
    expect(detectSfx(view({ handId: 'h1' }), view({ handId: 'h2' }))).toEqual(['newHand']);
    expect(detectSfx(view({ board: [] }), view({ board: ['As', 'Kd', '7c'] }))).toEqual(['flip']);
  });

  it('sázka je žeton, all-in má vlastní zvuk místo žetonu, fold a check se rozliší', () => {
    const base = view({ actingSeat: 1 });
    expect(detectSfx(base, view({ actingSeat: 0, seats: [{ seat: 0, bet: 0, status: 'active' }, { seat: 1, bet: 40, status: 'active' }] }))).toEqual(['chip', 'turn']);
    expect(detectSfx(base, view({ actingSeat: 0, seats: [{ seat: 0, bet: 0, status: 'active' }, { seat: 1, bet: 900, status: 'allIn' }] }))).toEqual(['allIn', 'turn']);
    expect(detectSfx(base, view({ actingSeat: 0, seats: [{ seat: 0, bet: 0, status: 'active' }, { seat: 1, bet: 0, status: 'folded' }] }))).toEqual(['fold', 'turn']);
    expect(detectSfx(base, view({ actingSeat: 0 }))).toEqual(['check', 'turn']);
  });

  it('přechod na další ulici (žetony se smetou do potu) není check ani sázka', () => {
    const before = view({ street: 'PREFLOP', actingSeat: 1, seats: [{ seat: 0, bet: 20, status: 'active' }, { seat: 1, bet: 20, status: 'active' }] });
    const after = view({ street: 'FLOP', board: ['As', 'Kd', '7c'], actingSeat: null });
    expect(detectSfx(before, after)).toEqual(['flip']);
  });

  it('zvuk tahu zazní jen mně, ne při tahu soupeře; time bank jen na mém tahu', () => {
    expect(detectSfx(view({ actingSeat: null }), view({ actingSeat: 1 }))).toEqual([]);
    expect(detectSfx(view({ actingSeat: null }), view({ actingSeat: 0 }))).toEqual(['turn']);
    expect(detectSfx(view({ actingSeat: 0 }), view({ actingSeat: 0, bankActive: true }))).toEqual(['timeBank']);
    expect(detectSfx(view({ actingSeat: 1 }), view({ actingSeat: 1, bankActive: true }))).toEqual([]);
    // divák slyší tah soupeře (check), ale zvuk "jsi na tahu" ne
    expect(detectSfx(view({ actingSeat: 0, viewerSeat: null }), view({ actingSeat: 1, viewerSeat: null }))).toEqual(['check']);
  });

  it('výhra: delší fanfára, když vyhraju já', () => {
    const won = (seat: number) => ({ winners: [{ seat, amount: 100, hand: null }] });
    expect(detectSfx(view(), view(won(1)))).toEqual(['win']);
    expect(detectSfx(view(), view(won(0)))).toEqual(['winMe']);
    expect(detectSfx(view(won(0)), view(won(0)))).toEqual([]);
  });

  it('upozornění na čas: zadaná hranice a její polovina', () => {
    expect(warningMarks(10)).toEqual([10, 5]);
    expect(warningMarks(2)).toEqual([2, 1]);
    expect(warningMarks(1)).toEqual([1]);
  });

  it('poslední upozornění (výchozí 5 s) nahradí běžné na stejném místě, jinak se přidá; 0 ho vypne', () => {
    expect(warningPlan(10, 5)).toEqual([{ mark: 10, sound: 'warning' }, { mark: 5, sound: 'finalWarning' }]);
    expect(warningPlan(20, 5)).toEqual([{ mark: 20, sound: 'warning' }, { mark: 10, sound: 'warning' }, { mark: 5, sound: 'finalWarning' }]);
    expect(warningPlan(10, 0)).toEqual([{ mark: 10, sound: 'warning' }, { mark: 5, sound: 'warning' }]);
    expect(warningPlan(4, 5).filter((x) => x.sound === 'finalWarning')).toEqual([{ mark: 5, sound: 'finalWarning' }]);
  });

  it('poslední vteřiny tahu: zbývá nejvýš zadaný počet vteřin a ještě nic nevypršelo', () => {
    expect(isUrgent(5000, 5)).toBe(true);
    expect(isUrgent(5001, 5)).toBe(false);
    expect(isUrgent(1, 5)).toBe(true);
    expect(isUrgent(0, 5)).toBe(false);
    expect(isUrgent(3000, 0)).toBe(false);
  });
});

describe('zvuk při změně statusu (koruna, podběrák)', () => {
  it('ozve se, když status získá jiný hráč, i když ho předtím neměl nikdo', () => {
    expect(statusSfxDue('a', 'b')).toBe(true);
    expect(statusSfxDue(null, 'b')).toBe(true);
  });
  it('mlčí při prvním načtení, beze změny a když status nemá nikdo', () => {
    expect(statusSfxDue(undefined, 'a')).toBe(false);
    expect(statusSfxDue('a', 'a')).toBe(false);
    expect(statusSfxDue('a', null)).toBe(false);
    expect(statusSfxDue(null, null)).toBe(false);
  });
  it('zpoždění se čte z nastavení; chybějící nebo nesmyslná hodnota znamená hned', () => {
    expect(statusSfxDelay({ 'ui.sfxStatusDelayMs': 1500 })).toBe(1500);
    expect(statusSfxDelay({ 'ui.sfxStatusDelayMs': 0 })).toBe(0);
    expect(statusSfxDelay({ 'ui.sfxStatusDelayMs': -5 })).toBe(0);
    expect(statusSfxDelay({})).toBe(0);
  });
  it('výchozí zpoždění je delší než znělka výhry i vyřazení v každé sadě zvuků (status se mění ve stejné chvíli a jinak by s nimi splynul)', () => {
    const delay = Number(createDefaultRegistry().get('ui.sfxStatusDelayMs')!.default);
    for (const theme of SFX_THEMES) for (const s of ['win', 'winMe', 'knockout'] as const) expect(delay, `${theme} ${s}`).toBeGreaterThan(sfxLengthMs(s, theme));
  });
  it('zvuky statusu jsou delší než znělky, po kterých hrají (nejsou to jen krátká pípnutí)', () => {
    expect(sfxLengthMs('crown', 'classic')).toBeGreaterThan(sfxLengthMs('winMe', 'classic'));
    expect(sfxLengthMs('net', 'classic')).toBeGreaterThan(sfxLengthMs('knockout', 'classic'));
  });
});

// Owner's feedback (28. 11. 2026): the status sounds were far too quiet, and the change of holder deserved a real animation.
describe('změna statusu: hlasitost a animace převzetí trofeje', () => {
  const reg = createDefaultRegistry();
  const def = (key: string) => reg.get(key)!.default;

  it('zvuk statusu hraje hlasitěji než ostatní zvuky: obecná hlasitost krát vlastní zesílení', () => {
    expect(statusSfxVolume({ 'ui.sfxVolumePercent': 60, 'ui.sfxStatusVolumePercent': 200 })).toBeCloseTo(1.2);
    expect(statusSfxVolume({ 'ui.sfxVolumePercent': 50, 'ui.sfxStatusVolumePercent': 100 })).toBeCloseTo(0.5);
    // nesmyslná nebo chybějící hodnota = bez zesílení; ztlumené zvuky zůstávají ztlumené
    expect(statusSfxVolume({ 'ui.sfxVolumePercent': 50 })).toBeCloseTo(0.5);
    expect(statusSfxVolume({ 'ui.sfxVolumePercent': 50, 'ui.sfxStatusVolumePercent': -3 })).toBeCloseTo(0.5);
    expect(statusSfxVolume({ 'ui.sfxVolumePercent': 0, 'ui.sfxStatusVolumePercent': 300 })).toBe(0);
    // výchozí nastavení opravdu zesiluje
    expect(Number(def('ui.sfxStatusVolumePercent'))).toBeGreaterThan(100);
  });

  // Owner's request (5. 12. 2026): both status sounds at 80 % of the loudness they had.
  it('hlasitost se nastavuje za omezovačem: výchozí je zhruba 80 % plné úrovně, nejvýš naplno', () => {
    const values = { 'ui.sfxVolumePercent': def('ui.sfxVolumePercent'), 'ui.sfxStatusVolumePercent': def('ui.sfxStatusVolumePercent') };
    const level = loudLevelOf(statusSfxVolume(values));
    expect(level).toBeGreaterThanOrEqual(0.75);
    expect(level).toBeLessThanOrEqual(0.85);
    // nad plnou úroveň se nejde (výstup by se zkreslil); ztlumené zvuky zůstávají ztlumené
    expect(loudLevelOf(statusSfxVolume({ 'ui.sfxVolumePercent': 100, 'ui.sfxStatusVolumePercent': 300 }))).toBe(1);
    expect(loudLevelOf(0)).toBe(0);
    expect(loudLevelOf(Number.NaN)).toBe(0);
    // poloviční obecná hlasitost = poloviční úroveň (posuvník je za omezovačem opravdu slyšet)
    expect(loudLevelOf(statusSfxVolume({ 'ui.sfxVolumePercent': 30, 'ui.sfxStatusVolumePercent': 130 }))).toBeCloseTo(0.39);
  });

  it('fanfára koruny i podběrák jsou delší než vteřina a delší než znělka výhry v každé sadě', () => {
    for (const theme of SFX_THEMES) {
      for (const name of ['crown', 'net'] as const) {
        expect(sfxLengthMs(name, theme)).toBeGreaterThan(1000);
        expect(sfxLengthMs(name, theme)).toBeGreaterThan(sfxLengthMs('winMe', theme));
      }
    }
  });

  it('animace převzetí trofeje: délka z nastavení; vypnutá, bez animací událostí nebo s omezeným pohybem se nehraje', () => {
    const on = { 'ui.statusTakeover': true, 'ui.statusTakeoverMs': 2800 };
    expect(takeoverMs(on)).toBe(2800);
    expect(takeoverMs({ ...on, 'ui.statusTakeover': false })).toBe(0);
    expect(takeoverMs({ ...on, 'ui.eventAnimations': false })).toBe(0);
    expect(takeoverMs({ ...on, 'ui.reducedMotion': true })).toBe(0);
    expect(takeoverMs({ 'ui.statusTakeover': true })).toBe(0);
    expect(takeoverMs({ ...on, 'ui.statusTakeoverMs': -1 })).toBe(0);
    // výchozí: zapnutá a dost dlouhá na to, aby během ní dozněla celá fanfára
    expect(def('ui.statusTakeover')).toBe(true);
    for (const theme of SFX_THEMES) expect(Number(def('ui.statusTakeoverMs'))).toBeGreaterThan(sfxLengthMs('crown', theme));
  });
});

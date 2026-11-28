import { describe, expect, it } from 'vitest';
import { cs } from '@kb/shared';
import { METRICS, catchUp, compareRows, dealTable, formatMetric, groupRow, parseNumbers, winsOf, type AssistRow } from './stats-assistant-calc';

const row = (over: Partial<AssistRow> = {}): AssistRow => ({ userId: 'u', nickname: 'N', cashHands: 0, cashNet: 0, games: 0, wins: 0, itm: 0, avgPlace: null, rebuys: 0, bounty: 0, tournamentNet: 0, total: 0, ...over });
const line = (rows: AssistRow[], id: string) => compareRows(rows).find((l) => l.id === id)!;

describe('asistent statistik: výpočty', () => {
  it('každý ukazatel má český popisek', () => {
    for (const m of METRICS) expect(cs[`statsAssist.metric.${m.id}` as keyof typeof cs], m.id).toBeTruthy();
  });

  it('porovnání: nejlepší je nejvyšší výsledek, u průměrného umístění nejnižší; shoda označí oba', () => {
    const a = row({ userId: 'a', total: 500, games: 4, wins: 1, itm: 2, avgPlace: 3.5, tournamentNet: 400 });
    const b = row({ userId: 'b', total: 200, games: 2, wins: 1, itm: 1, avgPlace: 2, tournamentNet: 400 });
    expect(line([a, b], 'total').best).toEqual([true, false]);
    expect(line([a, b], 'avgPlace').best).toEqual([false, true]);
    expect(line([a, b], 'wins').best).toEqual([false, false]); // stejně u všech: nikdo není lepší
    expect(line([a, b], 'winRate').values).toEqual([25, 50]);
    expect(line([a, b], 'perGame').values).toEqual([100, 200]);
    expect(line([a, b], 'perGame').best).toEqual([false, true]);
    const c = row({ userId: 'c', total: 500 });
    expect(line([a, b, c], 'total').best).toEqual([true, false, true]);
  });

  it('porovnání: bez odehraných her hodnota chybí a nehodnotí se; počty her se nehodnotí nikdy', () => {
    const a = row({ games: 3, wins: 1, cashHands: 0 });
    const b = row({ games: 0 });
    expect(line([a, b], 'winRate').values).toEqual([(1 / 3) * 100, null]);
    expect(line([a, b], 'winRate').best).toEqual([false, false]);
    expect(line([a, b], 'cashPer100').values).toEqual([null, null]);
    expect(line([a, b], 'games').best).toEqual([false, false]);
  });

  it('součet vyhraných ukazatelů na hráče', () => {
    const a = row({ total: 10, tournamentNet: 10, cashNet: -5 });
    const b = row({ total: 0, tournamentNet: 0, cashNet: 5 });
    const wins = winsOf(compareRows([a, b]), 2);
    expect(wins[0]).toBe(2);
    expect(wins[1]).toBe(1);
  });

  it('průměr herny: podíly vyjdou za celou hernu, umístění je vážené počtem turnajů', () => {
    const g = groupRow([row({ games: 10, wins: 5, itm: 6, avgPlace: 2, tournamentNet: 1000, total: 1000 }), row({ games: 30, wins: 3, itm: 6, avgPlace: 6, tournamentNet: -200, total: -200 }), row({ games: 0 })])!;
    const value = (id: string) => METRICS.find((m) => m.id === id)!.value(g);
    expect(value('winRate')).toBeCloseTo(20); // 8 výher ze 40 turnajů
    expect(value('itmRate')).toBeCloseTo(30);
    expect(value('perGame')).toBeCloseTo(20); // 800 / 40
    expect(value('avgPlace')).toBeCloseTo(5); // (2·10 + 6·30) / 40
    expect(groupRow([])).toBeNull();
  });

  it('kolik chybí: rozdíl a počet turnajů při mém průměru; kdo vede nebo prodělává, počet nedostane', () => {
    const me = row({ total: 100, tournamentNet: 300, games: 6, cashNet: -200, cashHands: 400 });
    const rival = row({ total: 420, tournamentNet: 500, cashNet: -80 });
    expect(catchUp(me, rival, 'total')).toEqual({ diff: 320, pace: 50, units: 7 });
    expect(catchUp(me, rival, 'tournamentNet')).toEqual({ diff: 200, pace: 50, units: 4 });
    // cash: tempo na 100 hand je záporné, takže odhad nedává smysl
    expect(catchUp(me, rival, 'cashNet')).toEqual({ diff: 120, pace: -50, units: null });
    expect(catchUp(rival, me, 'total').units).toBeNull();
    expect(catchUp(rival, me, 'total').diff).toBe(-320);
    expect(catchUp(row(), rival, 'total').pace).toBeNull();
  });

  it('čísla z textu: různé oddělovače, nesmysly a nuly se vynechají', () => {
    expect(parseNumbers('500, 300; 200 / 100')).toEqual([500, 300, 200, 100]);
    expect(parseNumbers(' 1000\n abc 0 -5 2.5 250')).toEqual([1000, 250]);
    expect(parseNumbers('')).toEqual([]);
  });

  it('dělení výher: všechny tři způsoby rozdělí přesně součet výher a ICM leží mezi rovným dílem a chip chopem', () => {
    const { total, lines } = dealTable([{ name: 'A', chips: 6000 }, { name: 'B', chips: 3000 }, { name: 'C', chips: 1000 }], [500, 300, 200]);
    expect(total).toBe(1000);
    for (const k of ['icm', 'chipChop', 'equal'] as const) expect(lines.reduce((a, l) => a + l[k], 0)).toBe(1000);
    expect(lines[0]!.chipChop).toBe(600);
    expect(lines[0]!.icm).toBeGreaterThan(lines[0]!.equal);
    expect(lines[0]!.icm).toBeLessThan(lines[0]!.chipChop);
    expect(lines[2]!.icm).toBeGreaterThan(lines[2]!.chipChop);
  });

  it('dělení výher: dělí se jen ceny za tolik míst, kolik je hráčů; neúplné zadání nedá nic', () => {
    expect(dealTable([{ name: 'A', chips: 100 }, { name: 'B', chips: 100 }], [500, 300, 200]).total).toBe(800);
    expect(dealTable([{ name: 'A', chips: 100 }], [500]).lines).toEqual([]);
    expect(dealTable([{ name: 'A', chips: 100 }, { name: 'B', chips: 0 }], [500, 300]).lines).toEqual([]);
    expect(dealTable([{ name: 'A', chips: 100 }, { name: 'B', chips: 50 }], []).lines).toEqual([]);
  });

  it('formát hodnot', () => {
    expect(formatMetric('amount', 1250)).toMatch(/^\+1.250$/);
    expect(formatMetric('amount', -40.4)).toBe('-40');
    expect(formatMetric('amount', 0.37)).toBe('+0,4');
    expect(formatMetric('amount', 0)).toBe('0');
    expect(formatMetric('percent', 33.333)).toBe('33,3 %');
    expect(formatMetric('place', 2.5)).toBe('2,5.');
    expect(formatMetric('count', null)).toBe('–');
  });
});

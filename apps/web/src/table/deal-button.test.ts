import { describe, expect, it } from 'vitest';
import { dealButtonActive } from './InfoCard';

const tour = (over: { status?: string; me?: string | null; open?: boolean; done?: unknown; manage?: boolean } = {}) => ({
  status: over.status ?? 'running',
  deal: { enabled: true, open: over.open ?? false, done: over.done ?? null },
  me: { status: over.me === undefined ? 'playing' : over.me, decideUntil: null, canRebuy: false, canAddon: false, canReenter: false },
  can: { manage: over.manage ?? false },
});

describe('tlačítko dohody u stolu', () => {
  it('navrhnout smí jen hráč, který je ještě ve hře, nebo ten, kdo turnaj řídí', () => {
    expect(dealButtonActive(tour())).toBe(true);
    expect(dealButtonActive(tour({ me: 'out' }))).toBe(false);
    expect(dealButtonActive(tour({ me: 'deciding' }))).toBe(false);
    expect(dealButtonActive(tour({ me: null }))).toBe(false);
    expect(dealButtonActive(tour({ me: null, manage: true }))).toBe(true);
  });
  it('rozjednané hlasování si smí otevřít každý u stolu', () => {
    expect(dealButtonActive(tour({ me: 'out', open: true }))).toBe(true);
  });
  it('po uzavřené dohodě ani mimo běžící turnaj tlačítko nejde použít', () => {
    expect(dealButtonActive(tour({ done: { method: 'icm' } }))).toBe(false);
    expect(dealButtonActive(tour({ status: 'finished' }))).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { bountyHunterOf } from './bounty-hunter';

const p = (userId: string, bounty: number | undefined, status = 'playing') => ({ userId, status, bounty });

describe('nejlepší bounty hunter', () => {
  it('je to hráč ve hře, který získal na bounty nejvíc', () => {
    expect(bountyHunterOf([p('a', 30), p('b', 80), p('c', 0)])).toBe('b');
    expect(bountyHunterOf([p('a', 30), p('b', undefined)])).toBe('a');
  });
  it('dokud nikdo nic nezískal, nebo při shodě na prvním místě, se nikdo neoznačuje', () => {
    expect(bountyHunterOf([p('a', 0), p('b', 0)])).toBeNull();
    expect(bountyHunterOf([p('a', 50), p('b', 50), p('c', 10)])).toBeNull();
    expect(bountyHunterOf([])).toBeNull();
    expect(bountyHunterOf(undefined)).toBeNull();
  });
  it('vyřazený hráč se nepočítá; kdo se rozhoduje o rebuy, ještě ano', () => {
    expect(bountyHunterOf([p('a', 90, 'out'), p('b', 40), p('c', 10)])).toBe('b');
    expect(bountyHunterOf([p('a', 90, 'deciding'), p('b', 40)])).toBe('a');
  });
});

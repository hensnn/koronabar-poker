import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '@kb/shared';
import { CLOCK_ROWS, clockRowsOn, elapsedMs, hms } from './clock-rows';

describe('widget Hodiny turnaje: volitelné údaje', () => {
  it('každý údaj má své osobní nastavení ve schématu, výchozí zapnuto', () => {
    const reg = createDefaultRegistry();
    for (const r of CLOCK_ROWS) {
      const def = reg.get(r.setting);
      expect(def, r.setting).toBeTruthy();
      expect(def!.type).toBe('bool');
      expect(def!.default).toBe(true);
    }
  });
  it('vypnutý údaj zmizí, ostatní zůstanou; bez uložených hodnot je vidět vše', () => {
    expect(Object.values(clockRowsOn({})).every(Boolean)).toBe(true);
    const on = clockRowsOn({ 'ui.clockShowWallTime': false, 'ui.clockShowBlinds': true });
    expect(on.wallTime).toBe(false);
    expect(on.blinds).toBe(true);
    expect(on.elapsed).toBe(true);
  });
  it('celkový čas hry: od startu do teď, po skončení do konce, před startem nic', () => {
    expect(elapsedMs(null, null, 5000)).toBeNull();
    expect(elapsedMs(1000, null, 61_000)).toBe(60_000);
    expect(elapsedMs(1000, 31_000, 999_000)).toBe(30_000);
    expect(elapsedMs(5000, null, 1000)).toBe(0);
  });
  it('formát délky', () => {
    expect(hms(0)).toBe('0:00');
    expect(hms(65_000)).toBe('1:05');
    expect(hms(3_725_000)).toBe('1:02:05');
  });
});

/**
 * Údaje ve widgetu Hodiny turnaje, které si hráč sám zapíná a vypíná (osobní nastavení, jedno na každý údaj).
 * Level s odpočtem, přestávka a pauza jsou vidět vždy: bez nich by widget nedával smysl.
 */
export const CLOCK_ROWS = [
  { id: 'wallTime', setting: 'ui.clockShowWallTime' },
  { id: 'elapsed', setting: 'ui.clockShowElapsed' },
  { id: 'blinds', setting: 'ui.clockShowBlinds' },
  { id: 'nextLevel', setting: 'ui.clockShowNextLevel' },
  { id: 'nextBreak', setting: 'ui.clockShowNextBreak' },
  { id: 'players', setting: 'ui.clockShowPlayers' },
  { id: 'timeBank', setting: 'ui.clockShowTimeBank' },
] as const;
export type ClockRow = (typeof CLOCK_ROWS)[number]['id'];

/** Které údaje jsou zapnuté (co není výslovně vypnuté, je vidět). */
export function clockRowsOn(values: Record<string, unknown>): Record<ClockRow, boolean> {
  return Object.fromEntries(CLOCK_ROWS.map((r) => [r.id, values[r.setting] !== false])) as Record<ClockRow, boolean>;
}

/**
 * Celkový čas hry turnaje v ms: od startu do teď (podle času serveru), po skončení do konce. Počítá se i s přestávkami a
 * pauzami (je to čas, který hráči u hry strávili). Před startem null.
 */
export function elapsedMs(startedAt: number | null | undefined, finishedAt: number | null | undefined, serverNow: number): number | null {
  if (!startedAt) return null;
  return Math.max(0, (finishedAt ?? serverNow) - startedAt);
}

/** Délka jako h:mm:ss (pod hodinu m:ss). */
export function hms(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Čas na hodinách zařízení jako HH:MM. */
export function wallTime(now: number): string {
  return new Date(now).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
}

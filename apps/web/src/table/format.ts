import type { TableInfo } from '@kb/game-core';

let showSymbol = false;
let showChipLabel = true;
/** Zobrazovat u stolu symbol měny (osobní nastavení ui.showSymbolAtTable). */
export function setTableFormat(opts: { symbol: boolean; chipLabel?: boolean }): void {
  showSymbol = opts.symbol;
  showChipLabel = opts.chipLabel ?? true;
}

/** Částka v měně u stolu: se symbolem měny (např. Ⓚ), nebo jen číslo, když hráč symbol u stolu vypnul (ui.showSymbolAtTable). */
export function tableMoney(n: number, info: TableInfo): string {
  return showSymbol ? `${n.toLocaleString('cs-CZ')} ${info.currencySymbol}` : n.toLocaleString('cs-CZ');
}

/** Zformátuje částku v žetonech: v měně (symbol jen když je zapnutý), nebo v big blindech. */
export function formatAmount(chips: number, info: TableInfo, inBb: boolean): string {
  if (inBb) {
    const bb = chips / info.bigBlind;
    return `${Number.isInteger(bb) ? bb : bb.toFixed(1)} BB`;
  }
  // Turnajové žetony nejsou měna: bez symbolu měny a bez kurzu; označení žetonů se řídí volbou table.showChipLabel (a textem table.chipLabel).
  const chipLabel = showChipLabel ? info.chipLabel : '';
  if (info.tournament) return chipLabel ? `${chips} ${chipLabel}` : String(chips);
  const cur = chips / info.chipsPerCurrencyUnit;
  const d = info.currencyDecimals;
  const n = d > 0 ? (cur / 10 ** d).toFixed(d) : String(Math.round(cur));
  const label = chipLabel ? ` ${chipLabel}` : '';
  return showSymbol ? `${n} ${info.currencySymbol}${label}` : `${n}${label}`;
}

const POSTFLOP_DEFAULT = [33, 50, 75, 100];
const PREFLOP_DEFAULT = [2.5, 3, 4];

/** Rozparsuje seznam čísel oddělených čárkou (nastavení rychlých sázek). */
export function parseList(text: string, fallback: number[]): number[] {
  const out = text
    .split(',')
    .map((x) => Number(x.trim().replace(',', '.')))
    .filter((n) => Number.isFinite(n) && n > 0);
  return out.length ? out.slice(0, 8) : fallback;
}
export const quickBetDefaults = { postflop: POSTFLOP_DEFAULT, preflop: PREFLOP_DEFAULT };

/**
 * Pozice sedadla na oválu (v procentech); vlastní místo je vždy dole.
 * `spread` menší než 1 tlačí sedadla horní poloviny stolu výš (ovál se nahoře blíží zaoblenému obdélníku), takže pás uprostřed
 * stolu s kartami a bankem zůstane volný; používá to plný stůl na telefonu. S hodnotou 1 (výchozí) je to čistý ovál.
 */
export function seatPosition(seat: number, viewerSeat: number | null, count: number, spread = 1) {
  const rel = (seat - (viewerSeat ?? 0) + count) % count;
  const angle = Math.PI / 2 + (rel * 2 * Math.PI) / count;
  const sin = Math.sin(angle);
  // Odsouvají se jen sedadla v horní polovině (nahoru, pryč od karet); spodní zůstávají, ať se netlačí na moje místo.
  const y = spread === 1 || sin >= 0 ? sin : -(Math.abs(sin) ** spread);
  return { left: 50 + 44 * Math.cos(angle), top: 50 + 40 * y };
}

/**
 * Telefon: pořadí vrstev sedadel. Sázka (a právě provedená akce) se v úsporném zobrazení kreslí na spodním okraji sedadla,
 * karty na horním; sedadlo položené na stole výš proto musí ležet nad sedadlem pod ním, jinak karty spodního sedadla
 * zakryjí sázku horního. Vrací vrstvu (1 = nejníž) pro každé místo; sedadla ve stejné výšce mají stejnou vrstvu.
 */
export function seatLayers(count: number, viewerSeat: number | null, spread = 1): number[] {
  const tops = Array.from({ length: count }, (_, seat) => Math.round(seatPosition(seat, viewerSeat, count, spread).top * 10));
  const rows = [...new Set(tops)].sort((a, b) => b - a);
  return tops.map((top) => rows.indexOf(top) + 1);
}
/** Vrstva sázek na stole a sedadla s bublinou na telefonu: nad všemi vrstvami sedadel (těch je nejvýš tolik, kolik je míst). */
export const SEAT_LAYER_BETS = 11;
export const SEAT_LAYER_RAISED = 13;

/** Od kolika sedadel a s jakým rozprostřením se na telefonu (úsporné zobrazení) sedadla odsouvají od středního pásu stolu. */
export const DENSE_SEATS = 7;
export const DENSE_SPREAD = 0.7;
/** Rozprostření sedadel pro daný stůl: plný stůl v úsporném telefonním zobrazení má volnější střed, jinak čistý ovál. */
export const seatSpread = (compact: boolean, count: number): number => (compact && count >= DENSE_SEATS ? DENSE_SPREAD : 1);

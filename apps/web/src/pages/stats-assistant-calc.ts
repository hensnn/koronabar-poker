import { dealAmounts } from '@kb/shared';

/**
 * Výpočty asistenta statistik (čisté funkce nad řádky žebříčku): porovnání hráčů, průměr herny, kolik chybí na soupeře
 * a dělení výher. Nic tu nesahá na server ani na skrytá data; pracuje se jen s tím, co ukazuje žebříček.
 */
export interface AssistRow {
  userId: string;
  nickname: string;
  cashHands: number;
  cashNet: number;
  games: number;
  wins: number;
  itm: number;
  avgPlace: number | null;
  rebuys: number;
  bounty: number;
  tournamentNet: number;
  total: number;
}

export type MetricFormat = 'amount' | 'count' | 'percent' | 'place' | 'ratio';
export interface Metric {
  id: string;
  /** Co je lepší: vyšší, nižší, nebo se hodnota nehodnotí (jen informace). */
  better: 'high' | 'low' | 'none';
  format: MetricFormat;
  value: (r: AssistRow) => number | null;
}

const per = (a: number, b: number, k = 1): number | null => (b > 0 ? (a / b) * k : null);

/** Ukazatele, které asistent počítá a porovnává; popisky jsou v překladech pod `statsAssist.metric.<id>`. */
export const METRICS: readonly Metric[] = [
  { id: 'total', better: 'high', format: 'amount', value: (r) => r.total },
  { id: 'tournamentNet', better: 'high', format: 'amount', value: (r) => r.tournamentNet },
  { id: 'games', better: 'none', format: 'count', value: (r) => r.games },
  { id: 'perGame', better: 'high', format: 'amount', value: (r) => per(r.tournamentNet, r.games) },
  { id: 'wins', better: 'high', format: 'count', value: (r) => r.wins },
  { id: 'winRate', better: 'high', format: 'percent', value: (r) => per(r.wins, r.games, 100) },
  { id: 'itmRate', better: 'high', format: 'percent', value: (r) => per(r.itm, r.games, 100) },
  { id: 'avgPlace', better: 'low', format: 'place', value: (r) => (r.games > 0 ? r.avgPlace : null) },
  { id: 'rebuysPerGame', better: 'none', format: 'ratio', value: (r) => per(r.rebuys, r.games) },
  { id: 'bounty', better: 'high', format: 'amount', value: (r) => r.bounty },
  { id: 'cashNet', better: 'high', format: 'amount', value: (r) => r.cashNet },
  { id: 'cashHands', better: 'none', format: 'count', value: (r) => r.cashHands },
  { id: 'cashPer100', better: 'high', format: 'amount', value: (r) => per(r.cashNet, r.cashHands, 100) },
];

/** Hodnota ukazatele jako text: částky se znaménkem (celé, pod deset na jedno desetinné místo), procenta a poměry na jedno desetinné místo. */
export function formatMetric(format: MetricFormat, v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '–';
  const one = (n: number) => (Math.round(n * 10) / 10).toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
  if (format === 'amount') {
    // malé průměry (výsledek na turnaj pod deset) by zaokrouhlením na celé číslo zmizely: ukážou se na jedno desetinné místo
    const n = Math.abs(v) < 10 ? Math.round(v * 10) / 10 : Math.round(v);
    const text = n.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
    return n > 0 ? `+${text}` : text;
  }
  if (format === 'count') return Math.round(v).toLocaleString('cs-CZ');
  if (format === 'percent') return `${one(v)} %`;
  if (format === 'place') return `${one(v)}.`;
  return one(v);
}

export interface CompareLine {
  id: string;
  format: MetricFormat;
  values: (number | null)[];
  /** Kdo je v ukazateli nejlepší (víc hráčů při shodě); nikdo, když se ukazatel nehodnotí, hodnotu má jen jeden, nebo jsou všichni stejní. */
  best: boolean[];
}

/** Porovnání vybraných hráčů ukazatel po ukazateli. */
export function compareRows(rows: readonly AssistRow[]): CompareLine[] {
  return METRICS.map((m) => {
    const values = rows.map((r) => m.value(r));
    const known = values.filter((v): v is number => v !== null);
    let best = values.map(() => false);
    if (m.better !== 'none' && known.length >= 2) {
      const top = m.better === 'high' ? Math.max(...known) : Math.min(...known);
      if (!known.every((v) => v === top)) best = values.map((v) => v === top);
    }
    return { id: m.id, format: m.format, values, best };
  });
}

/** V kolika hodnocených ukazatelích je který hráč nejlepší (při shodě se počítá všem). */
export function winsOf(lines: readonly CompareLine[], players: number): number[] {
  return Array.from({ length: players }, (_, i) => lines.filter((l) => l.best[i]).length);
}

/**
 * „Průměrný hráč herny“: každý údaj je průměr přes hráče, takže podíly (úspěšnost, výsledek na turnaj) vyjdou
 * jako podíly celé herny. Průměrné umístění je vážené počtem turnajů. Bez hráčů null.
 */
export function groupRow(rows: readonly AssistRow[]): AssistRow | null {
  const n = rows.length;
  if (n === 0) return null;
  const avg = (f: (r: AssistRow) => number) => rows.reduce((a, r) => a + f(r), 0) / n;
  const placed = rows.filter((r) => r.games > 0 && r.avgPlace !== null);
  const games = placed.reduce((a, r) => a + r.games, 0);
  return {
    userId: '',
    nickname: '',
    cashHands: avg((r) => r.cashHands),
    cashNet: avg((r) => r.cashNet),
    games: avg((r) => r.games),
    wins: avg((r) => r.wins),
    itm: avg((r) => r.itm),
    avgPlace: games > 0 ? placed.reduce((a, r) => a + r.avgPlace! * r.games, 0) / games : null,
    rebuys: avg((r) => r.rebuys),
    bounty: avg((r) => r.bounty),
    tournamentNet: avg((r) => r.tournamentNet),
    total: avg((r) => r.total),
  };
}

export type CatchField = 'total' | 'tournamentNet' | 'cashNet';
export interface CatchUp {
  /** O kolik je soupeř přede mnou (záporné = vedu já). */
  diff: number;
  /** Můj dosavadní průměr na jednotku hry: na turnaj, u cash her na 100 hand. Null bez odehraných her. */
  pace: number | null;
  /** Kolik takových jednotek (turnajů, stovek hand) by při mém průměru smazalo rozdíl; null, když vedu, nebo když můj průměr není kladný. */
  units: number | null;
}

/** Kolik mi chybí na soupeře a jak dlouho by to mým dosavadním tempem trvalo (soupeř přitom stojí na místě). */
export function catchUp(me: AssistRow, other: AssistRow, field: CatchField): CatchUp {
  const diff = other[field] - me[field];
  const pace = field === 'cashNet' ? per(me.cashNet, me.cashHands, 100) : per(me.tournamentNet, me.games);
  const units = diff > 0 && pace !== null && pace > 0 ? Math.ceil(diff / pace) : null;
  return { diff, pace, units };
}

/** Čísla z textu oddělená čárkou, středníkem, lomítkem nebo mezerou; co není kladné celé číslo, se vynechá. */
export function parseNumbers(text: string): number[] {
  return text
    .split(/[\s,;/]+/)
    .map((x) => Number(x.replace(/ /g, '')))
    .filter((n) => Number.isInteger(n) && n > 0);
}

export interface DealLine {
  name: string;
  chips: number;
  icm: number;
  chipChop: number;
  equal: number;
}

/**
 * Dělení výher mezi zbývající hráče třemi způsoby vedle sebe (stejné funkce jako dohoda v turnaji): dělí se součet
 * výher za tolik míst, kolik je hráčů. Hráči bez žetonů a prázdné ceny dají prázdný výsledek.
 */
export function dealTable(players: readonly { name: string; chips: number }[], prizes: readonly number[]): { total: number; lines: DealLine[] } {
  const live = players.filter((p) => Number.isInteger(p.chips) && p.chips > 0);
  const shared = prizes.slice(0, live.length);
  const total = shared.reduce((a, b) => a + b, 0);
  if (live.length < 2 || total <= 0) return { total: 0, lines: [] };
  const participants = live.map((p, i) => ({ userId: String(i), chips: p.chips }));
  const icm = dealAmounts('icm', participants, total, { prizes: [...shared] });
  const chop = dealAmounts('chipChop', participants, total);
  const equal = dealAmounts('equal', participants, total);
  return { total, lines: live.map((p, i) => ({ name: p.name, chips: p.chips, icm: icm[String(i)]!, chipChop: chop[String(i)]!, equal: equal[String(i)]! })) };
}

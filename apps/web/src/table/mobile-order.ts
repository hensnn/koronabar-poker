/**
 * Widgety u stolu na telefonu. Stůl s pevným ovládacím panelem je obrazovka 1; další obrazovky (2 a 3) se listují prstem doleva a doprava.
 * Každý widget je právě na jednom místě: pod stolem (pás na obrazovce 1), na obrazovce 2 nebo 3, jako ikona nahoře (otevře se po klepnutí)
 * nebo skrytý. Kolik obrazovek se používá, si hráč volí. Ukládá se jako osobní nastavení `ui.mobileOrder`.
 */
export const MOBILE_WIDGETS = ['timer', 'best', 'sounds', 'events', 'players', 'table', 'bounties', 'info', 'chat'] as const;
export type MobileWidget = (typeof MOBILE_WIDGETS)[number];
export const ZONES = ['s1', 's2', 's3', 'icon', 'hidden'] as const;
export type Zone = (typeof ZONES)[number];

export const ORDER_KEY = 'ui.mobileOrder';
/** Rozmístění pro telefon na šířku (na výšku a na šířku se nemíchají). */
export const ORDER_KEY_LANDSCAPE = 'ui.mobileOrderLandscape';
/** Rozmístění na šířku je vždy jedna obrazovka: widgety z dalších obrazovek přejdou mezi ikony. */
export const forLandscape = (o: MobileOrder): MobileOrder => effectiveOrder({ ...o, screens: 1 });
export const orderKeyFor = (landscape: boolean): string => (landscape ? ORDER_KEY_LANDSCAPE : ORDER_KEY);

/** Starší samostatná zaškrtávátka; dnes slouží jen k výchozímu rozmístění, dokud si hráč neuloží vlastní. */
const LEGACY_FLAG: Partial<Record<MobileWidget, { key: string; def: boolean }>> = {
  timer: { key: 'ui.mobileTimerBar', def: true },
  best: { key: 'ui.mobileBest', def: true },
  sounds: { key: 'ui.mobileSounds', def: false },
  events: { key: 'ui.mobileEvents', def: true },
};

/**
 * Nástroje stolu v horní liště na telefonu (kromě nich jsou v liště i widgety umístěné jako ikona, klíč `w:<widget>`).
 * Ozubené kolo ⚙️ a nabídka ☰ jsou v liště napevno a mezi volitelné ikony nepatří; nastavení (zvuk, velikost, rozložení) je celé pod ⚙️.
 */
export const TOOL_IDS = ['history', 'pause', 'chat', 'info', 'money', 'fullscreen', 'snapshot', 'share', 'poll', 'assistant'] as const;
export type ToolId = (typeof TOOL_IDS)[number];
/** Ikona „Peníze“ je u stolu symbol měny stolu; tohle je jen náhrada tam, kde stůl ještě není načtený (editor ikon). */
export const TOOL_ICON: Record<ToolId, string> = { history: '📜', pause: '⏸', chat: '💬', info: 'ℹ️', money: '💰', fullscreen: '⛶', snapshot: '📸', share: '🔗', poll: '🗳️', assistant: '🤖' };
export const TOOL_TITLE_KEY: Record<ToolId, string> = { history: 'table.history', pause: 'table.pause', chat: 'table.chatOpen', info: 'table.m.info', money: 'table.money.short', fullscreen: 'table.fullscreen', snapshot: 'table.snapshot.title', share: 'chat.shareTable', poll: 'polls.tableCreate', assistant: 'assistant.title' };

/** Na kterých obrazovkách (1 až 3) je ikona v horní liště; nic = jen v nabídce ☰. Informace o hře mají výchozí místo podle rozmístění (viz toolScreens). */
const DEFAULT_TOOLS: Record<ToolId, number[]> = { history: [1, 2, 3], pause: [1, 2, 3], chat: [1, 2, 3], info: [], money: [], fullscreen: [], snapshot: [], share: [], poll: [], assistant: [] };

export interface MobileOrder {
  /** Kolik obrazovek se používá (1 až 3). */
  screens: 1 | 2 | 3;
  /** Na které obrazovce (1 až 3, zleva) je stůl s ovládacím panelem; ostatní obrazovky jsou kolem něj. */
  main: 1 | 2 | 3;
  /** Vlastní volba obrazovek pro ikony v liště (jen to, co hráč změnil). */
  tools: Record<string, number[]>;
  s1: MobileWidget[];
  s2: MobileWidget[];
  s3: MobileWidget[];
  icon: MobileWidget[];
  hidden: MobileWidget[];
}

/** Kam může widget patřit: pruh času jen pod stůl nebo pryč; O hře (akce) a chat ne pod stůl; O hře se nedá skrýt. */
export function allowedZones(id: MobileWidget): Zone[] {
  if (id === 'timer') return ['s1', 'hidden'];
  if (id === 'info') return ['s2', 's3', 'icon'];
  if (id === 'chat') return ['s2', 's3', 'icon', 'hidden'];
  return [...ZONES];
}

/** Výchozí rozmístění: pod stolem to, co starší zaškrtávátka zapínala (pruh času, kombinace, události); informace na obrazovce 2, chat na 3. */
export function defaultOrder(values: Record<string, unknown> = {}, landscape = false): MobileOrder {
  // Na šířku je jedna obrazovka: vpravo pruh času a ovládací panel, ostatní widgety jsou jen v nabídce ☰ (jako ikony mimo lištu).
  if (landscape) {
    const icons = (['table', 'info', 'players', 'best', 'events', 'sounds', 'bounties', 'chat'] as const).map((id) => id as MobileWidget);
    return { screens: 1, main: 1, tools: Object.fromEntries(icons.filter((id) => id !== 'info' && id !== 'chat').map((id) => [`w:${id}`, [] as number[]])), s1: ['timer'], s2: [], s3: [], icon: icons, hidden: [] };
  }
  const on = (id: 'timer' | 'best' | 'sounds' | 'events'): boolean => {
    const f = LEGACY_FLAG[id]!;
    return f.def ? values[f.key] !== false : values[f.key] === true;
  };
  const s1 = (['timer', 'best', 'sounds', 'events'] as const).filter(on) as MobileWidget[];
  const s2 = (['table', 'info', 'players', 'best', 'events', 'sounds', 'bounties'] as const).filter((id) => !s1.includes(id));
  return { screens: 3, main: 1, tools: values['ui.mobileAllIcons'] === true ? Object.fromEntries(TOOL_IDS.map((id) => [id, [1, 2, 3]])) : {}, s1, s2, s3: ['chat'], icon: [], hidden: on('timer') ? [] : ['timer'] };
}

/**
 * Uložené rozmístění; neznámé a nepřípustné položky se zahodí, chybějící (např. z novější verze) se doplní do výchozího místa.
 * Starší verze 2 (pod stolem / informace / skryté) se převede. Bez uložené hodnoty platí výchozí rozmístění.
 */
export function parseMobileOrder(raw: unknown, values: Record<string, unknown> = {}, landscape = false): MobileOrder {
  const def = defaultOrder(values, landscape);
  let obj: Record<string, unknown> | null = null;
  try {
    const v = typeof raw === 'string' && raw ? JSON.parse(raw) : raw;
    if (v && typeof v === 'object') obj = v as Record<string, unknown>;
  } catch {
    obj = null;
  }
  if (!obj || (obj.v !== 2 && obj.v !== 3 && obj.v !== 4)) return def;
  // verze 2: pod stolem → obrazovka 1, informace → obrazovka 2, chat na obrazovku 3
  const src: Record<string, unknown> = obj.v === 2 ? { s1: obj.mid, s2: obj.info, hidden: obj.hidden, screens: 3 } : obj;
  const seen = new Set<MobileWidget>();
  const take = (zone: Zone): MobileWidget[] => {
    const list = Array.isArray(src[zone]) ? (src[zone] as unknown[]) : [];
    const out: MobileWidget[] = [];
    for (const x of list) {
      const id = x as MobileWidget;
      if (!MOBILE_WIDGETS.includes(id) || seen.has(id) || !allowedZones(id).includes(zone)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  };
  const n = Number(src.screens);
  const tools: Record<string, number[]> = {};
  if (obj.v === 4 && src.tools && typeof src.tools === 'object') {
    for (const [k, v] of Object.entries(src.tools as Record<string, unknown>)) {
      const known = (TOOL_IDS as readonly string[]).includes(k) || (k.startsWith('w:') && MOBILE_WIDGETS.includes(k.slice(2) as MobileWidget));
      if (known && Array.isArray(v)) tools[k] = [...new Set(v.filter((x): x is number => x === 1 || x === 2 || x === 3))].sort();
    }
  }
  const m = Number(src.main);
  const out: MobileOrder = { screens: n === 1 || n === 2 ? n : 3, main: (m === 2 || m === 3 ? m : 1) as 1 | 2 | 3, tools: obj.v === 4 ? tools : def.tools, s1: take('s1'), s2: take('s2'), s3: take('s3'), icon: take('icon'), hidden: take('hidden') };
  for (const zone of ZONES) for (const id of def[zone]) if (!seen.has(id)) { seen.add(id); out[zone].push(id); }
  for (const id of MOBILE_WIDGETS) if (!seen.has(id)) out[allowedZones(id)[0]!].push(id);
  return out;
}

export const serializeOrder = (o: MobileOrder): string => JSON.stringify({ v: 4, ...o });

/** Obrazovky, na kterých je ikona v horní liště (podle volby hráče nebo výchozí); čísla nad počtem používaných obrazovek se přesunou na poslední. */
export function toolScreens(order: MobileOrder, key: string): number[] {
  const stored = order.tools[key];
  // Informace o hře: ikona je v liště jen tehdy, když nejsou na vlastní obrazovce, na kterou se dá přejet prstem.
  const fallback = key.startsWith('w:') || (key === 'info' && order.icon.includes('info')) ? [1, 2, 3] : (DEFAULT_TOOLS[key as ToolId] ?? []);
  const base = stored ?? fallback;
  return [...new Set(base.map((n) => Math.min(n, order.screens)))].sort();
}

/** Zapne nebo vypne ikonu na dané obrazovce. */
export function toggleToolScreen(order: MobileOrder, key: string, n: number): MobileOrder {
  const cur = toolScreens(order, key);
  const next = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n].sort();
  return { ...order, tools: { ...order.tools, [key]: next } };
}

/**
 * Skutečné rozmístění podle počtu používaných obrazovek: widgety z nepoužívaných obrazovek přejdou na poslední používanou,
 * při jediné obrazovce mezi ikony (obrazovka 1 má jen pás pod stolem).
 */
export function effectiveOrder(o: MobileOrder): MobileOrder {
  if (o.screens === 3) return o;
  const out: MobileOrder = { ...o, s2: [...o.s2], s3: [...o.s3], icon: [...o.icon] };
  if (o.screens === 2) {
    out.s2.push(...out.s3);
    out.s3 = [];
  } else {
    out.icon.push(...out.s2, ...out.s3);
    out.s2 = [];
    out.s3 = [];
  }
  return out;
}

/** Posune položku v seznamu o jedno místo (`-1` nahoru, `1` dolů). */
export function moveItem<T>(list: readonly T[], item: T, dir: -1 | 1): T[] {
  const i = list.indexOf(item);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return [...list];
  const out = [...list];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

/** Přesune widget do jiného místa (na konec jeho seznamu); nepřípustné místo ignoruje. */
export function moveToZone(order: MobileOrder, id: MobileWidget, zone: Zone): MobileOrder {
  if (!allowedZones(id).includes(zone)) return order;
  const strip = (l: MobileWidget[]) => l.filter((x) => x !== id);
  const next = { ...order, s1: strip(order.s1), s2: strip(order.s2), s3: strip(order.s3), icon: strip(order.icon), hidden: strip(order.hidden) };
  next[zone] = [...next[zone], id];
  return next;
}

export const zoneOf = (order: MobileOrder, id: MobileWidget): Zone => ZONES.find((z) => order[z].includes(id)) ?? 'hidden';

/** Ikona widgetu v horní liště (když je mezi ikonami). */
export const WIDGET_ICON: Record<MobileWidget, string> = { timer: '⏱', best: '🃏', sounds: '🎺', events: '📜', players: '👥', table: '🪑', bounties: '🎯', info: 'ℹ️', chat: '💬' };

/** Pořadí obrazovek zleva doprava: `s1` je obrazovka se stolem (na pozici podle `main`), `s2` a `s3` jsou ostatní v pořadí kolem ní. */
export function screenLayout(o: MobileOrder): ('s1' | 's2' | 's3')[] {
  const extras: ('s2' | 's3')[] = ['s2', 's3'];
  const m = mainIndex(o);
  return Array.from({ length: o.screens }, (_, i) => (i === m ? 's1' : extras.shift()!));
}

/** Index obrazovky se stolem (od nuly); nikdy mimo používané obrazovky. */
export const mainIndex = (o: MobileOrder): number => Math.min(Math.max(o.main, 1), o.screens) - 1;

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, NumInput } from '../ui';
import { foldScope, setFolds, useFold } from '../fold-state';
import { Link, queryParam, useLocation } from '../router';
import { can, useSession } from '../session';
import { AutoLink } from '../auto-link';
import {
  categoryKey,
  categoryRank,
  panelGroupIds,
  panelGroupOf,
  SECTIONS,
  sectionOf,
  helpKey,
  isPageLink,
  isVisible,
  labelKey,
  LINK_PAGES,
  scopeAllowed,
  SETTING_EDITED_AT,
  settingLinks,
  buyInInCurrency,
  optionKey,
  t,
  type Origin,
  type SettingDef,
  type SettingValue,
  type SettingValues,
  type SettingsRegistry,
  type ValidationIssue,
} from '@kb/shared';

interface Props {
  registry: SettingsRegistry;
  /** Efektivní hodnoty včetně zděděných. */
  values: SettingValues;
  origins: Record<string, Origin>;
  /** Do které vrstvy se právě upravuje (hodnota pochází „odsud“, pokud origins[key] === editScope). */
  editScope: string;
  onChange: (key: string, value: SettingValue) => void;
  onReset: (key: string) => void;
  issues: ValidationIssue[];
  /** Jen parametry, které smí tato vrstva přepsat. */
  allowedKeys: (def: SettingDef) => boolean;
  /** Klíče změněné, ale ještě neuložené (ukáže se štítek „Neuloženo“). */
  pendingKeys?: string[];
  gameKind?: 'cash' | 'tournament' | 'live';
  /** Vlastní pořadí karet (kategorií): uvedené jdou první v tomto pořadí (osobní nastavení). */
  categoryOrder?: string[];
  /** Zjednodušené zobrazení uvnitř jiné karty: bez hledání, bez postranního panelu, panely podskupin přímo pod sebou. */
  bare?: boolean;
  /** Hledaný text zvenku (úvodní obrazovka nastavení): formulář ukáže jen plochý seznam nalezených položek, bez vlastního pole. */
  searchText?: string;
  /** Jen řádky daných nastavení v tomto pořadí, bez karet a podskupin (karta „Rychlé“). */
  plainOrder?: readonly string[];
  /** S `plainOrder`: plné řádky (nápověda, vrácení, zvýraznění, prokliky uvnitř výpisu) místo úsporných; pro úroveň „Základní“ v tématu. */
  plainFull?: boolean;
}

const field =
  'rounded-sm border border-line bg-surface px-2 py-1 text-text';

/** Barva skupiny nastavení: každá kategorie má svůj odstín, aby se jednotlivé skupiny (Stůl, Časovač tahu, Turnaj…) neslévaly. Třídy jsou zapsané celé kvůli Tailwindu. */
const TONES = [
  { dot: 'bg-success', tab: 'border-l-success', box: 'border-success', row: 'border-l-success', head: 'text-success' },
  { dot: 'bg-info', tab: 'border-l-info', box: 'border-info', row: 'border-l-info', head: 'text-info' },
  { dot: 'bg-warning', tab: 'border-l-warning', box: 'border-warning', row: 'border-l-warning', head: 'text-warning' },
  { dot: 'bg-accent', tab: 'border-l-accent', box: 'border-accent', row: 'border-l-accent', head: 'text-accent' },
  { dot: 'bg-secondary', tab: 'border-l-secondary', box: 'border-secondary', row: 'border-l-secondary', head: 'text-secondary' },
] as const;
/** Odstín všech turnajových skupin. */
const TOURNAMENT_TONE = 3;

/** Kdy se změna projeví: barevný štítek (zelená = kdykoli, žlutá = od další handy, červená = jen před startem). Třídy jsou celé kvůli Tailwindu. */
const WHEN: Record<string, { cls: string; icon: string }> = {
  anytime: { cls: 'border-success text-success', icon: '⚡' },
  betweenHands: { cls: 'border-warning text-warning', icon: '⏭' },
  beforeStart: { cls: 'border-danger text-danger', icon: '🔒' },
  adminOnly: { cls: 'border-line text-muted', icon: '🛡' },
};

/** Malá písmena bez diakritiky, aby „sazka“ našlo i „sázka“. */
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

/** Pořadí karet, které se mají řadit za sebou v tomto pořadí (ostatní karty zůstávají na svých místech): Chat, Zvukové emotikony, Hlasatel, E-mail. */
const CATEGORY_ORDER = ['chat', 'sounds', 'announcer', 'email'];

/** Karty z `CATEGORY_ORDER` zaberou tytéž pozice jako dosud, jen v uvedeném pořadí. */
export function orderCategories(cats: string[], first?: string[]): string[] {
  // Vlastní pořadí (osobní nastavení): uvedené karty nejdřív v daném pořadí, ostatní za nimi.
  if (first) return [...first.filter((c) => cats.includes(c)), ...cats.filter((c) => !first.includes(c))];
  const wanted = CATEGORY_ORDER.filter((c) => cats.includes(c));
  let i = 0;
  return cats.map((c) => (CATEGORY_ORDER.includes(c) ? wanted[i++]! : c));
}

/** Událost, kterou si lišta neuložených změn (nebo kdokoli mimo formulář) vyžádá skok na nastavení. */
const JUMP_EVENT = 'kb:setting-jump';
/** Požádá otevřený formulář nastavení, aby přešel na dané nastavení (rozbalí kartu a řádek zvýrazní). */
export const jumpToSetting = (key: string): void => void window.dispatchEvent(new CustomEvent(JUMP_EVENT, { detail: key }));

/** Proklik z nápovědy nebo z chyby: na nastavení v tomto formuláři (`key`), nebo jinam v aplikaci (`to`). */
export type SettingLink = { label: string; title?: string } & ({ key: string } | { to: string });

/**
 * Kam vede proklik na nastavení, které v tomto formuláři není: osobní nastavení na stránku Osobní nastavení, herní parametr
 * do Šablon, ostatní do Globálního nastavení. Na stránky Správy se odkazuje jen tomu, kdo na ně smí (jinak null).
 */
export function outsideLink(def: SettingDef, path: string, allow: { global: boolean; templates: boolean }, opts: { samePage?: boolean } = {}): { to: string; place: string } | null {
  const personal = scopeAllowed(def.scopes, 'user') || scopeAllowed(def.scopes, 'userDevice');
  const link = personal
    ? { to: `/nastaveni?nastaveni=${def.key}`, place: t('nav.personalSettings') }
    : def.globalHidden
      ? allow.templates
        ? { to: '/admin/sablony', place: `${t('nav.admin')} → ${t('admin.templates')}` }
        : null
      : allow.global
        ? { to: `/admin/nastaveni?nastaveni=${def.key}`, place: `${t('nav.admin')} → ${t('admin.settings')}` }
        : null;
  // Osobní nastavení je rozdělené na témata (a úvodní obrazovku): nastavení, které v právě otevřené části není, leží na téže
  // adrese v jiném tématu a odkaz s klíčem ho otevře. Jinde stejná adresa znamená, že cíl odsud dosažitelný není.
  const reachable = link && (link.to.split('?')[0] !== path || (personal && opts.samePage === true));
  return reachable ? link : null;
}

/**
 * Kolik závislých nastavení je u kterého nastavení teď schovaných: patří do tohoto formuláře, ale nejsou vidět, protože
 * nadřazené nastavení (které vidět je) je vypnuté nebo má jinou volbu.
 */
export function hiddenDependents(registry: SettingsRegistry, allowedKeys: (d: SettingDef) => boolean, present: ReadonlySet<string>, gameKind?: 'cash' | 'tournament' | 'live'): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of registry.all()) {
    const parent = d.dependsOn?.key;
    if (!parent || !allowedKeys(d) || present.has(d.key) || !present.has(parent)) continue;
    if (gameKind && d.appliesTo && d.appliesTo !== 'all' && d.appliesTo !== gameKind) continue;
    out.set(parent, (out.get(parent) ?? 0) + 1);
  }
  return out;
}

/** Rozbalovací panel: hlavička s názvem, počtem položek a odznakem změn; obsah se ukáže po rozbalení. */
export function Panel({ title, open: openProp, onToggle, foldId, count, changed, dotClass, headClass = '', level = 1, children }: { title: string; open?: boolean; onToggle?: () => void; /** Panel si pamatuje rozbalení v osobním nastavení (místo `open` a `onToggle`). */ foldId?: string; count: number; changed: number; dotClass?: string; headClass?: string; level?: 1 | 2; children: ReactNode }) {
  const [savedOpen, setSavedOpen] = useFold(foldId ?? '', false);
  const open = foldId ? savedOpen : Boolean(openProp);
  const onClick = foldId ? () => setSavedOpen(!savedOpen) : onToggle;
  return (
    <section className={`rounded-md border ${level === 1 ? 'border-line bg-surface' : 'border-line bg-raised'}`}>
      <button type="button" aria-expanded={open} onClick={onClick} className="flex w-full items-center px-3 py-2 gap-2 text-left">
        <span aria-hidden="true" className="w-4 shrink-0 text-muted">{open ? '▾' : '▸'}</span>
        {dotClass && <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} />}
        <span className={`min-w-0 flex-1 ${level === 1 ? `text-base font-bold ${headClass}` : 'font-semibold text-text'}`}>{title}</span>
        {changed > 0 && (
          <span className="rounded-full bg-accent px-1.5 text-xs text-on-act" title={t('settings.changedInCategory', { n: changed })}>
            {changed}
          </span>
        )}
        <span className="shrink-0 text-xs text-muted">{t('settings.panelCount', { n: count })}</span>
      </button>
      {open && <div className="flex flex-col gap-2 border-t border-line p-3">{children}</div>}
    </section>
  );
}

/** Formulář vygenerovaný z registru nastavení: žádný parametr se nepíše ručně. Oddíl (postranní panel) → kategorie (panel) → podskupina (vnořený panel). */
export function SettingsForm(p: Props) {
  const [query, setQuery] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(false);
  // Panely jsou výchozí sbalené a pamatují si volbu; klíč je „kategorie“ nebo „kategorie/podskupina“, pod stránkou a druhem hry.
  const { path, search } = useLocation();
  const { me } = useSession();
  const foldPrefix = `nastaveni:${foldScope(path)}:${p.gameKind ?? ''}:`;

  const { registry, allowedKeys, values, gameKind } = p;
  const byCat = useMemo(() => {
    const m = new Map<string, SettingDef[]>();
    for (const d of registry.all()) {
      if (!allowedKeys(d) || !isVisible(registry, d.key, values, gameKind)) continue;
      m.set(d.category, [...(m.get(d.category) ?? []), d]);
    }
    return m;
  }, [registry, allowedKeys, values, gameKind]);
  const changedBy = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [c, defs] of byCat) out[c] = defs.filter((d) => p.origins[d.key] === p.editScope).length;
    return out;
  }, [byCat, p.origins, p.editScope]);
  const changedTotal = Object.values(changedBy).reduce((a, b) => a + b, 0);

  // Oddíly s alespoň jednou viditelnou kategorií; uvnitř oddílu pořadí z `SECTIONS` (osobní nastavení smí mít vlastní).
  const sections = useMemo(() => {
    const cats = [...byCat.keys()];
    const ids = [...SECTIONS.map((s) => s.id as string), 'other'];
    return ids
      .map((id) => {
        const inSection = cats.filter((c) => sectionOf(c) === id).sort((a, b) => categoryRank(a) - categoryRank(b));
        return { id, cats: p.categoryOrder ? orderCategories(inSection, p.categoryOrder) : inSection };
      })
      .filter((s) => s.cats.length > 0);
  }, [byCat, p.categoryOrder]);
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');
  const active = sections.find((s) => s.id === activeId) ?? sections[0];
  const allCats = useMemo(() => p.registry.categories(), [p.registry]);
  // Příbuzné skupiny (všechny „Turnaj: …“) mají stejný odstín, ostatní se střídají.
  const tone = (c: string) => {
    if (c.startsWith('tournament')) return TONES[TOURNAMENT_TONE]!;
    const others = allCats.filter((x) => !x.startsWith('tournament'));
    const free = TONES.filter((_, i) => i !== TOURNAMENT_TONE);
    return free[Math.max(0, others.indexOf(c)) % free.length]!;
  };

  // Fulltext: všechna slova dotazu se musí najít v názvu, nápovědě, klíči, kategorii nebo názvech možností.
  const q = fold(p.searchText ?? query);
  const words = q.split(/\s+/).filter(Boolean);
  const matches = (d: SettingDef) => {
    const hay = fold([t(labelKey(d.key)), t(helpKey(d.key)), d.key, t(categoryKey(d.category)), ...(d.type === 'enum' ? d.options.map((o) => t(optionKey(d.key, o))) : [])].join(' '));
    return words.every((w) => hay.includes(w));
  };
  const flat = Boolean(q) || onlyChanged;
  const found = flat
    ? sections
        .flatMap((s) => s.cats)
        .flatMap((c) => byCat.get(c) ?? [])
        .filter((d) => (!q || matches(d)) && (!onlyChanged || p.origins[d.key] === p.editScope))
    : [];

  // ---- prokliky mezi nastaveními ----
  const present = useMemo(() => new Set([...byCat.values()].flat().map((d) => d.key)), [byCat]);
  const [jump, setJump] = useState<{ key: string; n: number } | null>(null);
  /** Přejde na nastavení v tomto formuláři: přepne oddíl, rozbalí kartu i podskupinu, zruší hledání a po vykreslení na řádek dojede. */
  const goTo = useCallback(
    (key: string) => {
      const def = registry.get(key);
      if (!def) return;
      const c = def.category;
      const g = panelGroupOf(key, c);
      setQuery('');
      setOnlyChanged(false);
      setActiveId(sectionOf(c));
      setFolds([{ id: foldPrefix + c, open: true, def: false }, ...(g ? [{ id: `${foldPrefix}${c}/${g}`, open: true, def: false }] : [])]);
      setJump((j) => ({ key, n: (j?.n ?? 0) + 1 }));
    },
    [registry, foldPrefix],
  );
  // Po prokliku se na cílový řádek dojede, jakmile existuje (karta se mezitím rozbalí), a drží se v dohledu, i když se stránka ještě
  // skládá (karty nad formulářem si dotahují data). Jakmile uživatel začne posouvat sám, hlídání končí.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!jump) return;
    const bring = () => {
      const el = document.getElementById(`row-${jump.key}`);
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView?.({ block: 'center' });
    };
    bring();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(bring);
    watch?.observe(document.body);
    if (rootRef.current) watch?.observe(rootRef.current);
    const stop = () => watch?.disconnect();
    const events = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
    for (const e of events) window.addEventListener(e, stop, { passive: true });
    return () => {
      stop();
      for (const e of events) window.removeEventListener(e, stop);
    };
  }, [jump]);
  // Odkaz odjinud (?nastaveni=klíč) otevře formulář rovnou na daném nastavení.
  const wanted = queryParam(search, 'nastaveni');
  useEffect(() => {
    if (wanted && present.has(wanted)) goTo(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  // Skok vyžádaný zvenku formuláře (lišta neuložených změn): jen když nastavení v tomto formuláři je.
  useEffect(() => {
    const onJump = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (present.has(key)) goTo(key);
    };
    window.addEventListener(JUMP_EVENT, onJump);
    return () => window.removeEventListener(JUMP_EVENT, onJump);
  }, [present, goTo]);
  /** Kolik voleb se u tohoto nastavení ukáže až po zapnutí (nebo jiné volbě): závislá nastavení, která teď nejsou vidět. */
  const hiddenUnder = useMemo(() => hiddenDependents(registry, allowedKeys, present, gameKind), [registry, allowedKeys, present, gameKind]);
  const allow = { global: can(me, 'nastaveni.globalni'), templates: can(me, 'nastaveni.sablony.sprava') || can(me, 'nastaveni.globalni') };
  /** Proklik na cíl (nastavení nebo stránku) tak, jak ho má tento formulář ukázat; null = cíl není odsud dosažitelný. */
  const linkTo = (target: string): SettingLink | null => {
    if (isPageLink(target)) {
      const admin = target.startsWith('/admin');
      // Na stránky Správy se odkazuje jen ze Správy (hráč v osobním nastavení se tam nedostane).
      if (!(target in LINK_PAGES) || target === path || (admin && !path.startsWith('/admin'))) return null;
      return { to: target, label: admin ? `${t('nav.admin')} → ${t(LINK_PAGES[target]!)}` : t(LINK_PAGES[target]!) };
    }
    const def = registry.get(target);
    if (!def) return null;
    const label = t(labelKey(target));
    // Plochý výpis řízený zvenku (karta Rychlé, hledání na úvodní obrazovce, okno u stolu) nemá karty, na které by šlo
    // přejít: proklik tam vede na stránku nastavení, která cíl otevře ve správném tématu.
    const flatOutside = p.searchText !== undefined || (!!p.plainOrder && !p.plainFull);
    if (present.has(target) && !flatOutside) return { key: target, label };
    // Schované vypnutou závislostí: proklik vede na nastavení, které ho zapíná.
    const parent = def.dependsOn?.key;
    if (!flatOutside && parent && present.has(parent) && allowedKeys(def)) return { key: parent, label, title: t('settings.linkViaParent', { parent: t(labelKey(parent)) }) };
    const out = outsideLink(def, path, allow, { samePage: true });
    return out ? { to: out.to, label: `${out.place} → ${label}` } : null;
  };
  const linksOf = (key: string): SettingLink[] => settingLinks(registry, key).map(linkTo).filter((x): x is SettingLink => x !== null);

  const row = (d: SettingDef) => <Row key={d.key} def={d} {...p} rowClass={`border-l-4 ${tone(d.category).row}`} links={linksOf(d.key)} linkTo={linkTo} onGo={goTo} highlight={jump?.key === d.key} hiddenCount={hiddenUnder.get(d.key) ?? 0} editedAt={SETTING_EDITED_AT[d.key] ? linkTo(SETTING_EDITED_AT[d.key]!) : null} />;
  const setAll = (value: boolean) => {
    const keys = (active?.cats ?? []).flatMap((c) => [c, ...panelGroupIds(c).map((g) => `${c}/${g}`)]);
    setFolds(keys.map((k) => ({ id: foldPrefix + k, open: value, def: false })));
  };

  const category = (c: string) => {
    const defs = byCat.get(c) ?? [];
    const groups = panelGroupIds(c);
    const tn = tone(c);
    if (p.bare && groups.length > 0) {
      return groups.map((g) => {
        const inGroup = defs.filter((d) => panelGroupOf(d.key, c) === g);
        if (inGroup.length === 0) return null;
        const id = `${c}/${g}`;
        return (
          <Panel key={id} title={t(`settings.group.${g}`)} foldId={foldPrefix + id} count={inGroup.length} changed={inGroup.filter((d) => p.origins[d.key] === p.editScope).length}>
            {inGroup.map(row)}
          </Panel>
        );
      });
    }
    return (
      <Panel key={c} title={t(categoryKey(c))} foldId={foldPrefix + c} count={defs.length} changed={changedBy[c] ?? 0} dotClass={tn.dot} headClass={tn.head}>
        {groups.length === 0
          ? defs.map(row)
          : groups.map((g) => {
              const inGroup = defs.filter((d) => panelGroupOf(d.key, c) === g);
              if (inGroup.length === 0) return null;
              const id = `${c}/${g}`;
              return (
                <Panel key={g} level={2} title={t(`settings.group.${g}`)} foldId={foldPrefix + id} count={inGroup.length} changed={inGroup.filter((d) => p.origins[d.key] === p.editScope).length}>
                  {inGroup.map(row)}
                </Panel>
              );
            })}
      </Panel>
    );
  };

  if (p.plainOrder) {
    const defs = p.plainOrder.map((k) => registry.get(k)).filter((d): d is SettingDef => !!d && present.has(d.key));
    return <div ref={rootRef} className="flex flex-col gap-2">{p.plainFull ? defs.map(row) : defs.map((d) => <Row key={d.key} def={d} {...p} rowClass={`border-l-4 ${tone(d.category).row}`} links={linksOf(d.key)} linkTo={linkTo} onGo={goTo} compact />)}</div>;
  }
  if (p.searchText !== undefined) {
    return (
      <div ref={rootRef} className="flex flex-col gap-2">
        {found.map(row)}
        {found.length === 0 && <p className="text-muted">{t('settings.searchNone')}</p>}
      </div>
    );
  }
  if (p.bare) return <div ref={rootRef} className="flex flex-col gap-2">{sections.flatMap((x) => x.cats).map(category)}</div>;

  return (
    <div ref={rootRef} className="flex flex-col gap-4">
      <input className={field} type="search" placeholder={t('settings.search')} aria-label={t('settings.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" role="switch" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />
        {t('settings.onlyChanged', { n: changedTotal })}
      </label>
      {flat ? (
        <div className="flex flex-col gap-3 rounded-md border-2 border-line p-3">
          {found.map((d, i) => (
            <div key={d.key} className="flex flex-col gap-1">
              {(i === 0 || found[i - 1]!.category !== d.category) && (
                <h3 className={`mt-2 flex items-center gap-2 text-sm font-bold ${tone(d.category).head}`}>
                  <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${tone(d.category).dot}`} />
                  {t(categoryKey(d.category))}
                </h3>
              )}
              {row(d)}
            </div>
          ))}
          {found.length === 0 && <p className="text-muted">{q ? t('settings.searchNone') : t('settings.nothing')}</p>}
        </div>
      ) : (
        <div className="@container"><div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-start">
          <nav aria-label={t('settings.sections')} className="flex flex-wrap gap-2 @2xl:sticky @2xl:top-2 @2xl:w-56 @2xl:shrink-0 @2xl:flex-col @2xl:gap-1">
            {sections.map((s) => {
              const changed = s.cats.reduce((n, c) => n + (changedBy[c] ?? 0), 0);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={s.id === active?.id ? 'page' : undefined}
                  onClick={() => setActiveId(s.id)}
                  className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left ${s.id === active?.id ? 'border-primary bg-raised font-semibold text-text' : 'border-line bg-surface text-text'}`}
                >
                  {t(`settings.section.${s.id}`)}
                  {changed > 0 && <span className="rounded-full bg-accent px-1.5 text-xs text-on-act">{changed}</span>}
                </button>
              );
            })}
          </nav>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <button type="button" className="underline" onClick={() => setAll(true)}>{t('settings.expandAll')}</button>
              <button type="button" className="underline" onClick={() => setAll(false)}>{t('settings.collapseAll')}</button>
            </div>
            {active?.cats.map(category)}
            {!active && <p className="text-muted">{t('settings.nothing')}</p>}
          </div>
        </div>
        </div>
      )}
    </div>
  );
}

/** Řádek prokliků: tlačítka na nastavení v tomto formuláři a odkazy jinam. */
function LinkList({ links, onGo }: { links: SettingLink[]; onGo: (key: string) => void }) {
  return (
    <>
      {links.map((l) =>
        'key' in l ? (
          <button key={l.key + l.label} type="button" className="rounded-full border border-line bg-raised px-2 text-xs text-text underline" title={l.title} onClick={() => onGo(l.key)}>
            → {l.label}
          </button>
        ) : (
          <Link key={l.to} to={l.to} className="rounded-full border border-line bg-raised px-2 text-xs text-text underline" title={l.title}>
            ↗ {l.label}
          </Link>
        ),
      )}
    </>
  );
}

function Row({ def, values, origins, editScope, onChange, onReset, issues, pendingKeys, rowClass = '', links = [], linkTo, onGo, highlight = false, hiddenCount = 0, editedAt = null, compact = false }: Props & { def: SettingDef; rowClass?: string; /** Úsporný řádek (karta „Rychlé“): jen přepínač, název a nápověda, bez původu hodnoty. */ compact?: boolean; /** Kolik závislých voleb je teď schovaných (ukážou se po zapnutí nebo jiné volbě). */ hiddenCount?: number; /** Stránka, kde se nastavení upravuje pohodlně (pole je tu jen jako technický text). */ editedAt?: SettingLink | null; /** Prokliky na související nastavení a stránky (ukazují se v nápovědě). */ links?: SettingLink[]; linkTo?: (target: string) => SettingLink | null; onGo?: (key: string) => void; /** Sem právě vedl proklik: řádek je zvýrazněný. */ highlight?: boolean }) {
  const value = values[def.key] as SettingValue;
  const unsaved = pendingKeys?.includes(def.key) ?? false;
  const origin = origins[def.key] ?? 'default';
  const own = origin === editScope;
  const errs = issues.filter((i) => i.keys.includes(def.key));
  const id = `s-${def.key}`;
  // „Změněno“ = hodnotu nastavuje právě tato vrstva (globální nastavení, šablona, hra, stůl nebo osobní); jinak se dědí z nižší vrstvy nebo z vestavěné výchozí hodnoty.
  const changed = own;
  const when = WHEN[def.mutability] ?? WHEN.anytime!;
  const isBool = def.type === 'bool';
  // Popis a upozornění jsou sbalené na konci položky; rozbalí se klepnutím na „?“ a zapamatuje se to pro každý parametr zvlášť.
  const [helpOpen, setHelpOpen] = useFold(`napoveda|${def.key}`, false);
  const badge = (
    <span className={`ml-2 inline-flex items-center gap-1 rounded-full border px-2 text-xs ${when.cls}`}>
      <span aria-hidden="true">{when.icon}</span>
      {t(`settings.mutability.${def.mutability}`)}
    </span>
  );
  return (
    <div id={`row-${def.key}`} className={`kd-row rounded-md border ${def.dependsOn && !compact ? 'ml-4' : ''} ${changed && !compact ? 'border-accent bg-accent/10' : 'border-line bg-surface'} ${highlight ? 'ring-2 ring-primary' : ''} ${rowClass}`}>
      <div className="flex items-start gap-2">
        {isBool && <input id={id} type="checkbox" role="switch" className="mt-1" checked={Boolean(value)} onChange={(e) => onChange(def.key, e.target.checked)} />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="min-w-0">
            <label htmlFor={id} className="font-medium">
              {def.dependsOn && <span aria-hidden="true" className="mr-1 text-muted">↳</span>}
              {t(labelKey(def.key))}
              {changed && !compact && <span className="ml-2 rounded-sm bg-accent px-1 text-xs font-normal text-on-act">{t('settings.changed')}</span>}
            </label>
            {!helpOpen && !compact && (
              <span className={`ml-2 text-xs ${when.cls.split(' ')[1] ?? ''}`} title={t(`settings.mutability.${def.mutability}`)} aria-label={t(`settings.mutability.${def.mutability}`)}>
                {when.icon}
              </span>
            )}
            <button type="button" className="ml-2 rounded-full border border-line px-1.5 text-xs text-muted" aria-expanded={helpOpen} aria-label={t('settings.helpToggle')} title={links.length > 0 ? t('settings.hasLinks') : t('settings.helpToggle')} onClick={() => setHelpOpen(!helpOpen)}>
              ?{links.length > 0 && <span aria-hidden="true"> →</span>}
            </button>
            </span>
            {!compact && <span className={`shrink-0 text-sm ${own ? 'text-primary' : 'text-muted'}`}>
              {unsaved && <span className="mr-2 rounded-sm bg-warning px-1 text-xs text-on-primary">{t('settings.unsaved')}</span>}
              {t(`settings.origin.${origin}`)}
              {own && (
                <button className="ml-2 underline" onClick={() => onReset(def.key)}>
                  {t('settings.resetToInherited')}
                </button>
              )}
            </span>}
          </div>
        </div>
      </div>
      {!isBool && editedAt && onGo ? (
        // Technické pole (klíče oddělené čárkou, identifikátor): místo něj odkaz tam, kde se to nastavuje pohodlně; ruční úprava po rozbalení.
        <div className="mt-1 text-sm">
          <p className="flex flex-wrap items-center gap-1 text-muted">
            {t('settings.editedAt')} <LinkList links={[editedAt]} onGo={onGo} />
          </p>
          <details className="mt-1">
            <summary className="cursor-pointer text-xs text-muted">{t('settings.editManually')}</summary>
            <div className="mt-1">
              <Control def={def} id={id} value={value} onChange={(v) => onChange(def.key, v)} />
            </div>
          </details>
        </div>
      ) : (
        !isBool && (
          <div className="mt-1">
            <Control def={def} id={id} value={value} onChange={(v) => onChange(def.key, v)} />
            {buyInInCurrency(def.key, Number(value), values) && <p className="mt-1 text-sm text-muted">= {buyInInCurrency(def.key, Number(value), values)}</p>}
          </div>
        )
      )}
      {hiddenCount > 0 && <p className="mt-1 text-xs text-muted">↳ {t(isBool ? 'settings.hiddenByToggle' : 'settings.hiddenByChoice', { n: hiddenCount })}</p>}
      {helpOpen && (
        <div className="mt-1 border-t border-line pt-1 text-sm text-muted">
          <p>
            <AutoLink text={t(helpKey(def.key))} />
            {badge}
          </p>
          {links.length > 0 && onGo && (
            <p className="mt-1 flex flex-wrap items-center gap-1" aria-label={t('settings.links')}>
              <span className="text-xs">{t('settings.links')}:</span>
              <LinkList links={links} onGo={onGo} />
            </p>
          )}
        </div>
      )}
      {errs.map((e, i) => {
        // Chyba, která se týká i jiných nastavení, na ně rovnou odkazuje.
        const others = linkTo && onGo ? e.keys.filter((k) => k !== def.key).map(linkTo).filter((x): x is SettingLink => x !== null) : [];
        return (
          <p key={i} role="alert" className="mt-1 flex flex-wrap items-center gap-1 text-danger">
            {t(e.messageKey, e.params)}
            {others.length > 0 && onGo && <LinkList links={others} onGo={onGo} />}
          </p>
        );
      })}
    </div>
  );
}

function Control({
  def,
  id,
  value,
  onChange,
}: {
  def: SettingDef;
  id: string;
  value: SettingValue;
  onChange: (v: SettingValue) => void;
}) {
  const unit = 'unit' in def && def.unit ? t(`unit.${def.unit}`) : '';
  switch (def.type) {
    case 'int':
      return (
        <div className="flex items-center gap-3">
          {def.max - def.min <= 100000 && (
            <input
              aria-label="posuvník"
              type="range"
              className="flex-1"
              min={def.min}
              max={def.max}
              step={def.step ?? 1}
              value={Number(value)}
              onChange={(e) => onChange(Number(e.target.value))}
            />
          )}
          <NumInput id={id} className="w-28" min={def.min} max={def.max} step={def.step ?? 1} value={Number(value)} onChange={onChange} />
          {unit && <span className="text-muted">{unit}</span>}
        </div>
      );
    case 'bool':
      return (
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
      );
    case 'enum':
      return (
        <div role="radiogroup" className="flex flex-wrap gap-2">
          {def.options.map((o) => (
            <button
              key={o}
              role="radio"
              aria-checked={value === o}
              onClick={() => onChange(o)}
              className={`rounded-md border border-line px-3 py-1 ${
                value === o ? 'bg-primary text-on-primary' : 'bg-surface text-text'
              }`}
            >
              {t(optionKey(def.key, o))}
            </button>
          ))}
        </div>
      );
    case 'color':
      return <input id={id} type="color" value={String(value)} onChange={(e) => onChange(e.target.value)} />;
    case 'string':
      return (
        <input
          id={id}
          className={field}
          maxLength={def.maxLength}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

/** Přilepená lišta dole: počet neuložených změn, Uložit a Zahodit. Při odchodu ze stránky prohlížeč varuje. */
export function UnsavedBar({ count, disabled, onSave, onDiscard, problems = [] }: { count: number; disabled?: boolean; onSave: () => void; onDiscard: () => void; /** Proč nejde uložit: text chyby a nastavení, kterých se týká (klepnutím se na ně přejde). */ problems?: BlockingIssue[] }) {
  useEffect(() => {
    if (count === 0) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [count]);
  if (count === 0) return null;
  return (
    <div role="status" className="sticky bottom-2 z-30 flex flex-wrap items-center gap-2 rounded-md border border-warning bg-surface p-2 shadow-lg">
      <strong className="flex-1">{t('settings.unsavedCount', { n: count })}</strong>
      {problems.length > 0 && (
        <ul className="w-full text-sm text-danger" role="alert">
          {problems.map((p, i) => (
            <li key={i} className="flex flex-wrap items-center gap-1">
              {p.keys.map((k) => (
                <button key={k} type="button" className="underline" onClick={() => jumpToSetting(k)}>
                  {t(labelKey(k))}
                </button>
              ))}
              {p.keys.length > 0 && ':'} {p.text}
            </li>
          ))}
        </ul>
      )}
      <Button variant="primary" disabled={disabled} onClick={onSave}>
        {t('lobby.save')}
      </Button>
      <Button onClick={onDiscard}>{t('settings.discard')}</Button>
    </div>
  );
}

/** Chyba, která brání uložení: její text a nastavení, kterých se týká. */
export interface BlockingIssue {
  keys: string[];
  text: string;
}

/** Chyby, které brání uložení změněných klíčů (chyby jiných, nezměněných hodnot ukládání neblokují). */
export function blockingIssues(issues: ValidationIssue[], changedKeys: string[]): BlockingIssue[] {
  return issues.filter((i) => i.keys.length === 0 || i.keys.some((k) => changedKeys.includes(k))).map((i) => ({ keys: i.keys, text: t(i.messageKey, i.params) }));
}

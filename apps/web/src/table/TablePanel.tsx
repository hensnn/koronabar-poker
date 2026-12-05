import { useCallback, useEffect, useState } from 'react';
import type { TableInfo, TableView } from '@kb/game-core';
import { t } from '@kb/shared';
import { get } from '../api';
import { onSocket } from '../net';
import { useSession } from '../session';
import { saveUserSetting, useSettings } from '../settings';
import { Fold } from '../ui';
import { formatAmount } from './format';
import { useMobileLayout } from './mobile';
import { PLAN_OPTIONS, autoPrefKeys, cardPrefKeys, currentCallAmount, offeredPlans, planCallAmount, planFor, planTarget, setPlan, usePlan, type Plan } from './plan';
import { tournamentWaitLines, type TournamentInfo } from './InfoCard';
import { CLOCK_ROWS, clockRowsOn, elapsedMs, hms, wallTime } from './clock-rows';

interface Clock {
  paused: boolean;
  onBreak: boolean;
  levelNumber: number;
  level: { smallBlind: number; bigBlind: number; ante: number } | null;
  nextLevel: { smallBlind: number; bigBlind: number; ante: number } | null;
  clockKind: 'level' | 'break' | null;
  clockMs: number | null;
  /** Nejbližší plánovaná přestávka (po kterém levelu, za jak dlouho, jak dlouhá). */
  nextBreak?: { afterLevel: number; levelsLeft: number; inMs: number | null; handsLeft: number | null; minutes: number } | null;
  alive: number;
  players: number;
  name?: string;
  standings?: { userId: string; place: number; status: string }[];
  /** Kdy turnaj začal a skončil a čas serveru v okamžiku odpovědi (pro celkový čas hry). */
  startedAt?: number | null;
  finishedAt?: number | null;
  serverTime?: number;
}

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const blinds = (l: { smallBlind: number; bigBlind: number; ante: number } | null) => (l ? `${l.smallBlind}/${l.bigBlind}${l.ante ? ` (${l.ante})` : ''}` : '-');

/**
 * Pruh nad stolem, který říká, že hraju turnaj: název, na co se právě čeká (přestávka, pauza, rebuy), kolik hráčů zbývá a moje místo. Level, blindy a čas jsou v hodinách turnaje.
 * Totéž se píše do titulku záložky. Je vidět i při vypnutých panelech.
 */
export function TournamentBanner({ tournamentId, handRunning = false }: { tournamentId: string; /** U stolu právě běží handa (pauza turnaje začne až po jejím dohrání). */ handRunning?: boolean }) {
  const { me } = useSession();
  const settings = useSettings();
  const [c, setC] = useState<(Clock & { fetchedAt: number }) | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(() => {
    get<Clock>(`/api/tournaments/${tournamentId}`)
      .then((v) => setC({ ...v, fetchedAt: Date.now() }))
      .catch(() => undefined);
  }, [tournamentId]);
  useEffect(() => {
    load();
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    const poll = window.setInterval(load, 30_000);
    const off = onSocket<{ id: string }>('tournament:changed', (m) => m.id === tournamentId && load());
    return () => {
      window.clearInterval(id);
      window.clearInterval(poll);
      off();
    };
  }, [load, tournamentId]);
  const name = c?.name;
  const alive = c?.alive;
  const total = c?.players;
  useEffect(() => {
    if (!name) return;
    const before = document.title;
    document.title = `🏆 ${name} · ${alive}/${total}`;
    return () => {
      document.title = before;
    };
  }, [name, alive, total]);
  // Než dorazí údaje turnaje, drží pruh své místo (jinak by stůl po načtení poskočil dolů).
  if (!c) return <div className="kd-tbanner flex rounded-md px-3 py-1 text-sm border border-accent bg-accent/10" aria-hidden="true">{'\u00a0'}</div>;
  const place = c.standings?.find((p) => p.userId === me?.user.id)?.place;
  const waits = settings.values['ui.tournamentWaitBanner'] !== false ? tournamentWaitLines(c as unknown as TournamentInfo, me?.user.id, now - c.fetchedAt, handRunning) : [];
  return (
    // Na telefonu je pruh vždy jednořádkový (viz styl `kd-tbanner`): hlášení o čekání nahradí název turnaje a dlouhý text se
    // ořízne, takže stůl pod ním při přestávce, pauze ani rozhodování o rebuy neposkočí.
    <div role="status" className="kd-tbanner flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md px-3 py-1 text-sm border border-accent bg-accent/10" data-waiting={waits.length > 0 ? '' : undefined}>
      <span aria-hidden="true">🏆</span>
      <strong className="kd-tbanner-name truncate">{c.name}</strong>
      {waits.map((l, i) => (
        <span key={i} className="kd-tbanner-wait font-semibold text-warning" title={l}>
          ⏳ {l}
        </span>
      ))}
      <span className="kd-tbanner-fixed ml-auto text-muted">{t('table.tbanner.players', { alive: c.alive, total: c.players })}</span>
      {place !== undefined && <span className="kd-tbanner-fixed">{t('table.tbanner.place', { n: place })}</span>}
    </div>
  );
}

/** Hodiny turnaje: level, blindy, zbývající čas; data z turnaje, odpočet lokálně. */
export function ClockWidget({ tournamentId, timeBank }: { tournamentId: string; /** Moje zbývající rezerva času v sekundách; undefined = nesedím nebo se rezerva nepoužívá. */ timeBank?: number }) {
  const [c, setC] = useState<(Clock & { fetchedAt: number }) | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(() => {
    get<Clock>(`/api/tournaments/${tournamentId}`)
      .then((v) => setC({ ...v, fetchedAt: Date.now() }))
      .catch(() => undefined);
  }, [tournamentId]);
  useEffect(() => {
    load();
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    const off = onSocket<{ id: string }>('tournament:changed', (m) => m.id === tournamentId && load());
    return () => {
      window.clearInterval(id);
      off();
    };
  }, [load, tournamentId]);
  const rows = clockRowsOn(useSettings().values);
  if (!c) return <p className="text-muted">{t('app.loading')}</p>;
  const remaining = c.clockMs !== null ? (c.paused ? c.clockMs : c.clockMs - (now - c.fetchedAt)) : null;
  const elapsed = elapsedMs(c.startedAt, c.finishedAt, (c.serverTime ?? c.fetchedAt) + (now - c.fetchedAt));
  return (
    <div className="flex flex-col gap-1">
      {(rows.wallTime || (rows.elapsed && elapsed !== null)) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          {rows.wallTime && (
            <span title={t('table.clock.wallTime')}>
              <span aria-hidden>🕒 </span>
              <span className="sr-only">{t('table.clock.wallTime')}: </span>
              <span className="font-mono font-semibold">{wallTime(now)}</span>
            </span>
          )}
          {rows.elapsed && elapsed !== null && (
            <span title={t('table.clock.elapsedHelp')}>
              <span className="text-muted">{t('table.clock.elapsed')}: </span>
              <span className="font-mono font-semibold">{hms(elapsed)}</span>
            </span>
          )}
        </div>
      )}
      {c.onBreak && (
        <div role="status" className="rounded-md bg-warning px-2 py-1 text-center text-lg font-bold text-on-act">
          ☕ {t('tournament.breakBanner')}
        </div>
      )}
      <div className="flex items-baseline justify-between">
        <span className={c.onBreak ? 'text-muted' : ''}>{t(c.onBreak ? 'tournament.lastLevel' : 'tournament.level', { n: c.levelNumber })}</span>
        {remaining !== null && (
          <span className="font-mono text-2xl font-bold" role="timer">
            {mmss(remaining)}
          </span>
        )}
      </div>
      {rows.blinds && <div className={`font-mono text-lg ${c.onBreak ? 'text-muted' : ''}`}>{blinds(c.level)}</div>}
      {c.paused && <span className="text-muted">{t('tournament.paused')}</span>}
      {rows.nextBreak && c.nextBreak && !c.onBreak && (
        <div role="status" className={`rounded-md border-2 border-warning px-2 py-1 text-sm font-semibold ${c.nextBreak.levelsLeft <= 1 ? 'bg-warning text-on-act' : 'bg-raised'}`}>
          {c.nextBreak.inMs !== null
            ? t('tournament.nextBreak.time', {
                in: mmss(c.paused ? c.nextBreak.inMs : c.nextBreak.inMs - (now - c.fetchedAt)),
                min: c.nextBreak.minutes,
              })
            : t('tournament.nextBreak.hands', { hands: c.nextBreak.handsLeft ?? 0, min: c.nextBreak.minutes })}
        </div>
      )}
      {(rows.nextLevel || c.onBreak) && c.nextLevel && (
        <div className={c.onBreak ? 'rounded-md border border-warning px-2 py-1 text-base font-semibold' : 'text-xs text-muted'}>
          {t('tournament.nextLevelN', { n: c.levelNumber + 1 })}: <span className="font-mono">{blinds(c.nextLevel)}</span>
        </div>
      )}
      {rows.players && (
        <div className="text-xs text-muted" title={t('table.clock.playersHelp')}>
          {c.alive}/{c.players}
        </div>
      )}
      {rows.timeBank && timeBank !== undefined && (
        <div className="text-sm" title={t('table.widget.timeBankHelp')}>
          ⏱ {t('table.widget.timeBank')}: <span className="font-mono font-semibold">{mmss(timeBank * 1000)}</span>
        </div>
      )}
      <ClockRowPrefs />
    </div>
  );
}

/** Co má widget Hodiny turnaje ukazovat: přepínače jednotlivých údajů (osobní nastavení, platí u všech stolů). */
export function ClockRowPrefs() {
  const values = useSettings().values;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted" title={t('table.clock.prefsHelp')}>
        ⚙ {t('table.clock.prefs')}
      </summary>
      <div className="mt-1 flex flex-col gap-1">
        {CLOCK_ROWS.map((r) => (
          <label key={r.id} className="flex items-center gap-2">
            <input type="checkbox" role="switch" checked={values[r.setting] !== false} onChange={(e) => void saveUserSetting(r.setting, e.target.checked).catch(() => undefined)} />
            <span>{t(`settings.${r.setting}.label`)}</span>
          </label>
        ))}
      </div>
    </details>
  );
}

/** Čas na hodinách zařízení pro widget stolu u cash hry (v turnaji ho ukazují hodiny turnaje); řídí ho stejné nastavení. */
export function WallClockRow() {
  const on = useSettings().values['ui.clockShowWallTime'] !== false;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [on]);
  if (!on) return null;
  return (
    <>
      <dt className="text-muted">{t('table.clock.wallTime')}</dt>
      <dd className="font-mono">{wallTime(now)}</dd>
    </>
  );
}

/** Plánovaný tah: zvolí se dopředu, provede se automaticky na tahu. */
export function PlanBar({ view, tableId, inBb, onStraddle }: { view: TableView; tableId: string; inBb: boolean; /** Přepnutí dobrovolného straddle (jen u stolu s dobrovolným straddle). */ onStraddle?: (want: boolean) => void }) {
  const plan = planFor(usePlan(), tableId);
  const values = useSettings().values;
  // Plánovat jde jen v rozehrané handě, ve které ještě přijdu na tah (jinak null): do další handy se plán nepřenáší.
  const target = planTarget(view);
  const callNow = target === null ? 0 : planCallAmount(view);
  const on = (p: Plan) => values[PLAN_OPTIONS.find((o) => o.plan === p)!.setting] !== false;
  // Nabízí se jen tahy, které půjdou provést (viz offeredPlans); už zvolený plán zůstává vidět, aby šel zrušit.
  const offered = offeredPlans(view);
  // Stejná mřížka a barvy jako akční tlačítka (Fold | Check/Call | Bet/Raise | All-in): plánovaný tah leží přesně tam, kde bude potom akční tlačítko,
  // takže klik na „Check“ nikdy nedopadne na jiné akční tlačítko, když přijde hráč na tah.
  // Tah, který se zrovna nenabízí, je jen neviditelný a své místo si drží: ostatní tlačítka se nepohnou, takže klik mířený na „Check“
  // nedopadne na „Call“, když soupeř právě vsadil.
  const cell = (plans: { plan: Plan; tone: string }[]) => (
    <div className="flex gap-1">
      {plans.filter((x) => on(x.plan)).map(({ plan: p, tone }) => (
        <button
          key={p}
          className={`tk-act tk-plan-btn px-1 ${tone} h-13 min-w-0 flex-1 text-xs font-semibold leading-tight ${plan === p ? 'ring-2 ring-text ring-offset-2 ring-offset-surface' : 'opacity-50'} ${offered.includes(p) || plan === p ? '' : 'invisible'}`}
          aria-pressed={plan === p}
          onClick={() => setPlan(plan === p ? null : p, { tableId, handId: target, callAmount: currentCallAmount(view), street: view.street })}
        >
          {t(`table.plan.${p}`)}
          {/* Call ukazuje, kolik se teď dorovná (stejně jako akční tlačítko); po navýšení se plán zruší */}
          {p === 'call' && callNow > 0 ? ` ${formatAmount(callNow, view.info, inBb)}` : ''}
        </button>
      ))}
    </div>
  );
  return (
    <div className="tk-planbar grid w-full grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={t('table.widget.plan')} title={t('table.plan.help')}>
      {cell([{ plan: 'fold', tone: 'tk-act-fold' }, { plan: 'checkFold', tone: 'tk-act-fold' }])}
      {cell([{ plan: 'check', tone: 'tk-act-check' }, { plan: 'call', tone: 'tk-act-call' }])}
      {/* místo tlačítka Bet/Raise: plán na zvýšení nelze, ale pozice zůstává; dobrovolný straddle je tady */}
      <div className="flex min-w-0 flex-col items-center justify-center gap-0.5">
        {view.info.straddle === 'optional' && onStraddle && (
          <label className="flex items-center gap-1 text-xs" title={t('table.straddleTip')}>
            <input type="checkbox" role="switch" aria-label={t('table.straddle')} checked={view.myStraddle} onChange={(e) => onStraddle(e.target.checked)} />
            <span className={view.myStraddle ? 'font-semibold text-accent' : ''}>{t('table.straddle')}</span>
          </label>
        )}
      </div>
      {cell([{ plan: 'allIn', tone: 'tk-act-allin' }])}
    </div>
  );
}

/** Předvolby odpovědí na turnajové dotazy; odpověď po odpočtu pošle server (viz TournamentManager.scheduleAuto). */
const AUTO_ROWS = [
  { key: 'ui.autoRebuy', label: 'table.plan.rebuy', tip: 'table.plan.autoRebuyTip' },
  { key: 'ui.autoReenter', label: 'table.plan.reenter', tip: 'table.plan.autoReenterTip' },
  { key: 'ui.autoAddon', label: 'table.plan.addon', tip: 'table.plan.autoAddonTip' },
] as const;

/**
 * Jeden sbalitelný oddíl předvoleb. Na počítači zůstává prostý rozbalovací prvek; na telefonu je to stejná sbalitelná karta jako
 * „Zobrazení na telefonu“ (pamatuje si, jak sis ji nechal) a s většími ovládacími prvky.
 */
function PrefSection({ id, title, help, mobile, expanded = false, children }: { id: string; title: string; help: string; mobile: boolean; /** Oddíl je rovnou rozbalený pod svým nadpisem (rozbalené předvolby ve widgetu „O hře“). */ expanded?: boolean; children: React.ReactNode }) {
  if (expanded)
    return (
      <section className={mobile ? 'text-sm' : 'text-xs'}>
        <h4 className="font-semibold text-muted" title={help}>
          {title}
        </h4>
        {children}
      </section>
    );
  if (mobile)
    return (
      <Fold small title={title} foldId={`stul|predvolby-${id}`} className="w-full basis-full text-sm">
        <div title={help}>{children}</div>
      </Fold>
    );
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted" title={help}>
        {title}
      </summary>
      {children}
    </details>
  );
}

/**
 * Nový hráč u cash stolu: sám si volí, zda počká na big blind (zdarma), nebo zaplatí dead blind a hraje hned od další handy.
 * Ukáže se jen u cash stolu, který volbu dovoluje; výchozí je pravidlo stolu. Rozhoduje server (volba platí od další handy).
 */
export function NewPlayerChoice({ view, onChange }: { view: TableView; onChange: (rule: 'waitForBb' | 'postDeadBlind') => void }) {
  const info = view.info;
  const mobile = useMobileLayout();
  if (!info.newPlayerChoice || info.tournament || !view.myNewPlayerRule) return null;
  const amount = formatAmount(info.deadBlind ?? 0, info, false);
  return (
    <label className={`flex items-center gap-1 ${mobile ? 'text-sm' : 'text-xs'}`} title={t('table.newPlayer.tip')}>
      <span className="text-muted">{t('table.newPlayer')}</span>
      <select
        className={mobile ? 'rounded-md border border-line bg-surface px-1 py-1 text-sm' : 'rounded-md border border-line bg-surface px-0.5 py-0 text-xs'}
        aria-label={t('table.newPlayer')}
        value={view.myNewPlayerRule}
        onChange={(e) => onChange(e.target.value === 'postDeadBlind' ? 'postDeadBlind' : 'waitForBb')}
      >
        <option value="waitForBb">{t('table.newPlayer.waitForBb')}</option>
        <option value="postDeadBlind">{t('table.newPlayer.postDeadBlind', { amount })}</option>
      </select>
    </label>
  );
}

/** Co dělat s kartami: Win = výherní bez showdownu, Lose = poražené na showdownu. Osobní nastavení, platí u všech stolů. */
export function ShowdownPrefs({ info, tour, expanded = false }: { info: TableInfo; tour: TournamentInfo | null; /** Všechny oddíly rovnou rozbalené (widget „O hře“ po klepnutí na ozubené kolo). */ expanded?: boolean }) {
  const settings = useSettings();
  const mobile = useMobileLayout();
  // Na telefonu větší výběry a řádky pod sebou; na počítači beze změny.
  const sel = mobile ? 'rounded-md border border-line bg-surface px-1 py-1 text-sm' : 'rounded-md border border-line bg-surface px-0.5 py-0 text-xs';
  const rowCls = mobile ? 'flex items-center justify-between gap-2 text-sm' : 'flex items-center gap-1 text-xs';
  const allRows: { key: string; label: string; title: string; options: [string, string][]; def: string }[] = [
    { key: 'ui.showdownWinning', label: t('table.plan.win'), title: t('table.plan.showWinning'), options: [['never', 'muck'], ['ask', 'ask'], ['always', 'show']], def: 'never' },
    { key: 'ui.runItResponse', label: t('table.plan.runIt'), title: t('table.plan.showRunIt'), options: [['ask', 'ask'], ['never', 'never'], ['always', 'always']], def: 'ask' },
    { key: 'ui.showdownLosing', label: t('table.plan.lose'), title: t('table.plan.showLosing'), options: [['show', 'show'], ['ask', 'ask'], ['muck', 'muck']], def: 'show' },
  ];
  // Nabízí se jen to, co u tohoto stolu (turnaje) vůbec funguje; vypnuté funkce se neukazují.
  const cardKeys = cardPrefKeys(info);
  const rows = allRows.filter((r) => cardKeys.includes(r.key));
  const autoKeys = autoPrefKeys(info, tour);
  const autoRows = AUTO_ROWS.filter((r) => autoKeys.includes(r.key));
  return (
    <>
      <PrefSection id="plan" title={t('table.plan.show')} help={t('table.plan.showHelp')} mobile={mobile} expanded={expanded}>
        <div className={mobile ? 'flex flex-col gap-2 pt-1' : 'mt-1 flex flex-wrap gap-x-3 gap-y-1'}>
          {PLAN_OPTIONS.map((o) => (
            <label key={o.setting} className={mobile ? 'flex items-center gap-2' : 'flex items-center gap-1'} title={t(`settings.${o.setting}.help`)}>
              <input type="checkbox" role="switch" checked={settings.values[o.setting] !== false} onChange={(e) => void saveUserSetting(o.setting, e.target.checked, true).catch(() => undefined)} />
              {t(`table.plan.${o.plan}`)}
            </label>
          ))}
        </div>
      </PrefSection>
      {autoRows.length > 0 && (
      <PrefSection id="auto" title={t('table.plan.auto')} help={t('table.plan.autoHelp')} mobile={mobile} expanded={expanded}>
        <div className={mobile ? 'flex flex-col gap-2 pt-1' : 'mt-1 flex flex-col gap-1'}>
          {autoRows.map((r) => (
            <label key={r.key} className={rowCls} title={t(r.tip)}>
              <span className="text-muted">{t(r.label)}</span>
              <select className={sel} value={String(settings.values[r.key] ?? 'ask')} onChange={(e) => void saveUserSetting(r.key, e.target.value).catch(() => undefined)}>
                {['ask', 'never', 'always'].map((value) => (
                  <option key={value} value={value}>
                    {t(`table.plan.opt.${value}`)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </PrefSection>
      )}
      {rows.length > 0 && (
      <PrefSection id="cards" title={t('table.plan.cards')} help={t('table.plan.cardsHelp')} mobile={mobile} expanded={expanded}>
        <div className={mobile ? 'flex flex-col gap-2 pt-1' : 'mt-1 flex flex-col gap-1'}>
          {rows.map((r) => (
            <label key={r.key} className={rowCls} title={r.title}>
              <span className="text-muted">{r.label}</span>
              <select className={sel} value={String(settings.values[r.key] ?? r.def)} onChange={(e) => void saveUserSetting(r.key, e.target.value).catch(() => undefined)}>
                {r.options.map(([value, word]) => (
                  <option key={value} value={value}>
                    {t(`table.plan.opt.${word}`)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </PrefSection>
      )}
    </>
  );
}


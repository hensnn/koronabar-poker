import { useCallback, useEffect, useMemo, useState } from 'react';
import { t } from '@kb/shared';
import { PlayerDot, PlayerDotById, usePlayerColors } from '../player-color';
import { del, errorText, get, patch, post } from '../api';
import { can, useSession } from '../session';
import { CardView } from '../table/CardView';
import { fmtDate, HandReplayBody, signed, tone, type HandDetail } from './hand-replay';
import { ShareHandButton } from './hand-share';
import { Badge, Button, Card, DataTable, Modal, Notice, Select, Spinner, Tabs, Td, TextInput } from '../ui';
import { CategoriesView } from './stats-categories';
import { YearView } from './stats-year';
import { saveUserSetting, useSettings } from '../settings';
import { useLocation } from '../router';
import { ProgressPage } from './progress';
import { useFeatures } from '../features';
import { BarChart, LineChart, MultiLineChart, type Pt, type Series } from './charts';
import { StatsAssistant } from './stats-assistant';

interface Season {
  id: string;
  name: string;
  startsAt: number;
  endsAt: number | null;
}
interface PlayerStats {
  hands: number;
  vpip: number;
  pfr: number;
  threeBet: number;
  wtsd: number;
  wsd: number;
  aggressionFactor: number | null;
  cashNet: number;
  biggestPot: number;
  bestHand: { key: string } | null;
  tournaments: { games: number; wins: number; itm: number; avgPlace: number | null; net: number; bounty: number; rebuys: number; side?: number };
}
interface LeaderRow {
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
interface HandRow {
  id: string;
  playedAt: number;
  kind: string;
  handNumber: number;
  board: string[];
  hole: [string, string] | null;
  net: number;
  pot: number;
  chipsPerUnit: number;
  blinds: { sb: number; bb: number; ante: number };
  showdown: boolean;
  runs?: number;
}


function SeasonSelect({ value, onChange, seasons }: { value: string; onChange: (v: string) => void; seasons: Season[] }) {
  return (
    <Select label={t('stats.season')} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="all">{t('stats.seasonAll')}</option>
      <option value="current">{t('stats.seasonCurrent')}</option>
      {seasons.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </Select>
  );
}

interface Timeline {
  balance: Pt[];
  earnings: Pt[];
  tournaments: { at: number; name: string; net: number; place: number; field: number; cumulative: number }[];
  cash: { day: number; net: number; hands: number; cumulative: number }[];
  xp: Pt[];
  rating: { tournament: Pt[]; cash: Pt[]; visible: boolean };
  activity: { day: number; hands: number }[];
}

const RANGES = [
  { id: '30', days: 30 },
  { id: '90', days: 90 },
  { id: '365', days: 365 },
  { id: 'all', days: 0 },
] as const;

type Kind = 'all' | 'cash' | 'tournament';
const KINDS: Kind[] = ['all', 'cash', 'tournament'];
const kindOf = (raw: unknown): Kind => (KINDS as unknown[]).includes(raw) ? (raw as Kind) : 'all';

/** Přepínač „Vše / Cash game / Turnaje“: cash a turnaje se dají ve Statistikách zobrazit zvlášť. */
function KindSwitch({ value, onChange }: { value: Kind; onChange: (k: Kind) => void }) {
  return (
    <div role="tablist" aria-label={t('stats.kind')} className="flex flex-wrap items-center gap-1">
      <span className="text-sm text-muted">{t('stats.kind')}:</span>
      {KINDS.map((k) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={`rounded-md border border-line px-2 py-0.5 text-sm ${value === k ? 'bg-primary text-on-primary' : 'bg-surface'}`}>
          {t(`stats.kind.${k}`)}
        </button>
      ))}
    </div>
  );
}

const cumulate = (rows: { at: number; v: number }[]): Pt[] => {
  let c = 0;
  return rows.map((r) => [r.at, (c += r.v)] as Pt);
};

/** Jak se mi daří: zůstatek, výsledky turnajů a cash, XP, rating a aktivita v čase (za zvolené období). */
function Progress({ kind }: { kind: Kind }) {
  const showCash = kind !== 'tournament';
  const showTour = kind !== 'cash';
  const features = useFeatures();
  const { me } = useSession();
  const myColor = usePlayerColors()[me?.user.id ?? ''];
  const [tl, setTl] = useState<Timeline | null>(null);
  const [range, setRange] = useState<(typeof RANGES)[number]['id']>('90');
  const [error, setError] = useState('');
  useEffect(() => {
    get<Timeline>('/api/stats/timeline')
      .then(setTl)
      .catch((e) => setError(errorText(e)));
  }, []);
  const since = useMemo(() => {
    const r = RANGES.find((x) => x.id === range)!;
    return r.days > 0 ? Date.now() - r.days * 86_400_000 : 0;
  }, [range]);
  if (error) return <Notice kind="error">{error}</Notice>;
  if (!tl) return <Spinner label={t('app.loading')} />;
  const within = <T,>(rows: T[], at: (r: T) => number): T[] => rows.filter((r) => at(r) >= since);
  const balance = within(tl.balance, (p) => p[0]);
  const bEnd = balance[balance.length - 1]?.[1] ?? tl.balance[tl.balance.length - 1]?.[1] ?? 0;
  const tours = within(tl.tournaments, (x) => x.at);
  const earn = within(tl.earnings, (p) => p[0]);
  const earnTotal = earn.reduce((n, p) => n + p[1], 0);
  const earnCum = cumulate(earn.map((p) => ({ at: p[0], v: p[1] })));
  const tourNet = tours.reduce((n, x) => n + x.net, 0);
  const tourCum = cumulate(tours.map((x) => ({ at: x.at, v: x.net })));
  const cash = within(tl.cash, (x) => x.day);
  const cashNet = cash.reduce((n, x) => n + x.net, 0);
  const cashCum = cumulate(cash.map((x) => ({ at: x.day, v: x.net })));
  const xp = within(tl.xp, (p) => p[0]);
  const days = within(tl.activity, (x) => x.day);
  // all hands (cash and tournaments) for the whole view, only cash hands for the cash view
  const hands = kind === 'cash' ? cash.reduce((n, x) => n + x.hands, 0) : days.reduce((n, x) => n + x.hands, 0);
  const best = tours.length ? tours.reduce((m, x) => (x.net > m.net ? x : m)) : null;
  const card = (label: string, value: string, tn?: 'success' | 'danger' | 'muted') => (
    <div className="rounded-md border border-line bg-surface p-2">
      <div className="text-xs text-muted">{label}</div>
      <div className={`font-mono text-lg ${tn === 'success' ? 'text-success' : tn === 'danger' ? 'text-danger' : ''}`}>{value}</div>
    </div>
  );
  const empty = tl.balance.length === 0 && tl.tournaments.length === 0 && tl.cash.length === 0;
  return (
    <section className="flex flex-col gap-3" aria-label={t('charts.title')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-lg font-bold">{t('charts.title')}</h2>
        <div role="tablist" className="flex gap-1">
          {RANGES.map((r) => (
            <button key={r.id} role="tab" aria-selected={range === r.id} onClick={() => setRange(r.id)} className={`rounded-md border border-line px-2 py-0.5 text-sm ${range === r.id ? 'bg-primary text-on-primary' : 'bg-surface'}`}>
              {t(`charts.range.${r.id}`)}
            </button>
          ))}
        </div>
      </div>
      {empty && <Notice>{t('charts.empty')}</Notice>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kind === 'all' && card(t('charts.earnTotal'), signed(earnTotal), tone(earnTotal))}
        {showTour && card(t('charts.tourNet'), signed(tourNet), tone(tourNet))}
        {showCash && card(t('charts.cashNet'), signed(cashNet), tone(cashNet))}
        {kind === 'all' && card(t('charts.balanceNow'), String(bEnd))}
        {showTour && card(t('charts.tourPlayed'), String(tours.filter((x) => x.place > 0).length))}
        {showCash && card(t('charts.handsPlayed'), String(hands))}
        {showTour && card(t('charts.bestTour'), best ? `${signed(best.net)}${best.place > 0 ? ` (${best.place}./${best.field})` : ''}` : '–', best ? tone(best.net) : 'muted')}
        {kind === 'all' && features.xp && card(t('charts.xpGained'), signed((xp[xp.length - 1]?.[1] ?? 0) - (xp[0]?.[1] ?? 0)))}
      </div>
      {kind === 'all' && (
        <>
          <Card title={t('charts.earn')}>
            <LineChart color={myColor} points={earnCum} label={t('charts.earnHelp')} className="text-success" signed />
          </Card>
          <Card title={t('charts.balance')}>
            <LineChart color={myColor} points={balance} label={t('charts.balanceHelp')} />
            <p className="text-xs text-muted">{t('charts.balanceNote')}</p>
          </Card>
        </>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {showTour && (
          <Card title={t('charts.tourProfit')}>
            <LineChart color={myColor} points={tourCum} label={t('charts.tourProfitHelp')} className="text-success" signed />
            <BarChart bars={tours.map((x) => ({ x: x.at, v: x.net, tip: `${x.name}: ${signed(x.net)}${x.place > 0 ? ` (${x.place}./${x.field})` : ''}` }))} label={t('charts.perTournament')} />
          </Card>
        )}
        {showCash && (
          <Card title={t('charts.cashProfit')}>
            <LineChart color={myColor} points={cashCum} label={t('charts.cashProfitHelp')} className="text-accent" signed />
            <BarChart bars={cash.map((x) => ({ x: x.day, v: x.net, tip: `${new Date(x.day).toLocaleDateString('cs-CZ')}: ${signed(x.net)} (${x.hands} ${t('charts.hands')})` }))} label={t('charts.perDay')} />
          </Card>
        )}
        {kind === 'all' && features.xp && (
          <Card title={t('charts.xp')}>
            <LineChart color={myColor} points={xp} label={t('charts.xpHelp')} className="text-secondary" />
          </Card>
        )}
        {((features.ratingTournament && showTour) || (features.ratingCash && showCash)) && (
        <Card title={t('charts.rating')}>
          {tl.rating.visible ? (
            <div className="flex flex-col gap-2">
              {features.ratingTournament && showTour && <LineChart color={myColor} points={within(tl.rating.tournament, (p) => p[0])} label={t('charts.ratingTournament')} className="text-primary" />}
              {features.ratingCash && showCash && <LineChart color={myColor} points={within(tl.rating.cash, (p) => p[0])} label={t('charts.ratingCash')} className="text-accent" />}
            </div>
          ) : (
            <p className="text-sm text-muted">{t('charts.ratingHidden')}</p>
          )}
        </Card>
        )}
      </div>
      {showCash && (
        <Card title={t('charts.activity')}>
          <BarChart bars={(kind === 'cash' ? cash : days).map((x) => ({ x: x.day, v: x.hands, tip: `${new Date(x.day).toLocaleDateString('cs-CZ')}: ${x.hands} ${t('charts.hands')}` }))} label={t('charts.activityHelp')} />
        </Card>
      )}
      <p className="text-xs text-muted">{t('charts.note')}</p>
    </section>
  );
}

function StatsView({ userId, season, kind = 'all' }: { userId: string; season: string; kind?: Kind }) {
  const [s, setS] = useState<PlayerStats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setS(null);
    get<PlayerStats>(`/api/stats/player/${userId}?season=${encodeURIComponent(season)}`)
      .then(setS)
      .catch((e) => setError(errorText(e)));
  }, [userId, season]);
  if (error) return <Notice kind="error">{error}</Notice>;
  if (!s) return <Spinner label={t('app.loading')} />;
  const cell = (label: string, value: string | number, help?: string) => (
    <div className="rounded-md border border-line bg-surface p-2" title={help}>
      <div className="text-xs text-muted">{label}</div>
      <div className="font-mono text-lg">{value}</div>
    </div>
  );
  return (
    <div className="flex flex-col gap-3">
      {(kind === 'all' ? s.hands === 0 && s.tournaments.games === 0 : kind === 'cash' ? s.hands === 0 : s.tournaments.games === 0) && <Notice>{t(kind === 'all' ? 'stats.empty' : 'stats.kindEmpty')}</Notice>}
      {kind !== 'tournament' && (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cell(t('stats.hands'), s.hands)}
        {cell('VPIP', `${s.vpip} %`, t('stats.help.vpip'))}
        {cell('PFR', `${s.pfr} %`, t('stats.help.pfr'))}
        {cell('3-bet', `${s.threeBet} %`, t('stats.help.threeBet'))}
        {cell('WTSD', `${s.wtsd} %`, t('stats.help.wtsd'))}
        {cell('W$SD', `${s.wsd} %`, t('stats.help.wsd'))}
        {cell(t('stats.aggression'), s.aggressionFactor ?? '–', t('stats.help.aggression'))}
        {cell(t('stats.biggestPot'), s.biggestPot)}
        {cell(t('stats.cashNet'), signed(s.cashNet))}
        {cell(t('stats.bestHand'), s.bestHand ? t(`stats.${s.bestHand.key}` as never) : '–')}
      </div>
      )}
      {kind !== 'cash' && (
      <Card title={t('stats.tournaments')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {cell(t('stats.games'), s.tournaments.games)}
          {cell(t('stats.wins'), s.tournaments.wins)}
          {cell(t('stats.itm'), s.tournaments.games > 0 ? `${Math.round((s.tournaments.itm / s.tournaments.games) * 100)} %` : '–')}
          {cell(t('stats.avgPlace'), s.tournaments.avgPlace ?? '–')}
          {cell(t('stats.rebuys'), s.tournaments.rebuys)}
          {cell(t('stats.bounty'), s.tournaments.bounty)}
          {cell(t('stats.tournamentNet'), signed(s.tournaments.net))}
          {(s.tournaments.side ?? 0) !== 0 && cell(t('stats.sideNet'), signed(s.tournaments.side ?? 0))}
        </div>
      </Card>
      )}
    </div>
  );
}

interface OverviewRow {
  userId: string;
  nickname: string;
  color: number;
  balance: number;
  xp: number;
  level: number;
  rank: { name: string; icon: string; color: string };
  ratingTournament: number | null;
  ratingCash: number | null;
  divisionTournament?: { rating: number | null } | null;
  divisionCash?: { rating: number | null } | null;
  hands: number;
  tournaments: number;
  tournamentNet: number;
  cashNet: number;
  total: number;
  lastSeenAt: number | null;
}

const PREF_KEY = 'ui.statsCompare';
interface ComparePref {
  picked?: string[];
  metric?: 'profit' | 'balance' | 'xp';
  range?: '30' | '90' | '365' | 'all';
}
/** Poslední výběr srovnání se pamatuje v osobním nastavení (neplatná hodnota = výchozí výběr). */
function loadPref(raw: unknown): ComparePref {
  try {
    return JSON.parse(typeof raw === 'string' && raw ? raw : '{}') as ComparePref;
  } catch {
    return {};
  }
}

type SortKey = 'nickname' | 'balance' | 'total' | 'tournamentNet' | 'cashNet' | 'level' | 'ratingTournament' | 'ratingCash' | 'hands' | 'tournaments';

/** Přehled mezi hráči: tabulka všech hráčů (řazení klepnutím na sloupec) a srovnání vývoje vybraných hráčů v čase. */
function PlayersOverview({ meId, kind }: { meId: string; kind: Kind }) {
  const showCash = kind !== 'tournament';
  const showTour = kind !== 'cash';
  const [rows, setRows] = useState<OverviewRow[] | null>(null);
  const [error, setError] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'total', dir: -1 });
  const settings = useSettings();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pref = useMemo(() => loadPref(settings.values[PREF_KEY]), []);
  const features = useFeatures();
  const tournamentRating = features.ratingTournament;
  const cashRating = features.ratingCash;
  const [picked, setPicked] = useState<string[] | null>(Array.isArray(pref.picked) ? pref.picked : null);
  const [metric, setMetric] = useState<'profit' | 'balance' | 'xp'>(pref.metric === 'xp' && !features.xp ? 'profit' : (pref.metric ?? 'profit'));
  const [series, setSeries] = useState<Series[]>([]);
  const [range, setRange] = useState<'30' | '90' | '365' | 'all'>(pref.range ?? 'all');
  useEffect(() => {
    const next = JSON.stringify({ picked: picked ?? undefined, metric, range });
    if (next !== String(settings.values[PREF_KEY] ?? '') && next.length <= 2000) void saveUserSetting(PREF_KEY, next, true).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, metric, range]);
  useEffect(() => {
    get<{ rows: OverviewRow[] }>('/api/stats/overview')
      .then((d) => setRows(d.rows))
      .catch((e) => setError(errorText(e)));
  }, []);
  // výchozí výběr: já a první tři podle celkového výsledku
  const selected = useMemo(() => (picked && rows ? picked.filter((id) => rows.some((r) => r.userId === id)) : picked) ?? (rows ? [meId, ...rows.filter((r) => r.userId !== meId).slice(0, 3).map((r) => r.userId)].slice(0, 4) : []), [picked, rows, meId]);
  useEffect(() => {
    if (selected.length === 0) return;
    get<{ series: { userId: string; nickname: string; color: number; points: Pt[] }[] }>(`/api/stats/compare?users=${selected.join(',')}&metric=${metric}&kind=${kind}`)
      .then((d) => setSeries(d.series.map((x) => ({ id: x.userId, name: x.nickname, color: x.color, points: x.points }))))
      .catch((e) => setError(errorText(e)));
  }, [selected, metric, kind]);
  const since = useMemo(() => (range === 'all' ? 0 : Date.now() - Number(range) * 86_400_000), [range]);
  if (error) return <Notice kind="error">{error}</Notice>;
  if (!rows) return <Spinner label={t('app.loading')} />;
  // A column that is not shown in this view cannot be the order: the main result of the view takes over.
  const hiddenKeys: SortKey[] = kind === 'cash' ? ['total', 'tournamentNet', 'ratingTournament', 'tournaments'] : kind === 'tournament' ? ['total', 'cashNet', 'ratingCash', 'hands'] : [];
  const sortKey: SortKey = hiddenKeys.includes(sort.key) ? (kind === 'cash' ? 'cashNet' : 'tournamentNet') : sort.key;
  const sorted = [...rows]
    .filter((r) => (kind === 'cash' ? r.hands > 0 || r.cashNet !== 0 : kind === 'tournament' ? r.tournaments > 0 || r.tournamentNet !== 0 : true))
    .sort((a, b) => {
      const av = a[sortKey] ?? -Infinity;
      const bv = b[sortKey] ?? -Infinity;
      return (typeof av === 'string' ? av.localeCompare(String(bv), 'cs') : Number(av) - Number(bv)) * sort.dir;
    });
  const head = (key: SortKey, label: string) => (
    <button className="underline decoration-dotted" onClick={() => setSort({ key, dir: sortKey === key ? ((-sort.dir) as 1 | -1) : -1 })} aria-label={label}>
      {label}
      {sortKey === key ? (sort.dir === -1 ? ' ↓' : ' ↑') : ''}
    </button>
  );
  const toggle = (id: string) => setPicked((cur) => {
    const base = cur ?? selected;
    return base.includes(id) ? base.filter((x) => x !== id) : [...base, id].slice(0, 8);
  });
  const shown = series.map((x) => ({ ...x, points: x.points.filter((p) => p[0] >= since) }));
  return (
    <div className="flex flex-col gap-3">
      <Card title={t('overview.compare')}>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="tablist" className="flex flex-wrap gap-1">
              {(['profit', 'balance', ...(features.xp ? (['xp'] as const) : [])] as const).map((m) => (
                <button key={m} role="tab" aria-selected={metric === m} onClick={() => setMetric(m)} className={`rounded-md border border-line px-2 py-0.5 text-sm ${metric === m ? 'bg-primary text-on-primary' : 'bg-surface'}`}>
                  {t(`overview.metric.${m}`)}
                </button>
              ))}
            </div>
            <div role="tablist" className="flex gap-1">
              {(['30', '90', '365', 'all'] as const).map((r) => (
                <button key={r} role="tab" aria-selected={range === r} onClick={() => setRange(r)} className={`rounded-md border border-line px-2 py-0.5 text-sm ${range === r ? 'bg-primary text-on-primary' : 'bg-surface'}`}>
                  {t(`charts.range.${r}`)}
                </button>
              ))}
            </div>
          </div>
          <MultiLineChart series={shown} label={t(`overview.metricHelp.${metric}`)} signed={metric === 'profit'} />
          <p className="text-xs text-muted">{t('overview.pickHint')}</p>
        </div>
      </Card>
      <CategoriesView meId={meId} kind={kind} />
      <DataTable head={[t('overview.compareCol'), head('nickname', t('stats.player')), ...(kind === 'all' ? [head('total', t('overview.earn'))] : []), ...(showTour ? [head('tournamentNet', t('stats.tournamentNet'))] : []), ...(showCash ? [head('cashNet', t('overview.cashNet'))] : []), head('balance', t('overview.balance')), ...(features.xp ? [head('level', t('overview.level'))] : []), ...(tournamentRating && showTour ? [head('ratingTournament', t('overview.ratingT'))] : []), ...(cashRating && showCash ? [head('ratingCash', t('overview.ratingC'))] : []), ...(showCash ? [head('hands', t('overview.cashHands'))] : []), ...(showTour ? [head('tournaments', t('stats.games'))] : [])]}>
        {sorted.map((r) => (
          <tr key={r.userId} className={r.userId === meId ? 'bg-raised' : ''}>
            <Td>
              <input type="checkbox" aria-label={t('overview.compareCol')} checked={selected.includes(r.userId)} onChange={() => toggle(r.userId)} />
            </Td>
            <Td>
              <PlayerDot color={r.color} />
              <strong>{r.nickname}</strong> {r.userId === meId && <Badge tone="primary">{t('overview.me')}</Badge>}
            </Td>
            {kind === 'all' && (
              <Td>
                <Badge tone={tone(r.total)}>{signed(r.total)}</Badge>
              </Td>
            )}
            {showTour && <Td className="font-mono">{kind === 'tournament' ? <Badge tone={tone(r.tournamentNet)}>{signed(r.tournamentNet)}</Badge> : signed(r.tournamentNet)}</Td>}
            {showCash && <Td className="font-mono">{kind === 'cash' ? <Badge tone={tone(r.cashNet)}>{signed(r.cashNet)}</Badge> : signed(r.cashNet)}</Td>}
            <Td className="font-mono text-muted">{r.balance}</Td>
            {features.xp && (
              <Td className="text-sm">
                <span className="font-mono">{r.level}</span> {r.rank.name}
              </Td>
            )}
            {tournamentRating && showTour && <Td className="font-mono">{r.ratingTournament ?? (r.divisionTournament?.rating != null ? <span className="text-muted" title={t('overview.provisional')}>{r.divisionTournament.rating}</span> : '–')}</Td>}
            {cashRating && showCash && <Td className="font-mono">{r.ratingCash ?? (r.divisionCash?.rating != null ? <span className="text-muted" title={t('overview.provisional')}>{r.divisionCash.rating}</span> : '–')}</Td>}
            {showCash && <Td className="font-mono">{r.hands}</Td>}
            {showTour && <Td className="font-mono">{r.tournaments}</Td>}
          </tr>
        ))}
      </DataTable>
      <p className="text-sm text-muted">{t('overview.note')}</p>
    </div>
  );
}

function Leaderboard({ season, seasons, kind }: { season: string; seasons: Season[]; kind: Kind }) {
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<LeaderRow | null>(null);
  useEffect(() => {
    setRows(null);
    get<{ rows: LeaderRow[] }>(`/api/stats/leaderboard?season=${encodeURIComponent(season)}`)
      .then((d) => setRows(d.rows))
      .catch((e) => setError(errorText(e)));
  }, [season]);
  if (error) return <Notice kind="error">{error}</Notice>;
  if (!rows) return <Spinner label={t('app.loading')} />;
  const showCash = kind !== 'tournament';
  const showTour = kind !== 'cash';
  const shown =
    kind === 'all'
      ? rows
      : [...rows]
          .filter((r) => (kind === 'cash' ? r.cashHands > 0 || r.cashNet !== 0 : r.games > 0 || r.tournamentNet !== 0))
          .sort((a, b) => (kind === 'cash' ? b.cashNet - a.cashNet : b.tournamentNet - a.tournamentNet));
  if (shown.length === 0) return <Notice>{t(kind === 'all' ? 'stats.leaderboardEmpty' : 'stats.kindEmpty')}</Notice>;
  return (
    <>
      <DataTable head={['#', t('stats.player'), ...(showCash ? [t('stats.cashNet'), t('stats.hands')] : []), ...(showTour ? [t('stats.tournamentNet'), t('stats.games'), t('stats.wins'), t('stats.itm'), t('stats.avgPlace')] : []), ...(kind === 'all' ? [t('stats.total')] : [])]}>
        {shown.map((r, i) => (
          <tr key={r.userId}>
            <Td>{i + 1}</Td>
            <Td>
              <button className="underline" onClick={() => setOpen(r)}>
                <PlayerDotById userId={r.userId} />
                {r.nickname}
              </button>
            </Td>
            {showCash && (
              <>
                <Td className="font-mono">{kind === 'cash' ? <Badge tone={tone(r.cashNet)}>{signed(r.cashNet)}</Badge> : signed(r.cashNet)}</Td>
                <Td className="font-mono">{r.cashHands}</Td>
              </>
            )}
            {showTour && (
              <>
                <Td className="font-mono">{kind === 'tournament' ? <Badge tone={tone(r.tournamentNet)}>{signed(r.tournamentNet)}</Badge> : signed(r.tournamentNet)}</Td>
                <Td className="font-mono">{r.games}</Td>
                <Td className="font-mono">{r.wins}</Td>
                <Td className="font-mono">{r.itm}</Td>
                <Td className="font-mono">{r.avgPlace ?? '–'}</Td>
              </>
            )}
            {kind === 'all' && (
              <Td>
                <Badge tone={tone(r.total)}>{signed(r.total)}</Badge>
              </Td>
            )}
          </tr>
        ))}
      </DataTable>
      <p className="text-sm text-muted">{t('stats.leaderboardHint', { season: season === 'all' ? t('stats.seasonAll') : (seasons.find((s) => s.id === season)?.name ?? t('stats.seasonCurrent')) })}</p>
      {open && (
        <Modal title={open.nickname} onClose={() => setOpen(null)}>
          <StatsView userId={open.userId} season={season} kind={kind} />
        </Modal>
      )}
    </>
  );
}

function Replay({ id, me, onClose }: { id: string; me: string; onClose: () => void }) {
  const [d, setD] = useState<HandDetail | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    get<HandDetail>(`/api/stats/hands/${id}`)
      .then(setD)
      .catch((e) => setError(errorText(e)));
  }, [id]);
  return (
    <Modal title={d ? t('stats.handTitle', { n: d.handNumber, date: fmtDate(d.playedAt) }) : t('stats.hand')} onClose={onClose}>
      {error && <Notice kind="error">{error}</Notice>}
      {!d && !error && <Spinner label={t('app.loading')} />}
      {d && (
        <div className="flex flex-col gap-3">
          <HandReplayBody d={d} me={me} />
          <div>
            <ShareHandButton handId={d.id} />
          </div>
        </div>
      )}
    </Modal>
  );
}

function HandsList({ me }: { me: string }) {
  const [rows, setRows] = useState<HandRow[]>([]);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(
    (before?: number) => {
      get<{ hands: HandRow[] }>(`/api/stats/hands?limit=30${before ? `&before=${before}` : ''}`)
        .then((d) => {
          setRows((cur) => (before ? [...cur, ...d.hands] : d.hands));
          setDone(d.hands.length < 30);
        })
        .catch((e) => setError(errorText(e)));
    },
    [],
  );
  useEffect(() => load(), [load]);
  if (error) return <Notice kind="error">{error}</Notice>;
  if (rows.length === 0) return <Notice>{done ? t('stats.noHands') : t('app.loading')}</Notice>;
  return (
    <>
      <DataTable head={[t('stats.when'), t('stats.type'), t('stats.cards'), t('stats.board'), t('stats.result'), '']}>
        {rows.map((h) => {
          const net = h.chipsPerUnit > 1 ? Math.round(h.net / h.chipsPerUnit) : h.net;
          return (
            <tr key={h.id}>
              <Td>{fmtDate(h.playedAt)}</Td>
              <Td>{h.kind === 'cash' ? t('stats.cash') : t('stats.tournament')}</Td>
              <Td>
                <span className="inline-flex gap-1">{h.hole?.map((c) => <CardView key={c} card={c} small />)}</span>
              </Td>
              <Td>
                <span className="inline-flex items-center gap-1">
                  {h.board.map((c) => <CardView key={c} card={c} small />)}
                  {(h.runs ?? 1) > 1 && (
                    <span title={t('stats.runsBadgeTitle', { n: h.runs })}>
                      <Badge tone="muted">{t('stats.runsBadge', { n: h.runs })}</Badge>
                    </span>
                  )}
                </span>
              </Td>
              <Td>
                <Badge tone={tone(net)}>{signed(net)}</Badge>
              </Td>
              <Td>
                <Button onClick={() => setOpen(h.id)}>{t('stats.replay')}</Button>
              </Td>
            </tr>
          );
        })}
      </DataTable>
      {!done && <Button onClick={() => load(rows[rows.length - 1]!.playedAt)}>{t('stats.more')}</Button>}
      {open && <Replay id={open} me={me} onClose={() => setOpen(null)} />}
    </>
  );
}

interface AllHandRow extends Omit<HandRow, 'hole' | 'net'> {
  players: { userId: string; nickname: string; net: number; hole: [string, string] | null }[];
}

/**
 * Hands of all players for the holder of the permission: newest first, optionally one player's. Cards appear only
 * where the player showed them; the server never sends hidden ones.
 */
function AllHandsList({ me }: { me: string }) {
  const [rows, setRows] = useState<AllHandRow[]>([]);
  const [players, setPlayers] = useState<{ userId: string; nickname: string }[]>([]);
  const [player, setPlayer] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(
    (before?: number) => {
      get<{ hands: AllHandRow[]; players?: { userId: string; nickname: string }[] }>(`/api/stats/hands/all?limit=30${player ? `&userId=${player}` : ''}${before ? `&before=${before}` : ''}`)
        .then((d) => {
          setRows((cur) => (before ? [...cur, ...d.hands] : d.hands));
          if (d.players) setPlayers(d.players);
          setDone(d.hands.length < 30);
          setError('');
        })
        .catch((e) => setError(errorText(e)));
    },
    [player],
  );
  useEffect(() => load(), [load]);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{t('stats.handsAllHelp')}</p>
      <div className="max-w-xs">
        <Select label={t('stats.handsPlayer')} value={player} onChange={(e) => setPlayer(e.target.value)}>
          <option value="">{t('stats.handsAnyPlayer')}</option>
          {players.map((p) => (
            <option key={p.userId} value={p.userId}>
              {p.nickname}
            </option>
          ))}
        </Select>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {!error && rows.length === 0 && <Notice>{done ? t('stats.noHands') : t('app.loading')}</Notice>}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <DataTable head={[t('stats.when'), t('stats.type'), t('stats.handsPlayers'), t('stats.board'), t('stats.handsPot'), '']}>
            {rows.map((h) => {
              const unit = (v: number) => (h.chipsPerUnit > 1 ? Math.round(v / h.chipsPerUnit) : v);
              return (
                <tr key={h.id}>
                  <Td className="whitespace-nowrap">{fmtDate(h.playedAt)}</Td>
                  <Td>{h.kind === 'cash' ? t('stats.cash') : t('stats.tournament')}</Td>
                  <Td>
                    <span className="flex flex-wrap gap-x-3 gap-y-1">
                      {h.players.map((p) => (
                        <span key={p.userId} className="inline-flex items-center gap-1 whitespace-nowrap">
                          {p.nickname}
                          {p.hole?.map((c) => <CardView key={c} card={c} small />)}
                          <Badge tone={tone(unit(p.net))}>{signed(unit(p.net))}</Badge>
                        </span>
                      ))}
                    </span>
                  </Td>
                  <Td>
                    <span className="inline-flex items-center gap-1">
                      {h.board.map((c) => <CardView key={c} card={c} small />)}
                      {(h.runs ?? 1) > 1 && (
                        <span title={t('stats.runsBadgeTitle', { n: h.runs })}>
                          <Badge tone="muted">{t('stats.runsBadge', { n: h.runs })}</Badge>
                        </span>
                      )}
                    </span>
                  </Td>
                  <Td className="font-mono">{unit(h.pot)}</Td>
                  <Td>
                    <Button onClick={() => setOpen(h.id)}>{t('stats.replay')}</Button>
                  </Td>
                </tr>
              );
            })}
          </DataTable>
        </div>
      )}
      {!done && rows.length > 0 && <Button onClick={() => load(rows[rows.length - 1]!.playedAt)}>{t('stats.more')}</Button>}
      {open && <Replay id={open} me={me} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Hand history tab: own hands for everybody; with the permission also a switch to the hands of all players. */
function HandsTab({ me, all }: { me: string; all: boolean }) {
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  if (!all) return <HandsList me={me} />;
  return (
    <>
      <Tabs
        tabs={[
          { id: 'mine' as const, label: t('stats.handsMine') },
          { id: 'all' as const, label: t('stats.handsAll') },
        ]}
        value={scope}
        onChange={setScope}
      />
      {scope === 'mine' ? <HandsList me={me} /> : <AllHandsList me={me} />}
    </>
  );
}

const dayInput = (ts: number | null) => (ts ? new Date(ts).toISOString().slice(0, 10) : '');

function SeasonsAdmin({ seasons, reload }: { seasons: Season[]; reload: () => void }) {
  const [name, setName] = useState('');
  const [from, setFrom] = useState(dayInput(Date.now()));
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice kind="error">{error}</Notice>}
      <Card title={t('stats.newSeason')}>
        <div className="grid gap-2 sm:grid-cols-3">
          <TextInput label={t('stats.seasonName')} value={name} onChange={(e) => setName(e.target.value)} />
          <TextInput label={t('stats.seasonStart')} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <div className="flex items-end">
            <Button variant="primary" disabled={!name.trim() || !from} onClick={() => run(async () => { await post('/api/stats/seasons', { name, startsAt: new Date(from).getTime() }); setName(''); })}>
              {t('stats.createSeason')}
            </Button>
          </div>
        </div>
      </Card>
      <DataTable head={[t('stats.seasonName'), t('stats.seasonStart'), t('stats.seasonEnd'), '']}>
        {seasons.map((s) => (
          <tr key={s.id}>
            <Td>{s.name}</Td>
            <Td>{dayInput(s.startsAt)}</Td>
            <Td>{s.endsAt ? dayInput(s.endsAt) : t('stats.running')}</Td>
            <Td>
              <div className="flex gap-2">
                {!s.endsAt && <Button onClick={() => run(() => patch(`/api/stats/seasons/${s.id}`, { endsAt: Date.now() }))}>{t('stats.endSeason')}</Button>}
                <Button variant="danger" onClick={() => run(() => del(`/api/stats/seasons/${s.id}`))}>
                  {t('stats.deleteSeason')}
                </Button>
              </div>
            </Td>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}

export function StatsPage() {
  const { me } = useSession();
  const settings = useSettings();
  const features = useFeatures();
  const wantProgress = new URLSearchParams(useLocation().search).get('tab') === 'postup';
  const [tab, setTab] = useState<'mine' | 'year' | 'players' | 'board' | 'hands' | 'seasons' | 'progress'>(wantProgress ? 'progress' : 'mine');
  // Zvolené období se pamatuje v osobním nastavení (prázdné = právě běžící sezóna).
  const season = String(settings.values['ui.statsSeason'] || 'current');
  const setSeason = (v: string) => void saveUserSetting('ui.statsSeason', v, true).catch(() => undefined);
  // Cash a turnaje jde ve Statistikách zobrazit zvlášť; volba se pamatuje v osobním nastavení.
  const kind = kindOf(settings.values['ui.statsKind']);
  const setKind = (k: Kind) => void saveUserSetting('ui.statsKind', k, true).catch(() => undefined);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [assist, setAssist] = useState(false);
  const manage = can(me, 'statistiky.sezony');
  const reload = useCallback(() => {
    get<{ seasons: Season[] }>('/api/stats/seasons')
      .then((d) => setSeasons(d.seasons))
      .catch(() => undefined);
  }, []);
  useEffect(reload, [reload]);
  // Zapamatovaná sezóna, která už neexistuje, se vrátí na běžící.
  useEffect(() => {
    if (seasons.length > 0 && season !== 'all' && season !== 'current' && !seasons.some((x) => x.id === season)) setSeason('current');
  }, [seasons, season]);
  const tabs = [
    { id: 'mine' as const, label: t('stats.tabMine') },
    ...(settings.values['stats.yearEnabled'] === false ? [] : [{ id: 'year' as const, label: t('year.tab') }]),
    { id: 'players' as const, label: t('overview.tab') },
    { id: 'board' as const, label: t('stats.tabBoard') },
    { id: 'hands' as const, label: t('stats.tabHands') },
    ...(manage ? [{ id: 'seasons' as const, label: t('stats.tabSeasons') }] : []),
    ...(features.xp || features.rating ? [{ id: 'progress' as const, label: t('nav.progress') }] : []),
  ];
  return (
    <main className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-heading text-xl font-bold">{t('stats.title')}</h1>
        {me && (
          <Button title={t('statsAssist.openHint')} onClick={() => setAssist(true)}>
            <span aria-hidden>🧮 </span>
            {t('statsAssist.open')}
          </Button>
        )}
      </div>
      {assist && me && <StatsAssistant season={season} meId={me.user.id} onClose={() => setAssist(false)} />}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {(tab === 'mine' || tab === 'board') && <SeasonSelect value={season} onChange={setSeason} seasons={seasons} />}
      {(tab === 'mine' || tab === 'players' || tab === 'board') && <KindSwitch value={kind} onChange={setKind} />}
      {tab === 'mine' && me && (
        <>
          <StatsView userId={me.user.id} season={season} kind={kind} />
          <Progress kind={kind} />
        </>
      )}
      {tab === 'year' && <YearView />}
      {tab === 'players' && me && <PlayersOverview meId={me.user.id} kind={kind} />}
      {tab === 'board' && <Leaderboard season={season} seasons={seasons} kind={kind} />}
      {tab === 'hands' && me && <HandsTab me={me.user.id} all={can(me, 'statistiky.vsechny_handy')} />}
      {tab === 'seasons' && manage && <SeasonsAdmin seasons={seasons} reload={reload} />}
      {tab === 'progress' && <ProgressPage embedded />}
    </main>
  );
}

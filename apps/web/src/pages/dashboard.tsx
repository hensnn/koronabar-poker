import { useCallback, useEffect, useState } from 'react';
import { currencyFormsOf, formatCurrency, t, tCount } from '@kb/shared';
import { errorText, get, put } from '../api';
import { Link, navigate } from '../router';
import { can, useSession } from '../session';
import { PlayerDotById } from '../player-color';
import { deviceId, useSettings } from '../settings';
import { useMySeats } from '../my-seat';
import { Badge, Button, Card, Modal, Notice, Select, TextInput } from '../ui';
import { PollsPanel } from './polls';
import { useFeatures } from '../features';
import { rankColorClass } from '../progress-client';
import { creditStatus, type CreditInfo } from './credit-status';

interface CashTable {
  id: string;
  name: string;
  seats: number;
  seated: number;
  smallBlind: number;
  bigBlind: number;
  playing: boolean;
  mine: boolean;
}
interface Tour {
  id: string;
  name: string;
  status: 'registering' | 'running' | 'finished' | 'cancelled';
  players: number;
  seats: number;
  buyIn: number;
  fee: number;
  startAt: number | null;
  createdAt: number;
}
interface Row {
  userId: string;
  nickname: string;
  total: number;
  balance: number;
  ratingTournament?: number | null;
  ratingCash?: number | null;
  rank?: { name: string; icon: string; color: string };
  division?: { name: string; icon: string; color: string; rating: number | null } | null;
}

/** Row of the leaderboard in the lobby; a column the administrator switched off comes as null. */
interface BoardRow {
  place: number;
  userId: string;
  nickname: string;
  rank?: { name: string; icon: string; color: string };
  division: { name: string; icon: string; color: string; rating: number | null } | null;
  total: number | null;
}
/** Leaderboard in the lobby as the server set it up for everybody (period, order, columns, number of rows). */
interface Board {
  period: { kind: 'all' } | { kind: 'season'; id: string; name: string };
  sort: 'profit' | 'skill';
  columns: { skill: boolean; profit: boolean };
  rows: BoardRow[];
  me: BoardRow | null;
}

interface MyRating {
  rating: number | null;
  provisional: boolean;
  games: number;
  division: string;
  divisionIcon: string;
  divisionColor: string;
  toNext: { name: string; icon: string; missing: number } | null;
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const tone = (n: number) => (n > 0 ? 'text-success' : n < 0 ? 'text-danger' : 'text-muted');
const WHEN: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
};

/** Hlavní stránka: kde hraju, můj zůstatek, otevřené cash stoly, plánované turnaje a žebříček hráčů. */
export function DashboardPage() {
  const features = useFeatures();
  const { me } = useSession();
  const settings = useSettings();
  const seats = useMySeats();
  const [tables, setTables] = useState<CashTable[] | null>(null);
  const [tours, setTours] = useState<Tour[] | null>(null);
  const [rows, setRows] = useState<Row[] | null | 'hidden'>(null);
  const [board, setBoard] = useState<Board | null | 'hidden'>(null);
  const [configuring, setConfiguring] = useState(false);
  const [myRating, setMyRating] = useState<{ tournament: MyRating; cash: MyRating } | null>(null);
  const [credit, setCredit] = useState<CreditInfo | null>(null);
  const forms = currencyFormsOf(settings.values);
  const balance = me?.balance;

  // The overdraft: reloaded with every balance change and on a timer, because a draw that pays a buy-in right away
  // leaves the balance where it was.
  useEffect(() => {
    let alive = true;
    const load = () =>
      get<CreditInfo>('/api/wallet/credit')
        .then((c) => alive && setCredit(c))
        .catch(() => undefined);
    load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [balance]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      get<{ tables: CashTable[] }>('/api/lobby')
        .then((d) => alive && setTables(d.tables))
        .catch(() => undefined);
      get<{ tournaments: Tour[] }>('/api/tournaments')
        .then((d) => alive && setTours(d.tournaments))
        .catch(() => undefined);
    };
    load();
    const id = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  useEffect(() => {
    if (!features.rating) return;
    get<{ tournament: MyRating; cash: MyRating }>('/api/rating/me').then(setMyRating).catch(() => setMyRating(null));
  }, [features.rating]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      get<{ rows: Row[] }>('/api/stats/overview')
        .then((d) => alive && setRows(d.rows))
        .catch(() => alive && setRows('hidden'));
    load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const loadBoard = useCallback(
    () =>
      get<Board>('/api/lobby/leaderboard')
        .then(setBoard)
        .catch(() => setBoard('hidden')),
    [],
  );
  useEffect(() => {
    void loadBoard();
    const id = setInterval(() => void loadBoard(), 30_000);
    return () => clearInterval(id);
  }, [loadBoard]);

  const upcoming = (tours ?? [])
    .filter((x) => x.status === 'registering' || x.status === 'running')
    .sort((a, b) =>
      a.status === b.status
        ? (a.startAt ?? a.createdAt) - (b.startAt ?? b.createdAt)
        : a.status === 'running'
          ? -1
          : 1,
    )
    .slice(0, 6);
  // My earnings over the whole history come from the players' overview; my place is the one on the board below.
  const mine = Array.isArray(rows) ? rows.find((r) => r.userId === me?.user.id) : undefined;
  const shown = board && board !== 'hidden' ? board : null;
  const myPlace = shown ? (shown.rows.find((r) => r.userId === me?.user.id)?.place ?? shown.me?.place ?? null) : null;
  const overdraft = creditStatus(credit);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-2xl font-bold">{t('nav.lobby')}</h1>
      </div>
      {features.polls && <PollsPanel />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card title={t('dashboard.account')}>
          <div className="flex flex-col gap-2">
            <p className="font-mono text-3xl font-bold">
              {formatCurrency(me?.balance ?? 0, forms)}
            </p>
            <p className="text-sm text-muted">{t('dashboard.balance')}</p>
            {overdraft && overdraft.debt > 0 && (
              <div role="status" className="flex flex-col gap-1 rounded-md border border-danger bg-surface p-3">
                <p className="text-sm font-semibold text-danger">{t('dashboard.credit.title')}</p>
                <p className="font-mono text-3xl font-bold text-danger">−{formatCurrency(overdraft.debt, forms)}</p>
                <p className="text-sm">
                  {t(`dashboard.credit.${overdraft.state}`, { available: formatCurrency(overdraft.available, forms), limit: formatCurrency(overdraft.limit, forms) })}{' '}
                  {t(overdraft.autoRepay ? 'dashboard.credit.auto' : 'dashboard.credit.manual')}
                </p>
              </div>
            )}
            {overdraft && overdraft.debt === 0 && (
              <div className="flex flex-col gap-1 rounded-md border border-line bg-surface p-3">
                <p className="text-sm font-semibold">{t('dashboard.credit.idleTitle')}</p>
                {overdraft.state === 'unused' && <p className="font-mono text-xl font-bold">{formatCurrency(overdraft.limit, forms)}</p>}
                <p className="text-sm text-muted">{t(`dashboard.credit.${overdraft.state}`)}</p>
              </div>
            )}
            {mine && (
              <p>
                {t('dashboard.earnings')}:{' '}
                <strong className={`font-mono ${tone(mine.total)}`}>{signed(mine.total)}</strong>
                {myPlace !== null && <span className="text-muted"> · {t('dashboard.place', { n: myPlace })}</span>}
              </p>
            )}
            {myRating && <RatingLines r={myRating} />}
            <div className="flex flex-wrap gap-3">
              <Link to="/penezenka" className="underline">
                {t('nav.wallet')}
              </Link>
              <Link to="/statistiky" className="underline">
                {t('nav.stats')}
              </Link>
            </div>
          </div>
        </Card>
        {/* Na telefonu je „Kde hraju“ nad kontem, když u nějakého stolu sedím: nejdřív se chci vrátit ke hře. */}
        <div className={seats.length > 0 ? 'order-first sm:order-none' : ''}>
          <Card title={t('dashboard.playingNow')}>
            {seats.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {seats.map((seat) => (
                  <li key={seat.tableId} className="flex items-center justify-between gap-2">
                    <span className="truncate">{seat.name}</span>
                    <Button variant="primary" onClick={() => navigate(`/stul/${seat.tableId}`)}>
                      {t('nav.myTable')}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">{t('dashboard.notSeated')}</p>
            )}
          </Card>
        </div>
      </div>

      <Card title={t('dashboard.tables')}>
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-md border border-line border-l-8 border-l-info p-3">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
              <h3 className="font-heading text-lg font-bold">{t('dashboard.tournaments')}</h3>
              <Link to="/stoly" className="underline">
                {t('dashboard.allTournaments')}
              </Link>
            </header>
            {tours === null ? (
              <p className="text-muted">{t('app.loading')}</p>
            ) : upcoming.length === 0 ? (
              <p className="text-muted">{t('dashboard.noTournaments')}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {upcoming.map((x) => (
                  <li
                    key={x.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-line px-3 py-1"
                  >
                    <strong>{x.name}</strong>
                    {x.status === 'running' ? (
                      <Badge tone="success">{t('dashboard.running')}</Badge>
                    ) : (
                      <Badge>
                        {x.startAt
                          ? new Date(x.startAt).toLocaleString('cs-CZ', WHEN)
                          : t('dashboard.registering')}
                      </Badge>
                    )}
                    <span className="text-sm text-muted">
                      {tCount('lobby.playersCount', x.players)} · {t('lobby.buyIn')} {x.buyIn}
                      {x.fee > 0 ? `+${x.fee}` : ''}
                    </span>
                    <span className="ml-auto">
                      <Button onClick={() => navigate(`/turnaj/${x.id}`)}>
                        {x.status === 'registering' ? t('dashboard.signUp') : t('dashboard.open')}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="flex flex-col gap-2 rounded-md border border-line border-l-8 border-l-success p-3">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
              <h3 className="font-heading text-lg font-bold">{t('dashboard.cash')}</h3>
              <Link to="/stoly" className="underline">
                {t('dashboard.allCash')}
              </Link>
            </header>
            {tables === null ? (
              <p className="text-muted">{t('app.loading')}</p>
            ) : tables.length === 0 ? (
              <p className="text-muted">{t('lobby.empty')}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {tables.map((x) => (
                  <li
                    key={x.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-line px-3 py-1"
                  >
                    <strong>{x.name}</strong>
                    <span className="font-mono text-sm">
                      {x.smallBlind}/{x.bigBlind}
                    </span>
                    <Badge tone="primary">
                      {x.seated}/{x.seats}
                    </Badge>
                    {x.playing && <Badge tone="success">{t('lobby.playing')}</Badge>}
                    <span className="ml-auto">
                      <Button onClick={() => navigate(`/stul/${x.id}`)}>
                        {x.mine ? t('lobby.back') : x.seated < x.seats ? t('lobby.join') : t('lobby.watch')}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </Card>

      <Card
        title={t('dashboard.leaderboard')}
        defaultOpen={deviceId() !== 'phone'}
        actions={
          <Link to="/statistiky" className="underline">
            {t('dashboard.fullStats')}
          </Link>
        }
      >
        {board === 'hidden' ? (
          <Notice>{t('dashboard.statsHidden')}</Notice>
        ) : !shown ? (
          <p className="text-muted">{t('app.loading')}</p>
        ) : shown.rows.length === 0 ? (
          <p className="text-muted">{t('dashboard.noPlayers')}</p>
        ) : (
          <>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">
                {shown.period.kind === 'season' ? t('dashboard.board.periodSeason', { name: shown.period.name }) : t('dashboard.board.periodAll')}
                {shown.sort === 'skill' && ` · ${t('dashboard.board.sortedBySkill')}`}
              </p>
              {can(me, 'nastaveni.globalni') && <Button onClick={() => setConfiguring(true)}>{t('dashboard.board.configure')}</Button>}
            </div>
            {/* column labels: same widths as the rows below */}
            <div className="flex items-center gap-3 border border-transparent px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">
              <span className="w-6 text-right">#</span>
              <span className="min-w-0 flex-1 basis-0">{t('dashboard.board.colPlayer')}</span>
              {shown.columns.skill && <span className="min-w-0 flex-1 basis-0 text-center">{t('dashboard.board.colSkill')}</span>}
              {shown.columns.profit && <span className="w-20 text-right">{t('dashboard.board.colProfit')}</span>}
            </div>
            <ol className="flex flex-col gap-1">
              {shown.rows.map((r) => (
                <Entry key={r.userId} row={r} columns={shown.columns} me={r.userId === me?.user.id} />
              ))}
              {shown.me && <Entry row={shown.me} columns={shown.columns} me />}
            </ol>
          </>
        )}
        {shown?.columns.profit && <p className="mt-2 text-xs text-muted">{t('dashboard.earningsHelp')}</p>}
      </Card>
      {configuring && shown && (
        <BoardConfig
          board={shown}
          onClose={() => setConfiguring(false)}
          onSaved={() => {
            setConfiguring(false);
            void loadBoard();
          }}
        />
      )}
    </div>
  );
}

/**
 * Setting up the leaderboard in the lobby for everybody (administrator): the period, most of all the season, then the
 * number of rows, the order and the columns. The values are ordinary global settings; this is just a handier form.
 */
function BoardConfig({ board, onClose, onSaved }: { board: Board; onClose: () => void; onSaved: () => void }) {
  const settings = useSettings();
  const [seasons, setSeasons] = useState<{ id: string; name: string }[]>([]);
  const [season, setSeason] = useState(String(settings.values['stats.lobbyBoardSeason'] ?? 'all'));
  const [rows, setRows] = useState(String(settings.values['stats.lobbyBoardRows'] ?? board.rows.length));
  const [sort, setSort] = useState<'profit' | 'skill'>(board.sort);
  const [skill, setSkill] = useState(board.columns.skill);
  const [profit, setProfit] = useState(board.columns.profit);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    get<{ seasons: { id: string; name: string }[] }>('/api/stats/seasons')
      .then((d) => setSeasons(d.seasons))
      .catch(() => setSeasons([]));
  }, []);
  const save = async () => {
    setBusy(true);
    try {
      const values: [string, string | number | boolean][] = [
        ['stats.lobbyBoardSeason', season],
        ['stats.lobbyBoardRows', Number(rows)],
        ['stats.lobbyBoardSort', sort],
        ['stats.lobbyBoardSkill', skill],
        ['stats.lobbyBoardProfit', profit],
      ];
      for (const [key, value] of values) await put('/api/settings/global', { key, value });
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={t('dashboard.board.configTitle')} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t('dashboard.board.configHelp')}</p>
        <Select label={t('dashboard.board.season')} value={season} onChange={(e) => setSeason(e.target.value)}>
          <option value="all">{t('dashboard.board.seasonAll')}</option>
          <option value="current">{t('dashboard.board.seasonCurrent')}</option>
          {seasons.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <TextInput label={t('dashboard.board.rows')} type="number" min={3} max={50} value={rows} onChange={(e) => setRows(e.target.value)} />
        <Select label={t('dashboard.board.sort')} value={sort} onChange={(e) => setSort(e.target.value === 'skill' ? 'skill' : 'profit')}>
          <option value="profit">{t('dashboard.board.sort.profit')}</option>
          <option value="skill">{t('dashboard.board.sort.skill')}</option>
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" role="switch" checked={skill} onChange={(e) => setSkill(e.target.checked)} />
          {t('dashboard.board.showSkill')}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" role="switch" checked={profit} onChange={(e) => setProfit(e.target.checked)} />
          {t('dashboard.board.showProfit')}
        </label>
        {error && <Notice kind="error">{error}</Notice>}
        <div className="flex gap-2">
          <Button variant="primary" disabled={busy} onClick={() => void save()}>
            {t('dashboard.board.save')}
          </Button>
          <Button onClick={onClose}>{t('table.cancel')}</Button>
        </div>
      </div>
    </Modal>
  );
}

function Entry({ row, columns, me }: { row: BoardRow; columns: Board['columns']; me: boolean }) {
  const features = useFeatures();
  const xpOn = features.xp;
  const ratingOn = features.ratingTournament || features.ratingCash;
  const shownDivision = ratingOn ? row.division : null;
  const place = row.place;
  return (
    <li
      className={`flex items-center gap-3 rounded-md border px-3 py-1 ${me ? 'border-primary bg-raised' : 'border-line'}`}
    >
      <span className="w-6 text-right font-mono text-muted">{place}.</span>
      <strong className="min-w-0 flex-1 basis-0 truncate">
        {xpOn && row.rank?.icon && (
          <span className={`mr-1 ${rankColorClass(row.rank.color)}`} title={row.rank.name}>
            {row.rank.icon}
          </span>
        )}
        <PlayerDotById userId={row.userId} />
        {row.nickname}
      </strong>
      {columns.skill && (
        <span className="min-w-0 flex-1 basis-0 truncate text-center">
          {shownDivision && (
            <span className={`whitespace-nowrap text-sm ${rankColorClass(shownDivision.color)}`} title={shownDivision.name}>
              <span aria-hidden>{shownDivision.icon}</span> <span className="hidden sm:inline">{shownDivision.name}</span>
              {shownDivision.rating != null && <span className="ml-1 font-mono text-muted">{shownDivision.rating}</span>}
            </span>
          )}
        </span>
      )}
      {columns.profit && row.total !== null && <span className={`w-20 text-right font-mono ${tone(row.total)}`}>{signed(row.total)}</span>}
    </li>
  );
}

/** Divize a rating hráče v kartě Moje konto: turnaje a cash zvlášť, s bodovým rozdílem do další divize. */
function RatingLines({ r }: { r: { tournament: MyRating; cash: MyRating } }) {
  const features = useFeatures();
  // Druh hry s vypnutým ratingem (Nastavení → Rating) se v Lobby neukazuje.
  const lines = ([['tournament', r.tournament], ['cash', r.cash]] as const).filter(([scope]) => (scope === 'cash' ? features.ratingCash : features.ratingTournament));
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 rounded-md border border-line px-3 py-2">
      {lines.map(([scope, x]) => (
        <div key={scope} className="flex flex-wrap items-baseline gap-x-2">
          <span className="w-16 text-sm text-muted">{t(scope === 'cash' ? 'rating.cash' : 'rating.tournament')}</span>
          <strong className={rankColorClass(x.divisionColor)}>
            <span aria-hidden>{x.divisionIcon}</span> {x.division}
          </strong>
          {x.rating !== null && <span className="font-mono">{Math.round(x.rating)}</span>}
          {x.provisional && <Badge tone="warning">{t('rating.provisional')}</Badge>}
          {x.toNext && <span className="w-full pl-[4.5rem] text-xs text-muted">{t('dashboard.divisionNext', { icon: x.toNext.icon, name: x.toNext.name, n: x.toNext.missing })}</span>}
        </div>
      ))}
    </div>
  );
}

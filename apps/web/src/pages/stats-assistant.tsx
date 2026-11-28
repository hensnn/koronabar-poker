import { useEffect, useMemo, useState } from 'react';
import { t } from '@kb/shared';
import { errorText, get } from '../api';
import { PlayerDotById } from '../player-color';
import { Button, DataTable, Modal, Notice, Select, Spinner, Tabs, Td, TextInput } from '../ui';
import { METRICS, catchUp, compareRows, dealTable, formatMetric, groupRow, parseNumbers, winsOf, type AssistRow, type CatchField } from './stats-assistant-calc';

/** Kolik hráčů jde porovnat vedle sebe (aby se tabulka vešla i na telefon). */
const MAX_PICK = 4;

type Mode = 'compare' | 'averages' | 'catchUp' | 'deal';
const MODES: Mode[] = ['compare', 'averages', 'catchUp', 'deal'];
const CATCH_FIELDS: CatchField[] = ['total', 'tournamentNet', 'cashNet'];

/**
 * Asistent statistik: okno, které nabídne druhy výpočtů a porovnání nad žebříčkem zvoleného období
 * (porovnání hráčů, průměry proti herně, kolik chybí na soupeře) a kalkulačku dělení výher. Všechno se počítá
 * v prohlížeči z údajů, které hráč ve statistikách vidí; nic se neukládá a nic se nikam neposílá.
 */
export function StatsAssistant({ season, meId, onClose }: { season: string; meId: string; onClose: () => void }) {
  const [rows, setRows] = useState<AssistRow[] | null>(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<Mode>('compare');
  useEffect(() => {
    setRows(null);
    get<{ rows: AssistRow[] }>(`/api/stats/leaderboard?season=${encodeURIComponent(season)}`)
      .then((d) => setRows(d.rows))
      .catch((e) => setError(errorText(e)));
  }, [season]);
  return (
    <Modal title={t('statsAssist.title')} onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t('statsAssist.intro')}</p>
        <Tabs tabs={MODES.map((m) => ({ id: m, label: t(`statsAssist.mode.${m}`) }))} value={mode} onChange={setMode} />
        <p className="text-sm">{t(`statsAssist.mode.${mode}.help`)}</p>
        {error && <Notice kind="error">{error}</Notice>}
        {mode === 'deal' ? <DealCalc /> : !rows ? !error && <Spinner label={t('app.loading')} /> : rows.length === 0 ? <Notice>{t('statsAssist.empty')}</Notice> : mode === 'compare' ? <Compare rows={rows} meId={meId} /> : mode === 'averages' ? <Averages rows={rows} meId={meId} /> : <CatchUpView rows={rows} meId={meId} />}
        <div className="flex justify-end">
          <Button onClick={onClose}>{t('statsAssist.close')}</Button>
        </div>
      </div>
    </Modal>
  );
}

const byName = (rows: AssistRow[]) => [...rows].sort((a, b) => a.nickname.localeCompare(b.nickname, 'cs'));

/** Porovnání dvou až čtyř hráčů: ukazatele pod sebou, nejlepší hodnota zvýrazněná, nahoře stručné shrnutí. */
function Compare({ rows, meId }: { rows: AssistRow[]; meId: string }) {
  const [picked, setPicked] = useState<string[]>(() => {
    const me = rows.find((r) => r.userId === meId);
    const rival = rows.find((r) => r.userId !== meId);
    return [me?.userId, rival?.userId].filter((x): x is string => !!x);
  });
  const chosen = picked.map((id) => rows.find((r) => r.userId === id)).filter((r): r is AssistRow => !!r);
  const lines = useMemo(() => compareRows(chosen), [chosen]);
  const wins = winsOf(lines, chosen.length);
  const rated = lines.filter((l) => l.best.some(Boolean)).length;
  const toggle = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= MAX_PICK ? cur : [...cur, id]));
  const leader = chosen.length >= 2 ? chosen.map((r, i) => ({ r, n: wins[i]! })).sort((a, b) => b.n - a.n) : [];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label={t('statsAssist.pickPlayers')}>
        {byName(rows).map((r) => {
          const on = picked.includes(r.userId);
          return (
            <button key={r.userId} type="button" aria-pressed={on} disabled={!on && picked.length >= MAX_PICK} onClick={() => toggle(r.userId)} className={`rounded-md border px-2 py-0.5 text-sm disabled:opacity-40 ${on ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface'}`}>
              {r.nickname}
            </button>
          );
        })}
      </div>
      {chosen.length < 2 ? (
        <Notice>{t('statsAssist.pickTwo', { max: MAX_PICK })}</Notice>
      ) : (
        <>
          {rated > 0 && leader[0]!.n > leader[1]!.n && (
            <p role="status" className="rounded-md border border-line bg-raised px-3 py-2 font-semibold">
              {t('statsAssist.compareSummary', { nick: leader[0]!.r.nickname, n: leader[0]!.n, of: rated })}
            </p>
          )}
          <DataTable sortable={false} head={[t('statsAssist.metric'), ...chosen.map((r) => r.nickname)]}>
            {lines.map((l) => (
              <tr key={l.id}>
                <Td>{t(`statsAssist.metric.${l.id}`)}</Td>
                {l.values.map((v, i) => (
                  <Td key={chosen[i]!.userId} className={`font-mono ${l.best[i] ? 'font-bold text-success' : ''}`}>
                    {formatMetric(l.format, v)}
                    {l.best[i] && <span aria-label={t('statsAssist.best')}> ★</span>}
                  </Td>
                ))}
              </tr>
            ))}
          </DataTable>
        </>
      )}
    </div>
  );
}

function PlayerSelect({ label, rows, value, onChange, skip }: { label: string; rows: AssistRow[]; value: string; onChange: (id: string) => void; skip?: string }) {
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {byName(rows)
        .filter((r) => r.userId !== skip)
        .map((r) => (
          <option key={r.userId} value={r.userId}>
            {r.nickname}
          </option>
        ))}
    </Select>
  );
}

/** Průměry a úspěšnost jednoho hráče vedle průměru celé herny. */
function Averages({ rows, meId }: { rows: AssistRow[]; meId: string }) {
  const [id, setId] = useState(() => (rows.some((r) => r.userId === meId) ? meId : rows[0]!.userId));
  const player = rows.find((r) => r.userId === id) ?? rows[0]!;
  const group = groupRow(rows)!;
  const lines = compareRows([player, group]);
  return (
    <div className="flex flex-col gap-3">
      <PlayerSelect label={t('stats.player')} rows={rows} value={player.userId} onChange={setId} />
      <DataTable sortable={false} head={[t('statsAssist.metric'), player.nickname, t('statsAssist.groupAverage', { n: rows.length })]}>
        {lines.map((l) => (
          <tr key={l.id}>
            <Td>{t(`statsAssist.metric.${l.id}`)}</Td>
            <Td className={`font-mono ${l.best[0] ? 'font-bold text-success' : l.best[1] ? 'text-danger' : ''}`}>
              {formatMetric(l.format, l.values[0]!)}
              {l.best[0] && <span aria-label={t('statsAssist.aboveAverage')}> ▲</span>}
              {l.best[1] && <span aria-label={t('statsAssist.belowAverage')}> ▼</span>}
            </Td>
            <Td className="font-mono text-muted">{formatMetric(l.format, l.values[1]!)}</Td>
          </tr>
        ))}
      </DataTable>
      <p className="text-xs text-muted">{t('statsAssist.averagesNote')}</p>
    </div>
  );
}

/** Kolik mi chybí na vybraného soupeře a kolik turnajů (stovek hand) by to mým průměrem trvalo. */
function CatchUpView({ rows, meId }: { rows: AssistRow[]; meId: string }) {
  const me = rows.find((r) => r.userId === meId);
  const others = rows.filter((r) => r.userId !== meId);
  const [rivalId, setRivalId] = useState(() => others[0]?.userId ?? '');
  const [field, setField] = useState<CatchField>('total');
  const rival = others.find((r) => r.userId === rivalId) ?? others[0];
  if (!me) return <Notice>{t('statsAssist.noMe')}</Notice>;
  if (!rival) return <Notice>{t('statsAssist.empty')}</Notice>;
  const c = catchUp(me, rival, field);
  const cash = field === 'cashNet';
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <PlayerSelect label={t('statsAssist.rival')} rows={others} value={rival.userId} onChange={setRivalId} />
        <Select label={t('statsAssist.what')} value={field} onChange={(e) => setField(e.target.value as CatchField)}>
          {CATCH_FIELDS.map((f) => (
            <option key={f} value={f}>
              {t(`statsAssist.metric.${f}`)}
            </option>
          ))}
        </Select>
      </div>
      <div role="status" className="flex flex-col gap-1 rounded-md border border-line bg-raised px-3 py-2">
        <p className="flex flex-wrap items-center gap-x-2">
          <PlayerDotById userId={me.userId} />
          <span>
            {me.nickname}: <span className="font-mono font-semibold">{formatMetric('amount', me[field])}</span>
          </span>
          <span className="text-muted">·</span>
          <PlayerDotById userId={rival.userId} />
          <span>
            {rival.nickname}: <span className="font-mono font-semibold">{formatMetric('amount', rival[field])}</span>
          </span>
        </p>
        <p className="text-lg font-semibold">{c.diff > 0 ? t('statsAssist.behind', { nick: rival.nickname, diff: Math.round(c.diff).toLocaleString('cs-CZ') }) : c.diff < 0 ? t('statsAssist.ahead', { nick: rival.nickname, diff: Math.round(-c.diff).toLocaleString('cs-CZ') }) : t('statsAssist.level', { nick: rival.nickname })}</p>
        {c.pace !== null && <p className="text-sm">{t(cash ? 'statsAssist.paceCash' : 'statsAssist.paceGame', { pace: formatMetric('amount', c.pace) })}</p>}
        {c.diff > 0 && <p className="text-sm">{c.units !== null ? t(cash ? 'statsAssist.unitsCash' : 'statsAssist.unitsGame', { n: c.units.toLocaleString('cs-CZ') }) : t(c.pace === null ? 'statsAssist.noPace' : 'statsAssist.negativePace')}</p>}
      </div>
      <p className="text-xs text-muted">{t('statsAssist.catchNote')}</p>
    </div>
  );
}

/** Kalkulačka dělení výher: žetony hráčů a výhry za místa, vedle sebe ICM, chip chop a rovným dílem. */
function DealCalc() {
  const [players, setPlayers] = useState<{ name: string; chips: string }[]>(() => [1, 2, 3].map((n) => ({ name: t('statsAssist.playerN', { n }), chips: '' })));
  const [prizes, setPrizes] = useState('');
  const set = (i: number, patch: Partial<{ name: string; chips: string }>) => setPlayers((cur) => cur.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const result = dealTable(players.map((p) => ({ name: p.name.trim() || '?', chips: Number(p.chips) })), parseNumbers(prizes));
  const ready = result.lines.length === players.length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {players.map((p, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <TextInput label={t('stats.player')} value={p.name} maxLength={30} onChange={(e) => set(i, { name: e.target.value })} />
            <TextInput label={t('statsAssist.chips')} type="number" min={1} inputMode="numeric" value={p.chips} onChange={(e) => set(i, { chips: e.target.value })} />
            <Button disabled={players.length <= 2} aria-label={t('statsAssist.removePlayer')} title={t('statsAssist.removePlayer')} onClick={() => setPlayers((cur) => cur.filter((_, j) => j !== i))}>
              ✕
            </Button>
          </div>
        ))}
        <div>
          <Button disabled={players.length >= 10} onClick={() => setPlayers((cur) => [...cur, { name: t('statsAssist.playerN', { n: cur.length + 1 }), chips: '' }])}>
            {t('statsAssist.addPlayer')}
          </Button>
        </div>
      </div>
      <TextInput label={t('statsAssist.prizes')} hint={t('statsAssist.prizesHint')} value={prizes} onChange={(e) => setPrizes(e.target.value)} />
      {ready ? (
        <>
          <p className="text-sm">{t('statsAssist.dealTotal', { total: result.total.toLocaleString('cs-CZ') })}</p>
          <DataTable sortable={false} head={[t('stats.player'), t('statsAssist.chips'), t('statsAssist.deal.icm'), t('statsAssist.deal.chipChop'), t('statsAssist.deal.equal')]}>
            {result.lines.map((l, i) => (
              <tr key={i}>
                <Td>{l.name}</Td>
                <Td className="font-mono">{l.chips.toLocaleString('cs-CZ')}</Td>
                <Td className="font-mono font-bold">{l.icm.toLocaleString('cs-CZ')}</Td>
                <Td className="font-mono">{l.chipChop.toLocaleString('cs-CZ')}</Td>
                <Td className="font-mono">{l.equal.toLocaleString('cs-CZ')}</Td>
              </tr>
            ))}
          </DataTable>
          <p className="text-xs text-muted">{t('statsAssist.dealNote')}</p>
        </>
      ) : (
        <Notice>{t('statsAssist.dealFill')}</Notice>
      )}
    </div>
  );
}

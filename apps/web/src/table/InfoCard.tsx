import { useCallback, useEffect, useMemo, useState } from 'react';
import { t } from '@kb/shared';
import type { TableView } from '@kb/game-core';
import { errorText, get, post } from '../api';
import { onSocket } from '../net';
import { DealPanel } from '../pages/deal';
import { PostBountyDialog } from '../pages/bets';
import { useFold } from '../fold-state';
import { useSession } from '../session';
import { deviceId } from '../settings';
import { Button, Modal } from '../ui';
import { actionOffSm, actionTone, actionToneSm } from './buttons';
import { decideText, decideTitle } from './decide-text';
import { formatAmount, tableMoney } from './format';

export interface TournamentInfo {
  status: string;
  /** Turnaj je pozastavený (ředitelem). */
  paused?: boolean;
  /** Bublina: hraje se hand-for-hand. */
  bubble?: boolean;
  /** Stoly turnaje (víc než jeden = turnaj na více stolech). */
  tables?: unknown[];
  /** Hodiny turnaje: level, nebo přestávka a kolik ms zbývá (stav k času serveru). */
  clockKind?: 'level' | 'break' | null;
  clockMs?: number | null;
  prizePool: number;
  players: number;
  alive: number;
  payouts: { place: number; amount: number }[];
  bounty: { type: string; mode?: 'percent' | 'amount'; amount?: number; percent: number; pkoCash: number; bank: number };
  buyIn: number;
  fee: number;
  serverTime: number;
  rebuy: { enabled: boolean; cost: number; chips: number; max?: number; untilLevel?: number; holdsGame?: boolean; offlineMaxSeconds?: number };
  levelNumber?: number;
  addon: { enabled: boolean; cost: number; chips: number };
  me: { status: string | null; decideUntil: number | null; canRebuy: boolean; canAddon: boolean; addonOfferUntil?: number | null; autoAnswer?: { at: number; yes: boolean } | null; /** Kolik hráč do turnaje zaplatil celkem. */ invested?: number; canReenter: boolean };
  reentry: { enabled: boolean };
  standings: { userId: string; name?: string; decideUntil?: number | null; decideFrozen?: boolean; place: number; chips: number | null; status: string; entries?: number; rebuys?: number; addon?: boolean; head?: number | null; bounty?: number }[];
  deal: { enabled: boolean; open: boolean; done: unknown | null };
  /** Odměny na hlavu jsou v tomto turnaji povolené (obecný přepínač i přepínač turnaje); starší server údaj neposílá. */
  headBounty?: boolean;
  /** Co smí přihlášený s turnajem dělat (správa = zakladatel, ředitel, správce). */
  can?: { manage: boolean };
}

const chip = 'rounded-md border border-line bg-surface px-1.5 py-0.5 text-xs';

/** Údaje o turnaji pro boční panel; obnovují se po změně turnaje a jednou za chvíli. */
export function useTournamentInfo(tournamentId: string | null): TournamentInfo | null {
  const [tour, setTour] = useState<TournamentInfo | null>(null);
  const load = useCallback(() => {
    if (!tournamentId) return;
    get<TournamentInfo>(`/api/tournaments/${tournamentId}`)
      .then(setTour)
      .catch(() => undefined);
  }, [tournamentId]);
  useEffect(() => {
    load();
    if (!tournamentId) return;
    const off = onSocket<{ id: string }>('tournament:changed', (m) => m.id === tournamentId && load());
    const poll = setInterval(load, 15_000);
    return () => {
      off();
      clearInterval(poll);
    };
  }, [tournamentId, load]);
  return tournamentId ? tour : null;
}

/** Moje pozice v turnaji: místo mezi zbývajícími a kolik hráčů zbývá vyřadit do peněz (bubliny). */
export function positionText(tour: TournamentInfo | null, userId: string | undefined): string | null {
  if (!tour || tour.status !== 'running') return null;
  const mine = tour.standings.find((p) => p.userId === userId);
  if (!mine) return null;
  if (mine.status === 'out') return t('table.info.positionOut', { place: mine.place });
  const alive = tour.standings.filter((p) => p.status === 'playing' || p.status === 'deciding').length;
  const paid = tour.payouts.length;
  return t('table.info.position', { place: mine.place, total: alive }) + (paid > 0 ? ' · ' + (alive > paid ? t('table.info.toMoney', { n: alive - paid }) : t('table.info.inMoney')) : '');
}

/** Popis bounty v kartě O hře: jde sbalit na samotný nadpis (šetří místo), volba se pamatuje v osobním nastavení. */
function BountyFold({ line, bank }: { line: string; bank: string | null }) {
  const [open, setOpen] = useFold('stul|o-hre-bounty', true);
  return (
    <details
      className="text-xs"
      open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        if (next !== open) setOpen(next);
      }}
    >
      <summary className="cursor-pointer text-muted">{t('table.info.bounty')}</summary>
      <p>{line}</p>
      {bank && <p className="text-muted">{bank}</p>}
    </details>
  );
}

/** Základní údaje o hře: místa, prize pool, hráči, placená místa, bounty a speciální varianty. */
export function InfoBody({ view, tour, tournamentId, inBb }: { view: TableView; tour: TournamentInfo | null; tournamentId: string | null; inBb: boolean }) {
  const info = view.info;
  const { me } = useSession();
  const seated = view.seats.length;
  const money = (n: number) => tableMoney(n, info);
  const bountyByAmount = tour?.bounty.mode === 'amount';
  const bountyLine = tour
    ? tour.bounty.type === 'fixed'
      ? bountyByAmount
        ? t('table.info.bountyFixedAmount', { amount: money(tour.bounty.amount ?? 0) })
        : t('table.info.bountyFixed', { percent: tour.bounty.percent })
      : tour.bounty.type === 'pko'
        ? bountyByAmount
          ? t('table.info.bountyPkoAmount', { amount: money(tour.bounty.amount ?? 0) })
          : t('table.info.bountyPko', { percent: tour.bounty.percent })
        : tour.bounty.type === 'mystery'
          ? t('table.info.bountyMystery')
          : null
    : null;
  const running = tour?.status === 'running';
  const alive = tour?.standings.filter((p) => p.status === 'playing' || p.status === 'deciding') ?? [];
  const chipsKnown = alive.length > 0 && alive.every((p) => p.chips !== null);
  const avgStack = chipsKnown ? Math.round(alive.reduce((n, p) => n + (p.chips ?? 0), 0) / alive.length) : null;
  const position = positionText(tour, me?.user.id);

  const tags: string[] = [];
  if (info.bettingLimit === 'potLimit') tags.push(t('table.info.limitPot'));
  if (info.bettingLimit === 'fixedLimit') tags.push(t('table.info.limitFixed'));
  if ((info.ante ?? 0) > 0) tags.push(t(info.bbAnte ? 'table.info.bbAnte' : 'table.info.ante', { amount: formatAmount(info.ante!, info, inBb) }));
  if (info.straddle === 'mandatory') tags.push(t('table.info.straddleMandatory'));
  if (info.straddle === 'optional') tags.push(t('table.info.straddleOptional'));
  if ((info.runIt ?? 0) > 0) tags.push(t('table.info.runIt', { times: info.runIt! }));
  if ((info.bombPotEvery ?? 0) > 0) tags.push(t('table.info.bombPot', { n: info.bombPotEvery! }));
  if ((info.sevenTwoBb ?? 0) > 0) tags.push(t('table.info.sevenTwo', { bb: info.sevenTwoBb! }));
  if (info.rake) tags.push(t('table.info.rake', { percent: info.rake.percent }));
  if (info.jackpot !== undefined) tags.push(t('table.info.jackpot', { amount: money(info.jackpot) }));
  if (info.callClock) tags.push(t('table.info.callClock'));
  if (info.rabbitHunt) tags.push(t('table.info.rabbit'));
  if (tour?.rebuy.enabled) tags.push(t('table.info.rebuy'));
  if (tour?.addon.enabled) tags.push(t('table.info.addon'));
  if (tour?.reentry.enabled) tags.push(t('table.info.reentry'));

  return (
    <div className="flex flex-col gap-1.5 text-sm">
      {position && <p className="rounded-md bg-raised px-2 py-1 text-xs font-semibold">{position}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
        {!tournamentId && (
          <>
            <dt className="text-muted">{t('table.info.seats')}</dt>
            <dd className="text-right font-mono" title={t('table.info.seatsValue', { taken: seated, total: info.seatCount, free: Math.max(0, info.seatCount - seated) })}>
              {seated}/{info.seatCount}
            </dd>
          </>
        )}
        {tour && (
          <>
            <dt className="text-muted">{t('table.info.prizePool')}</dt>
            <dd className="text-right font-mono">{money(tour.prizePool)}</dd>
            <dt className="text-muted">{t('table.info.players')}</dt>
            <dd className="text-right font-mono">
              {tour.alive}/{tour.players}
            </dd>
            {tour.payouts.length > 0 && (
              <>
                <dt className="text-muted">{t('table.info.placesPaid')}</dt>
                <dd className="text-right font-mono">{tour.payouts.length}</dd>
              </>
            )}
            {avgStack !== null && running && (
              <>
                <dt className="text-muted">{t('table.info.avgStack')}</dt>
                <dd className="text-right font-mono">{avgStack}</dd>
              </>
            )}
          </>
        )}
      </dl>
      {tour && !bountyLine && (
        <p className="text-xs">
          <span className="text-muted">{t('table.info.bounty')}: </span>
          {t('table.info.bountyNone')}
        </p>
      )}
      {tour && bountyLine && <BountyFold line={bountyLine} bank={tour.bounty.bank > 0 ? t('table.info.bountyBank', { amount: money(tour.bounty.bank) }) : null} />}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((x) => (
            <span key={x} className={chip}>
              {x}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Odměny na hlavu: kdo je „hledaný“ a kolik za něj někdo vypsal. */
export function wantedList(view: TableView): { seat: number; userId: string; name: string; amount: number }[] {
  return view.seats
    .filter((s) => (s.wanted ?? 0) > 0)
    .map((s) => ({ seat: s.seat, userId: s.playerId, name: s.name, amount: s.wanted ?? 0 }))
    .sort((a, b) => b.amount - a.amount);
}

/** Kdo vypsal odměny na hlavu: hráč (cíl) → jména zadavatelů (bez opakování, v pořadí vypsání). */
export function postersByTarget(rows: { targetId: string; poster: string }[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of rows) {
    const names = out.get(r.targetId) ?? [];
    if (!names.includes(r.poster)) names.push(r.poster);
    out.set(r.targetId, names);
  }
  return out;
}

/** Otevřená odměna na hlavu: na koho, kdo ji vypsal, kolik a v jakém je stavu (čeká, nebo připadne vítězi). */
export interface BountyRow {
  targetId: string;
  poster: string;
  amount: number;
  status: 'open' | 'pendingWinner';
}
export interface BountyList {
  rows: BountyRow[];
  /** Co se stane s odměnou, když cílový hráč turnaj přežije (return / house / winner). */
  survivedRule: string;
}

/** Otevřené odměny v turnaji se zadavateli a stavem; obnoví se při změně sázek a odměn a při změně součtů u stolu. Bez turnaje se nic nenačítá. */
export function useBounties(tournamentId: string | null | undefined, refreshKey: string): BountyList {
  const [list, setList] = useState<BountyList>({ rows: [], survivedRule: 'return' });
  const load = useCallback(() => {
    if (!tournamentId) return;
    void get<{ bounties: BountyRow[]; survivedRule?: string }>(`/api/tournaments/${tournamentId}/bounties`)
      .then((r) => setList({ rows: r.bounties, survivedRule: r.survivedRule ?? 'return' }))
      .catch(() => undefined);
  }, [tournamentId]);
  useEffect(() => {
    load();
    return tournamentId ? onSocket<{ tournamentId: string }>('bets:changed', (m) => m.tournamentId === tournamentId && load()) : undefined;
  }, [load, tournamentId, refreshKey]);
  return list;
}

/** Zadavatelé otevřených odměn v turnaji (hráč → jména). */
function usePosters(tournamentId: string | null | undefined, refreshKey: string): Map<string, string[]> {
  const { rows } = useBounties(tournamentId, refreshKey);
  return useMemo(() => postersByTarget(rows), [rows]);
}

/**
 * Smí hráč od stolu vypsat odměnu na hlavu? V běžícím turnaji každý, kdo se ho účastnil: i ten, kdo už vypadl
 * (u stolu, kde hrál, tak nemusí kvůli odměně do okna turnaje). Divák bez účasti, skončený turnaj a turnaj
 * s vypnutými odměnami ne. Rozhoduje server.
 */
export function canPostBounty(tour: Pick<TournamentInfo, 'status' | 'me' | 'headBounty'> | null | undefined): boolean {
  return !!tour && tour.status === 'running' && tour.me.status !== null && bountiesAllowed(tour);
}

/** Smí se v turnaji vypisovat odměny na hlavu? Mimo turnaj (cash stůl) se widget řídí jen obecným přepínačem. */
export function bountiesAllowed(tour: Pick<TournamentInfo, 'headBounty'> | null | undefined): boolean {
  return tour?.headBounty !== false;
}

export function BountiesBody({ view, tour, tournamentId }: { view: TableView; tour?: TournamentInfo | null; tournamentId?: string | null }) {
  const list = wantedList(view);
  const posters = usePosters(tournamentId, list.map((w) => `${w.userId}:${w.amount}`).join(','));
  const { me } = useSession();
  const [posting, setPosting] = useState(false);
  const mineId = view.seats.find((s) => s.playerId === me?.user.id)?.seat;
  // Vypsat odměnu může účastník běžícího turnaje (i vyřazený); tlačítko je při zapnutých odměnách vždy na místě.
  const canPost = !!tournamentId && canPostBounty(tour);
  const button = tournamentId ? (
    <>
      <button className={canPost ? actionToneSm.special : actionOffSm} disabled={!canPost} onClick={() => setPosting(true)}>
        {t('bounty.post')}
      </button>
      {posting && <PostBountyDialog tournamentId={tournamentId} onClose={() => setPosting(false)} />}
    </>
  ) : null;
  if (list.length === 0)
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted">{t('table.info.noRewards')}</p>
        {button}
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
    <ul className="flex flex-col gap-1 text-sm">
      {list.map((w) => {
        const by = posters.get(w.userId)?.join(', ');
        return (
        <li key={w.seat} className="flex items-center justify-between gap-2">
          <span className="truncate" title={by ? t('table.info.rewardByTitle', { names: by }) : t('tournament.wanted')}>
            ⚑ {w.name}
            {w.seat === mineId ? ` (${t('table.info.you')})` : ''}
            {by && <span className="text-muted"> {t('table.info.rewardBy', { names: by })}</span>}
          </span>
          <span className="font-mono font-semibold">{w.amount}</span>
        </li>
        );
      })}
    </ul>
    {button}
    </div>
  );
}

/**
 * Smí hráč tlačítko dohody použít? Navrhovat smí jen ten, kdo v turnaji ještě hraje (nebo ho řídí); vyřazený hráč a divák ne.
 * Rozjednané hlasování si smí prohlédnout každý u stolu. Rozhoduje server, tady jde jen o to, aby tlačítko nic neslibovalo.
 */
export function dealButtonActive(tour: Pick<TournamentInfo, 'status' | 'deal' | 'me' | 'can'>): boolean {
  if (tour.status !== 'running' || tour.deal.done) return false;
  return tour.deal.open || tour.me.status === 'playing' || !!tour.can?.manage;
}

/** Tlačítko pro návrh dohody (turnaj, který běží, má dohodu povolenou a žádná ještě neproběhla); otevře okno s dohodou. */
export function DealButton({ tour, tournamentId }: { tour: TournamentInfo | null; tournamentId: string | null }) {
  const [open, setOpen] = useState(false);
  if (!tournamentId || !tour || !tour.deal.enabled) return null;
  // Tlačítko je v turnaji s dohodou stále na místě; jde použít, jen když turnaj běží a dohoda ještě neproběhla.
  const active = dealButtonActive(tour);
  return (
    <>
      <button className={active ? actionToneSm.special : actionOffSm} disabled={!active} onClick={() => setOpen(true)}>
        {tour.deal.done ? t('table.info.dealDone') : tour.deal.open ? t('table.info.dealOpen') : t('deal.propose')}
      </button>
      {open && (
        <Modal title={t('deal.title')} onClose={() => setOpen(false)} wide>
          <DealPanel id={tournamentId} />
        </Modal>
      )}
    </>
  );
}

/** Rebuy, add-on a re-entry přímo u stolu (vyřazený hráč v rozhodovací době je nemusí hledat na stránce turnaje). */
/** Tlačítka jsou v turnaji, který rebuy / add-on / nový vstup má, vždy na svém místě; `active` říká, jestli je hráč teď smí použít. */
export function entryActions(tour: TournamentInfo | null): { kind: 'rebuy' | 'addon' | 'reenter'; label: string; confirm: string; active: boolean }[] {
  if (!tour || tour.me.status === null) return [];
  const running = tour.status === 'running';
  const out: { kind: 'rebuy' | 'addon' | 'reenter'; label: string; confirm: string; active: boolean }[] = [];
  if (tour.rebuy.enabled) out.push({ kind: 'rebuy', label: `${t('tournament.rebuy')} (${tour.rebuy.cost})`, confirm: t('tournament.confirmRebuy', { cost: tour.rebuy.cost, chips: tour.rebuy.chips }), active: running && tour.me.canRebuy });
  if (tour.addon.enabled) out.push({ kind: 'addon', label: `${t('tournament.addon')} (${tour.addon.cost})`, confirm: t('tournament.confirmAddon', { cost: tour.addon.cost, chips: tour.addon.chips }), active: running && tour.me.canAddon });
  if (tour.reentry.enabled) out.push({ kind: 'reenter', label: `${t('tournament.reenter')} (${tour.buyIn + tour.fee})`, confirm: t('tournament.confirmRegister', { cost: tour.buyIn, fee: tour.fee }), active: running && tour.me.canReenter });
  return out;
}

export function EntryActions({ tour, tournamentId }: { tour: TournamentInfo | null; tournamentId: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = entryActions(tour);
  if (!tournamentId || list.length === 0) return null;
  return (
    <div className="contents">
      {list.map((a) => (
        <button
          key={a.kind}
          className={a.active ? (a.kind === 'reenter' ? actionToneSm.special : actionToneSm.add) : actionOffSm}
          disabled={busy || !a.active}
          onClick={async () => {
            if (!confirm(a.confirm)) return;
            setBusy(true);
            try {
              setError('');
              await post(`/api/tournaments/${tournamentId}/${a.kind}`);
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {a.label}
        </button>
      ))}
      {error && (
        <p role="alert" className="w-full text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Řádek s odpočtem automatické odpovědi. Čas určuje server (`autoAnswer.at`), stejně jako zbývající čas na rozhodnutí: `until` a `leftMs` patří k témuž okamžiku. */
function AutoHint({ auto, until, leftMs }: { auto: { at: number; yes: boolean } | null | undefined; until: number; leftMs: number }) {
  if (!auto) return null;
  const seconds = Math.max(0, Math.ceil((leftMs - (until - auto.at)) / 1000));
  return <p className="text-sm text-muted">{t('table.auto.counting', { answer: t(auto.yes ? 'table.auto.yes' : 'table.auto.no'), seconds })}</p>;
}

/** Jednorázová nabídka add-onu po skončení levelu: okno ano/ne s odpočtem. Zavře se jen odpovědí nebo vypršením času; klepnutí vedle ani Escape ho neschovají. */
export function AddonOfferDialog({ tour, tournamentId }: { tour: TournamentInfo | null; tournamentId: string | null }) {
  const until = tour?.me.addonOfferUntil ?? null;
  const [hidden, setHidden] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Zbývající čas podle hodin serveru, od okamžiku načtení.
  const base = tour && until ? { ms: until - tour.serverTime, at: Date.now() } : null;
  const baseMs = base?.ms ?? 0;
  useEffect(() => {
    if (!until) return;
    const at = Date.now();
    const tick = () => setLeft(Math.max(0, baseMs - (Date.now() - at)));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [until, baseMs]);
  if (!tour || !tournamentId || !until || hidden === until || left <= 0 || !tour.me.canAddon) return null;
  const answer = async (what: 'addon' | 'addon/decline') => {
    setBusy(true);
    try {
      setError('');
      await post(`/api/tournaments/${tournamentId}/${what}`);
      setHidden(until);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal aside locked title={t('tournament.addon')} onClose={() => setHidden(until)}>
      <div className="flex flex-col gap-3">
        <p>{t('tournament.addonOfferText', { cost: tour.addon.cost, chips: tour.addon.chips, seconds: Math.ceil(left / 1000) })}</p>
        <AutoHint auto={tour.me.autoAnswer} until={until} leftMs={left} />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button disabled={busy} onClick={() => void answer('addon/decline')}>
            {t('tournament.addonOfferNo')}
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void answer('addon')}>
            {t('tournament.addonOfferYes')}
          </Button>
        </div>
        {deviceId() !== 'phone' && <p className="text-right text-xs text-muted">{t('table.keys.offer', { yes: t('tournament.addonOfferYes') })}</p>}
      </div>
    </Modal>
  );
}

/**
 * Na co se v turnaji právě čeká (přestávka s odpočtem, pauza ředitelem, hand-for-hand na bublině, rozhodování o rebuy),
 * jako věty pro řádek s názvem turnaje u stolu; prázdné pole = nic se nečeká. `elapsedMs` je čas od načtení stavu turnaje.
 */
export function tournamentWaitLines(tour: TournamentInfo | null, myId: string | undefined, elapsedMs: number, handRunning = false): string[] {
  if (!tour || tour.status !== 'running') return [];
  const deciding = tour.standings.filter((p) => p.status === 'deciding' && p.userId !== myId);
  const onBreak = tour.clockKind === 'break' && typeof tour.clockMs === 'number';
  const paused = !!tour.paused && !onBreak;
  const bubble = !!tour.bubble && !onBreak && !paused && deciding.length === 0 && (tour.tables?.length ?? 1) > 1;
  const lines: string[] = [];
  if (onBreak) {
    const ms = Math.max(0, (tour.clockMs ?? 0) - elapsedMs);
    lines.push(t('table.break.running', { time: `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}` }));
  }
  // Pauza platí hned, ale rozehraná handa se dohraje; kdo hraje, ví, že se zastaví až po ní.
  if (paused) lines.push(handRunning ? t('table.break.pausedAfterHand') : t('table.break.paused'));
  if (bubble) lines.push(t('table.break.bubble'));
  if (deciding.length > 0) {
    const p = deciding[0]!;
    const name = p.name ?? '?';
    const left = p.decideUntil ? Math.max(0, Math.ceil((p.decideUntil - tour.serverTime - elapsedMs) / 1000)) : null;
    const text = p.decideFrozen
      ? t('table.rebuyWait.offline', { name, minutes: Math.max(1, Math.round((tour.rebuy.offlineMaxSeconds ?? 0) / 60)) })
      : left !== null
        ? t('table.rebuyWait.deciding', { name, seconds: left })
        : t('table.rebuyWait.waiting', { name });
    lines.push(text + (deciding.length > 1 ? ` ${t('table.rebuyWait.more', { n: deciding.length - 1 })}` : '') + (tour.rebuy.holdsGame === false ? ` ${t('table.rebuyWait.continues')}` : ''));
  }
  return lines;
}

/** Vypadl jsem a běží čas na rebuy / nový vstup: okno s odpočtem hned u stolu, aby o šanci nikdo nepřišel, ani když má panely schované. */
export function RebuyDecisionDialog({ tour, tournamentId }: { tour: TournamentInfo | null; tournamentId: string | null }) {
  const until = tour?.me.status === 'deciding' ? (tour.me.decideUntil ?? null) : null;
  const [hidden, setHidden] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const baseMs = tour && until ? until - tour.serverTime : 0;
  useEffect(() => {
    if (!until) return;
    const at = Date.now();
    const tick = () => setLeft(Math.max(0, baseMs - (Date.now() - at)));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [until, baseMs]);
  if (!tour || !tournamentId || !until || hidden === until || left <= 0 || !(tour.me.canRebuy || tour.me.canReenter)) return null;
  const act = async (what: 'rebuy' | 'reenter' | 'rebuy/decline') => {
    setBusy(true);
    try {
      setError('');
      await post(`/api/tournaments/${tournamentId}/${what}`);
      setHidden(until);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal aside locked title={decideTitle(tour.me)} onClose={() => setHidden(until)}>
      <div className="flex flex-col gap-3">
        <p>{decideText(tour.me, `${Math.ceil(left / 1000)} s`)}</p>
        <AutoHint auto={tour.me.autoAnswer} until={until} leftMs={left} />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={() => void act('rebuy/decline')}>
            {t('tournament.rebuyDecline')}
          </Button>
          {tour.me.canReenter && (
            <button className={actionTone.special} disabled={busy} data-default={tour.me.canRebuy ? undefined : ''} onClick={() => void act('reenter')}>
              {t('tournament.reenter')} ({tour.buyIn + tour.fee})
            </button>
          )}
          {tour.me.canRebuy && (
            <button className={actionTone.add} disabled={busy} data-default="" onClick={() => void act('rebuy')}>
              {t('tournament.rebuy')} ({tour.rebuy.cost})
            </button>
          )}
        </div>
        {deviceId() !== 'phone' && <p className="text-right text-xs text-muted">{t('table.keys.offer', { yes: tour.me.canRebuy ? t('tournament.rebuy') : t('tournament.reenter') })}</p>}
      </div>
    </Modal>
  );
}

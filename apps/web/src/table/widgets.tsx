import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode, useRef } from 'react';
import type { TableView } from '@kb/game-core';
import { t } from '@kb/shared';
import { useFeatures } from '../features';
import { SoundStrip } from '../pages/sounds';
import { useSession } from '../session';
import { saveUserSetting, useSettings } from '../settings';
import { type TournamentInfo, AddonOfferDialog, RebuyDecisionDialog, BountiesBody, InfoBody, bountiesAllowed, useTournamentInfo } from './InfoCard';
import { defaultLayout, parseLayout, toggleCollapsed, WIDGET_IDS, type Layout, type WidgetId } from './layout';
import { formatAmount } from './format';
import { useFold } from '../fold-state';
import { ClockWidget, mmss, ShowdownPrefs, WallClockRow } from './TablePanel';
import { InfoSlot } from './mobile-ui';
import { BestHand } from './BestHand';
import { useActionLog } from './actions-feed';
import { PlayersBody } from './PlayersWidget';
import { useMobileLayout } from './mobile';

export interface WidgetDef {
  title: string;
  /** Widget má co ukázat (např. „Moje handa“ jen když sedím v ruce). */
  show: boolean;
  body: ReactNode;
  badge?: number;
  /** Doplňková tlačítka v hlavičce widgetu (např. chat na celou obrazovku). */
  actions?: ReactNode;
}

interface Ctx {
  layout: Layout;
  setLayout: (next: Layout) => void;
  defs: Record<WidgetId, WidgetDef>;
  /** Místo, do kterého stůl vykresluje akce hráče (v widgetu „O hře“, nebo v pruhu pod stolem, když panel s „O hře“ není vidět). */
  setToolsSlot: (el: HTMLElement | null) => void;
  toolsSlot: HTMLElement | null;
  /** Mobilní zásuvka s informacemi o stole: místo pro sit out a volbu karet po handě. */
  setInfoSlot: (el: HTMLElement | null) => void;
  infoSlot: HTMLElement | null;
  /** Poslední události u stolu (akce hráčů, výhra, nová handa); zdroj pro widget Poslední akce i přehled na telefonu. */
  actionLog: { key: number; text: string; cards?: string[] }[];
  /** Akce se ukazují v pruhu pod stolem (telefon, vypnutý panel nebo skrytý widget „O hře“). */
  actionsInline: boolean;
  view: TableView | undefined;
  /** Údaje o turnaji (null u cash stolu). */
  tour: TournamentInfo | null;
}

const WidgetsContext = createContext<Ctx | null>(null);

export function useTableWidgets(): Ctx {
  const c = useContext(WidgetsContext);
  if (!c) throw new Error('Widgety stolu musí být uvnitř TableWidgetsProvider');
  return c;
}

/** Osobní rozložení widgetů (levý i pravý panel), synchronizované mezi zařízeními. */
function useLayoutState(): [Layout, (next: Layout) => void] {
  const values = useSettings().values;
  const raw = values['ui.tableLayout'];
  const legacyLeft = values['ui.tablePanel'];
  const legacyRight = values['ui.tableSide'];
  const layout = useMemo(() => (raw || legacyLeft || legacyRight ? parseLayout(raw, legacyLeft, legacyRight) : defaultLayout()), [raw, legacyLeft, legacyRight]);
  const set = useCallback((next: Layout) => void saveUserSetting('ui.tableLayout', JSON.stringify(next)).catch(() => undefined), []);
  return [layout, set];
}

/** Historie událostí u stolu s posuvníkem; drží se dole (nejnovější), dokud hráč neposune výš. */
function EventsList({ log }: { log: { key: number; text: string; cards?: string[] }[] }) {
  const ref = useRef<HTMLUListElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [log]);
  return (
    <ul
      ref={ref}
      className="flex max-h-48 flex-col gap-0.5 overflow-y-auto pr-1 text-sm"
      tabIndex={0}
      aria-label={t('table.widget.events')}
      onScroll={() => {
        const el = ref.current;
        if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
    >
      {log.map((l) => (
        <li key={l.key}>{l.text}</li>
      ))}
    </ul>
  );
}

export function TableWidgetsProvider({ view, tableId, inBb, chat, children }: { view: TableView | undefined; tableId: string; inBb: boolean; chat?: { body: ReactNode; unread: number; actions: ReactNode }; children: ReactNode }) {
  const [layout, setLayout] = useLayoutState();
  const [toolsSlot, setToolsSlot] = useState<HTMLElement | null>(null);
  const [infoSlot, setInfoSlot] = useState<HTMLElement | null>(null);
  const mobile = useMobileLayout();
  // „O hře“ (a v něm akce) je vidět jen když není skrytý ani jeho panel; jinak se akce ukážou pod stolem.
  const infoSide = layout.right.includes('info') ? 'right' : 'left';
  const actionsInline = layout.hidden.includes('info') || layout.hiddenSides.includes(infoSide);
  const { me } = useSession();
  const features = useFeatures();
  const info = view?.info;
  const mine = view?.seats.find((s) => s.playerId === me?.user.id);
  const tournamentId = info?.tournament ? (info.tournamentId ?? tableId) : null;
  const tour = useTournamentInfo(tournamentId);
  const actionLog = useActionLog(view, inBb, 80, tournamentId);
  // Předvolby rozbalené ve widgetu „O hře“; volba se pamatuje jako ostatní sbalitelné části.
  const [prefsOpen, setPrefsOpen] = useFold('stul|o-hre-predvolby', false);

  const defs: Record<WidgetId, WidgetDef> = {
    table: {
      title: tournamentId ? t('table.widget.clock') : t('table.widget.table'),
      show: !!info,
      // Jeden widget o stole: v turnaji hodiny turnaje (level, blindy, čas), v cash game blindy, rozsah nákupu a rake.
      body: tournamentId ? (
        <ClockWidget tournamentId={tournamentId} timeBank={mine && info?.timeBankMode && info.timeBankMode !== 'none' ? mine.timeBank : undefined} />
      ) : (
        info && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
            <WallClockRow />
            <dt className="text-muted">{t('table.widget.blinds')}</dt>
            <dd className="font-mono">
              {info.smallBlind}/{info.bigBlind}
            </dd>
            {!info.tournament && (
              <>
                <dt className="text-muted">{t('table.widget.buyIn')}</dt>
                <dd className="font-mono">
                  {formatAmount(info.minBuyIn, info, false)} – {formatAmount(info.maxBuyIn, info, false)}
                </dd>
              </>
            )}
            {mine && info.timeBankMode && info.timeBankMode !== 'none' && (
              <>
                <dt className="text-muted" title={t('table.widget.timeBankHelp')}>
                  {t('table.widget.timeBank')}
                </dt>
                <dd className="font-mono">{mmss(mine.timeBank * 1000)}</dd>
              </>
            )}
            {info.rake && (
              <>
                <dt className="text-muted">Rake</dt>
                <dd className="font-mono">{info.rake.percent} %</dd>
              </>
            )}
          </dl>
        )
      ),
    },
    // Na telefonu je kombinace i zvukové emotikony pod stolem (podle zaškrtávátek v kartě „O hře“); v informacích by byly dvakrát.
    best: {
      title: t('table.widget.best'),
      show: !!mine,
      body: view?.myBest ? <BestHand best={view.myBest} /> : <p className="text-muted">{t('table.widget.bestNone')}</p>,
    },
    // Na telefonu platí: co je zaškrtnuté v kartě „O hře“, ukazuje se pod stolem a v informacích se neopakuje; odškrtnuté se ukáže tady.
    events: {
      title: t('table.widget.events'),
      show: !!view,
      body: actionLog.length === 0 ? <p className="text-muted">{t('table.widget.eventsNone')}</p> : <EventsList log={actionLog} />,
    },
    players: {
      title: t('table.widget.players'),
      show: !!view,
      body: view && <PlayersBody view={view} tableId={tableId} tour={tour} inBb={inBb} />,
    },
    chat: { title: t('table.chat'), show: !!chat && features.chat, body: chat?.body ?? null, badge: chat?.unread, actions: chat?.actions },
    sounds: { title: t('table.widget.sounds'), show: !!mine, body: <SoundStrip target={{ kind: 'table', id: tableId }} wrap /> },
    // „O hře“ obsahuje i všechny akce hráče (stůl je vykresluje portálem do tohoto místa): malá tlačítka, aktivní barevná, neaktivní šedá.
    info: {
      title: t('table.info.title'),
      show: !!view,
      // Ozubené kolo v záhlaví rozbalí předvolby (plánované tahy, automatické odpovědi, ukazování karet); sbalený widget přitom otevře.
      // Na telefonu jsou tytéž předvolby v nastavení u stolu (⚙️ v liště), widget tam záhlaví s tlačítky nemá.
      actions: info && !mobile && (
        <button
          className="rounded-md px-1 text-sm"
          aria-label={t('table.info.prefs')}
          title={t('table.info.prefs')}
          aria-expanded={prefsOpen}
          onClick={() => {
            if (layout.collapsed.includes('info')) {
              setLayout(toggleCollapsed(layout, 'info'));
              setPrefsOpen(true);
            } else setPrefsOpen(!prefsOpen);
          }}
        >
          ⚙️
        </button>
      ),
      body: view && (
        <div className="flex flex-col gap-2">
          {prefsOpen && info && !mobile && (
            <div role="group" aria-label={t('table.info.prefs')} className="flex flex-col gap-2 rounded-md border border-line bg-raised p-2">
              <ShowdownPrefs info={info} tour={tour} expanded />
            </div>
          )}
          <InfoBody view={view} tour={tour} tournamentId={tournamentId} inBb={inBb} />
          {mobile && <InfoSlot />}
          {!actionsInline && <div ref={setToolsSlot} />}
        </div>
      ),
    },
    // Turnaj s vypnutými odměnami na hlavu widget nemá: nebylo by v něm co ukázat ani co vypsat.
    bounties: { title: t('table.info.rewards'), show: !!view && features.headBounty && bountiesAllowed(tour), body: view && <BountiesBody view={view} tour={tour} tournamentId={tournamentId} /> },
  };

  const value = useMemo<Ctx>(
    () => ({ layout, setLayout, defs, setToolsSlot, toolsSlot, setInfoSlot, infoSlot, actionLog, actionsInline, view, tour }),
    // defs se staví při každém vykreslení; kontext se tedy obnovuje s ním
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, setLayout, defs, toolsSlot, infoSlot, actionLog, actionsInline, view, tour],
  );
  void WIDGET_IDS;
  return (
    <WidgetsContext.Provider value={value}>
      {children}
      <AddonOfferDialog tour={tour} tournamentId={tournamentId} />
      <RebuyDecisionDialog tour={tour} tournamentId={tournamentId} />
    </WidgetsContext.Provider>
  );
}

/** Které panely má hráč vypnuté (čte se přímo z osobního nastavení; použitelné i mimo kontext widgetů). */
export function useHiddenSides(): { left: boolean; right: boolean } {
  const values = useSettings().values;
  return useMemo(() => {
    const l = parseLayout(values['ui.tableLayout'], values['ui.tablePanel'], values['ui.tableSide']);
    return { left: l.hiddenSides.includes('left'), right: l.hiddenSides.includes('right') };
  }, [values]);
}

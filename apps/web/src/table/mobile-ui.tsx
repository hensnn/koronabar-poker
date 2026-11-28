import { useEffect, useState, type ReactNode } from 'react';
import type { SeatView, TableView } from '@kb/game-core';
import { t } from '@kb/shared';
import { saveUserSetting, useSettings } from '../settings';
import { Button } from '../ui';
import { applyMobileGeometry, mobileScale, useLandscapePhone, useMobileOrder } from './mobile';
import { CardView } from './CardView';
import { Link } from '../router';
import { TimeStrip } from './TimerRing';
import { mmss } from './TablePanel';
import { SoundStrip } from '../pages/sounds';
import { useTableWidgets } from './widgets';
import { type MobileWidget } from './mobile-order';
import { StableBox } from './stable-box';

/**
 * Horní lišta mobilního rozložení stolu: zpět, krátký název (blindy nebo turnaj), ikony zvolené pro právě zobrazenou obrazovku
 * (zalomí se do dalšího řádku, když se nevejdou) a napevno ozubené kolo ⚙️ (všechna nastavení u stolu) a nabídka ☰ (všechny nástroje).
 */
export function MobileBar({ backTo, title, items, onSettings, onMenu }: { backTo: string; title: string; items: ReactNode[]; onSettings: () => void; onMenu: () => void }) {
  const btn = 'tk-mbar-btn relative rounded-md border border-line bg-surface';
  return (
    <div className="tk-mbar flex flex-wrap items-center gap-1" role="toolbar" aria-label={t('table.m.bar')}>
      <Link to={backTo} className="tk-mbar-btn rounded-md border border-line bg-surface text-center" aria-label={t('table.backToLobby')} title={t('table.backToLobby')}>
        ←
      </Link>
      <strong className="min-w-0 flex-1 truncate text-sm">{title}</strong>
      {items}
      <button className={btn} onClick={onSettings} aria-label={t('table.settings.title')} title={t('table.settings.title')}>
        ⚙️
      </button>
      <button className={btn} onClick={onMenu} aria-label={t('table.m.menu')} title={t('table.m.menu')}>
        ☰
      </button>
    </div>
  );
}

/** Místo v nabídce stolu, kam se vykreslují herní akce (sit out, dokoupit, odejít, dohoda…), které jinde u stolu nemají místo. */
export function ToolsSlot() {
  const { setToolsSlot } = useTableWidgets();
  return <div ref={setToolsSlot} className="flex flex-col gap-2" />;
}

/** Místo v zásuvce s informacemi o stole, kam se vykreslí sit out a volba, co s kartami po handě. */
export function InfoSlot() {
  const { setInfoSlot } = useTableWidgets();
  return <div ref={setInfoSlot} className="flex flex-col gap-2" />;
}

/**
 * Kolik řádků má na telefonu widget „Poslední události“ pod stolem (osobní nastavení). Widget má vždy právě tolik řádků,
 * ať se stalo cokoli; nesmyslná hodnota = jeden řádek.
 */
export function mobileEventLines(values: Record<string, unknown>): number {
  const n = Math.round(Number(values['ui.mobileEventLines']));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** Řádky widgetu „Poslední události“: posledních `lines` událostí doplněných prázdnými řádky, aby jich bylo vždy stejně. */
export function eventRows<T>(log: T[], lines: number): (T | null)[] {
  const last = log.slice(-lines);
  return [...last, ...Array.from({ length: Math.max(0, lines - last.length) }, () => null)];
}

/**
 * Pás mezi stolem a pevným ovládacím panelem na telefonu: widgety, které si hráč dal „pod stůl“ (Nastavení → Telefon, nebo ⇅ v informacích).
 * Pás vyplní zbytek výšky a případný přebytek se v něm posouvá; ovládací panel pod ním se tím nikdy nepohne.
 *
 * Widgety v pásu mají pevnou výšku, která nezávisí na tom, co se právě děje: časomíra si drží místo i mimo tah, kombinace má
 * vždy výšku řádku s kartami, poslední události mají vždy stejný počet řádků. Ostatní widgety (hráči, hodiny, odměny) se
 * nezmenšují (`StableBox`). Jinak by každá změna obsahu posunula všechno pod sebou.
 */
export function MobileMid({ view, mine, inBb: _inBb, offset, log, tableId }: { view: TableView; mine: SeatView | undefined; inBb: boolean; offset: number; log: { key: number; text: string }[]; tableId: string }) {
  const { defs } = useTableWidgets();
  const order = useMobileOrder();
  const landscape = useLandscapePhone();
  const lines = mobileEventLines(useSettings().values as Record<string, unknown>);
  const bestCards = view.myBest?.cards ?? [];
  const bestText = view.myBest ? t(view.myBest.key, view.myBest.params) : t('table.widget.bestNone');
  const parts: Record<MobileWidget, ReactNode> = {
    timer: (
      <div key="timer" className="kd-mid-timer">
        <TimeStrip deadline={view.deadline} offset={offset} bank={view.bankActive} own={!!mine && view.actingSeat === mine.seat} label={mine && view.actingSeat === mine.seat ? t('table.timer.mine') : view.seats.find((x) => x.seat === view.actingSeat)?.name} reserve={mine && view.info.timeBankMode && view.info.timeBankMode !== 'none' ? mmss(mine.timeBank * 1000) : undefined} />
      </div>
    ),
    best: mine && (
      <div key="best" className="flex items-center rounded-md border border-line bg-surface px-3 py-1.5 text-sm">
        {/* Karty kombinace; dokud žádná není, drží výšku řádku jedna neviditelná karta, aby řádek po flopu nevyrostl. */}
        <span className={bestCards.length > 0 ? 'mr-3 flex shrink-0 gap-0.5' : 'invisible flex w-0 shrink-0 overflow-hidden'} aria-hidden>
          {bestCards.length > 0 ? (
            bestCards.map((c) => <CardView key={c} card={c} mini still />)
          ) : (
            <span className="flex shrink-0">
              <CardView card={null} mini still />
            </span>
          )}
        </span>
        {/* Nejvýš dva řádky textu: vejdou se do výšky karet, takže se řádek nezvětší ani u dlouhého názvu kombinace. */}
        <span className="line-clamp-2 min-w-0 leading-tight" title={bestText}>
          <span className="text-muted">{t('table.widget.best')}: </span>
          <span className="font-semibold">{bestText}</span>
        </span>
      </div>
    ),
    sounds: mine && (
      <StableBox key="sounds">
        <SoundStrip target={{ kind: 'table', id: tableId }} />
      </StableBox>
    ),
    events: (
      <ul key="events" className="flex flex-col gap-0.5 rounded-md bg-raised px-2 py-1 text-xs text-muted" aria-label={t('table.m.events')}>
        {eventRows(log, lines).map((l, i) => (
          <li key={l ? l.key : `empty-${i}`} className="truncate" aria-hidden={l ? undefined : true}>
            {l ? l.text : '\u00a0'}
          </li>
        ))}
      </ul>
    ),
    players: null,
    table: null,
    bounties: null,
    info: null,
    chat: null,
  };
  // Ostatní widgety (hráči, můj stůl, odměny) se vykreslí stejně jako v zásuvce, jen v kompaktní kartě.
  for (const id of ['players', 'table', 'bounties'] as const) {
    const def = defs[id];
    parts[id] = def.show && (
      <StableBox key={id} className="rounded-md border border-line bg-surface px-2 py-1 text-sm">
        <section>
          <h3 className="text-xs font-semibold text-muted">{def.title}</h3>
          {def.body}
        </section>
      </StableBox>
    );
  }
  // Na šířku je pruh času v pravém sloupci nad ovládacím panelem, ostatní widgety pod ním.
  if (landscape) {
    const rest = order.s1.filter((id) => id !== 'timer');
    return (
      <>
        {order.s1.includes('timer') && <div className="tk-mid-top">{parts.timer}</div>}
        <div className="tk-mid flex flex-col gap-1.5">{rest.map((id) => parts[id])}</div>
      </>
    );
  }
  return <div className="tk-mid flex flex-col gap-1.5">{order.s1.map((id) => parts[id])}</div>;
}

/** Rychlá úprava měřítka prvků na stole (oddíl „Velikost a rozložení“ v nastavení u stolu): náhled je okamžitý, uloží se po puštění posuvníku. */
export function MobileScalePanel({ seatCount }: { seatCount: number }) {
  const values = useSettings().values;
  const landscape = useLandscapePhone();
  const scaleKey = landscape ? 'ui.mobileTableScaleLandscape' : 'ui.mobileTableScale';
  const saved = Number(values[scaleKey] ?? 100);
  const [v, setV] = useState(saved);
  useEffect(() => setV(saved), [saved]);
  const preview = (n: number) => {
    setV(n);
    document.documentElement.style.setProperty('--tk-mscale', String(mobileScale({ ...values, [scaleKey]: n }, seatCount, landscape)));
  };
  const commit = (n = v) => void saveUserSetting(scaleKey, n, true).catch(() => undefined);
  // Výška stolu: stejný postup (náhled hned, uložení po puštění).
  const savedH = Number(values['ui.mobileTableHeight'] ?? 100);
  const [h, setH] = useState(savedH);
  useEffect(() => setH(savedH), [savedH]);
  const previewH = (n: number) => {
    setH(n);
    applyMobileGeometry(Number(values['ui.mobileTableAspect'] ?? 85), n);
  };
  const commitH = (n = h) => void saveUserSetting('ui.mobileTableHeight', n, true).catch(() => undefined);
  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2">
        <span className="w-24 shrink-0">{t('table.scale.title')}</span>
        <input type="range" className="flex-1" min={60} max={110} step={5} value={v} aria-label={t('table.scale.title')} onChange={(e) => preview(Number(e.target.value))} onPointerUp={() => commit()} onKeyUp={() => commit()} onBlur={() => commit()} />
        <span className="w-12 text-right font-mono">{v} %</span>
      </label>
      {!landscape && (
      <>
      <label className="flex items-center gap-2">
        <span className="w-24 shrink-0">{t('table.height.title')}</span>
        <input type="range" className="flex-1" min={70} max={130} step={5} value={h} aria-label={t('table.height.title')} onChange={(e) => previewH(Number(e.target.value))} onPointerUp={() => commitH()} onKeyUp={() => commitH()} onBlur={() => commitH()} />
        <span className="w-12 text-right font-mono">{h} %</span>
      </label>
      <p className="-mt-2 text-xs text-muted">{t('table.height.hint')}</p>
      </>
      )}
      <label className="flex items-start gap-2 text-sm" title={t('settings.ui.mobileAutoShrink.help')}>
        <input type="checkbox" role="switch" className="mt-1" checked={values['ui.mobileAutoShrink'] !== false} onChange={(e) => void saveUserSetting('ui.mobileAutoShrink', e.target.checked, true).catch(() => undefined)} />
        <span>{t('settings.ui.mobileAutoShrink.label')}</span>
      </label>
      <p className="text-sm text-muted">{t('table.scale.now', { pct: Math.round(mobileScale({ ...values, [scaleKey]: v }, seatCount, landscape) * 100), seats: seatCount })}</p>
      <div>
        <Button
          onClick={() => {
            preview(100);
            commit(100);
            previewH(100);
            commitH(100);
          }}
        >
          {t('table.scale.reset')}
        </Button>
      </div>
    </div>
  );
}

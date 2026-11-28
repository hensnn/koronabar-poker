import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { t } from '@kb/shared';
import { resolveFor } from '../settings';
import { fireSfx, statusSfxDelay, statusSfxDue } from './sfx';

/** Který status se předává: koruna chipleadera, nebo podběrák nejlepšího lovce bounty. */
export type StatusKind = 'crown' | 'net';

/** Právě běžící převzetí trofeje: od koho (null = dosud ji nikdo neměl), ke komu a jak dlouho animace trvá. */
export interface Takeover {
  key: number;
  kind: StatusKind;
  from: string | null;
  to: string;
  ms: number;
}

/**
 * Délka animace převzetí trofeje v milisekundách podle osobního nastavení; 0 = bez animace (vypnutá, vypnuté animace
 * událostí, omezený pohyb, nebo nesmyslná hodnota). Trofej se pak u nového držitele objeví rovnou.
 */
export function takeoverMs(values: Record<string, unknown>): number {
  if (values['ui.statusTakeover'] === false || values['ui.eventAnimations'] === false || values['ui.reducedMotion'] === true) return 0;
  const ms = Number(values['ui.statusTakeoverMs']);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/**
 * Průběh změny držitele statusu u stolu: `ready` říká, že údaje turnaje už dorazily (první stav se jen zapamatuje).
 * Status se mění na konci handy, kdy hraje znělka výhry nebo vyřazení, proto zvuk i animace začnou až se zpožděním z nastavení;
 * do té doby má trofej dosavadní držitel. Během animace ji u jména nemá nikdo (letí přes stůl), po ní nový držitel.
 * Další změna dřív, než předchozí doběhne, ji zruší (zazní a ukáže se jen ta poslední).
 *
 * Vrací `shown` (kdo má trofej u jména právě teď) a `takeover` (běžící animace, jinak null).
 */
export function useStatusTakeover(kind: StatusKind, holderId: string | null, ready: boolean): { shown: string | null; takeover: Takeover | null } {
  const [shown, setShown] = useState<string | null>(null);
  const [takeover, setTakeover] = useState<Takeover | null>(null);
  const prev = useRef<string | null | undefined>(undefined);
  const timers = useRef<number[]>([]);
  const counter = useRef(0);
  const clear = () => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  };
  useEffect(() => {
    if (!ready) return;
    const before = prev.current;
    const due = statusSfxDue(before, holderId);
    prev.current = holderId;
    clear();
    setTakeover(null);
    if (!due || holderId === null) {
      setShown(holderId);
      return;
    }
    setShown(before ?? null);
    const values = resolveFor().values as Record<string, unknown>;
    const start = () => {
      fireSfx(kind);
      const ms = takeoverMs(values);
      if (ms <= 0) {
        setShown(holderId);
        return;
      }
      setShown(null);
      setTakeover({ key: ++counter.current, kind, from: before ?? null, to: holderId, ms });
      timers.current.push(
        window.setTimeout(() => {
          setTakeover(null);
          setShown(holderId);
        }, ms),
      );
    };
    timers.current.push(window.setTimeout(start, statusSfxDelay(values)));
    // `clear` only touches refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, holderId, ready]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => clear, []);
  return { shown, takeover };
}

type Pos = { left: number; top: number };

/**
 * Animace převzetí trofeje nad stolem: trofej se zvedne od dosavadního držitele (nebo se zjeví uprostřed), zvětší se doprostřed
 * stolu se září a jménem nového držitele a doletí k jeho místu, kde dosedne s kruhem. Když nový držitel sedí u jiného stolu,
 * trofej po ukázání odletí nahoru. Polohy jsou v procentech stolu a předávají se do CSS proměnných.
 */
export function StatusTakeoverFx({ takeovers, posOf, nameOf, icons }: { takeovers: (Takeover | null)[]; /** Místo hráče u tohoto stolu (null = nesedí tu). */ posOf: (userId: string) => Pos | null; nameOf: (userId: string) => string; icons: Record<StatusKind, ReactNode> }) {
  const active = takeovers.filter((x): x is Takeover => x !== null);
  if (active.length === 0) return null;
  return (
    <div className="kd-takeover-layer pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {active.map((a) => {
        const from = a.from ? posOf(a.from) : null;
        const to = posOf(a.to);
        const vars: Record<string, string> = { '--kd-takeover-ms': `${a.ms}ms` };
        if (from) {
          vars['--kd-from-left'] = `${from.left}%`;
          vars['--kd-from-top'] = `${from.top}%`;
        }
        if (to) {
          vars['--kd-to-left'] = `${to.left}%`;
          vars['--kd-to-top'] = `${to.top}%`;
        }
        return (
          <div key={`${a.kind}-${a.key}`} className="kd-takeover" data-kind={a.kind} data-away={to ? undefined : ''} style={vars as CSSProperties}>
            <span className="kd-takeover-rays" aria-hidden="true" />
            <span className="kd-takeover-trophy" aria-hidden="true">
              {icons[a.kind]}
            </span>
            <p role="status" className="kd-takeover-caption rounded-md border border-accent bg-surface px-3 py-1 text-center shadow-lg">
              <span className="block text-xs text-muted">{t(a.kind === 'crown' ? 'table.takeover.crown' : 'table.takeover.net')}</span>
              <span className="block text-base font-extrabold text-accent">{nameOf(a.to)}</span>
            </p>
            {to && <span className="kd-takeover-ring rounded-full border-2 border-accent" aria-hidden="true" />}
          </div>
        );
      })}
    </div>
  );
}

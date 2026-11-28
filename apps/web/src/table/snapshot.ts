import type { TableView } from '@kb/game-core';
import { t } from '@kb/shared';
import { formatAmount, seatPosition } from './format';

/**
 * Snímek situace u stolu: z pohledu, který hráč právě má, se sestaví popis scény (kdo sedí kde, žetony, sázky, board, pot)
 * a ten se vykreslí do obrázku (`snapshot-draw.ts`). Obrázek si hráč uloží, nebo ho pošle do chatu stolu.
 *
 * Do scény se dostane jen to, co pohled obsahuje, tedy nic skrytého: cizí karty jen tehdy, když je stůl ukázal. Vlastní
 * karty jsou na volbě hráče, ale do chatu se během rozehrané handy nepošlou nikdy (viz `ownCardsAllowed`): ostatní u stolu
 * by se z nich dozvěděli, co držím, dřív než handa skončí.
 */
export interface SnapshotSeat {
  seat: number;
  name: string;
  stack: string;
  /** Sázka v tomto kole (null = nic nevsadil). */
  bet: string | null;
  state: 'active' | 'folded' | 'allIn' | 'out';
  /** Poloha v procentech stolu (stejná jako na obrazovce). */
  left: number;
  top: number;
  dealer: boolean;
  mine: boolean;
  acting: boolean;
  /** Karty: kód karty, nebo null = rub. Prázdné = hráč karty nemá. */
  cards: (string | null)[];
  /** Výhra v právě skončené handě. */
  won: string | null;
}

export interface SnapshotScene {
  title: string;
  subtitle: string;
  board: string[];
  pot: string;
  seats: SnapshotSeat[];
}

/** Hraje se právě handa, jejíž výsledek stůl ještě neukázal? */
export function handRunning(view: Pick<TableView, 'handId' | 'winners'>): boolean {
  return view.handId !== null && view.winners === null;
}

/**
 * Smí být na snímku moje karty? Na obrázku jen pro mě (uložení) ano, když si to přeju. Na obrázku do chatu jen mimo
 * rozehranou handu: během ní by šlo o předání informace ostatním hráčům.
 */
export function ownCardsAllowed(view: Pick<TableView, 'handId' | 'winners'>, wanted: boolean, forChat: boolean): boolean {
  return wanted && !(forChat && handRunning(view));
}

const STATE: Record<string, SnapshotSeat['state']> = { active: 'active', allIn: 'allIn', folded: 'folded' };

export function snapshotScene(view: TableView, opts: { ownCards: boolean; inBb: boolean; title: string; when: string; viewerSeat: number }): SnapshotScene {
  const money = (n: number) => formatAmount(n, view.info, opts.inBb);
  const seats = view.seats.map((s): SnapshotSeat => {
    const mine = view.viewerSeat !== null && s.seat === view.viewerSeat;
    const pos = seatPosition(s.seat, opts.viewerSeat, view.info.seatCount);
    // Vlastní karty jen na přání; cizí jen ty, které stůl ukázal (showdown, dobrovolné ukázání), jinak rub.
    const shown: (string | null)[] | null = mine ? (opts.ownCards ? s.cards : null) : (s.cards ?? (s.exposed && s.exposed.some((c) => c !== null) ? s.exposed : null));
    const cards = shown ?? (s.hasCards ? [null, null] : []);
    const won = view.winners?.filter((w) => w.seat === s.seat).reduce((n, w) => n + w.amount, 0) ?? 0;
    return {
      seat: s.seat,
      name: s.name,
      stack: money(s.stack),
      bet: s.bet > 0 ? money(s.bet) : null,
      state: STATE[s.status] ?? 'out',
      left: pos.left,
      top: pos.top,
      dealer: view.buttonSeat === s.seat,
      mine,
      acting: view.actingSeat === s.seat,
      cards,
      won: won > 0 ? `+${money(won)}` : null,
    };
  });
  const street = view.street && handRunning(view) ? ` · ${view.street}` : '';
  return {
    title: opts.title,
    subtitle: `${t('table.snapshot.hand', { n: view.handNumber })}${street} · ${view.info.smallBlind}/${view.info.bigBlind} · ${opts.when}`,
    board: [...view.board],
    pot: `${t('table.pot')}: ${money(view.totalPot)}`,
    seats,
  };
}

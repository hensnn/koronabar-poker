import type { TableView } from '@kb/game-core';

/**
 * Karty označené předem k ukázání: hráč si během handy klepnutím označí jednu nebo obě své karty a ty se ostatním
 * ukážou samy ve chvíli, kdy to pravidla stolu dovolí (po handě bez showdownu). Označení je jen v prohlížeči hráče:
 * server ani soupeři se o něm nedozvědí dřív, než se karta opravdu ukáže. Platí jen pro handu, ve které vzniklo.
 */
export interface ShowMark {
  handId: string;
  cards: [boolean, boolean];
}

/** Které karty jsou označené v dané handě (označení z jiné handy neplatí). */
export function marksFor(mark: ShowMark | null, handId: string | null | undefined): [boolean, boolean] {
  return mark && handId && mark.handId === handId ? mark.cards : [false, false];
}

/** Přepne označení jedné karty v dané handě; bez označené karty se vrací null. */
export function toggleMark(mark: ShowMark | null, handId: string, i: 0 | 1): ShowMark | null {
  const now = marksFor(mark, handId);
  const cards: [boolean, boolean] = [i === 0 ? !now[0] : now[0], i === 1 ? !now[1] : now[1]];
  return cards[0] || cards[1] ? { handId, cards } : null;
}

/** Co se má ukázat: obě karty, jedna z nich, nebo nic. Už ukázaná karta se znovu neposílá. */
export function markToSend(cards: readonly [boolean, boolean], exposed?: readonly (unknown | null)[] | null): 'both' | 0 | 1 | null {
  const first = cards[0] && !exposed?.[0];
  const second = cards[1] && !exposed?.[1];
  return first && second ? 'both' : first ? 0 : second ? 1 : null;
}

/**
 * Smí hráč právě teď dobrovolně ukázat karty? Po skončené handě, když je u stolu ukazování karet povolené a karty má:
 * bez showdownu kdokoli, po showdownu jen složený hráč u stolu, který to dovoluje. Rozhoduje server, tady jde o to,
 * kdy nabídku ukázat (a kdy poslat předem označené karty).
 */
export function canShowCardsNow(view: TableView, userId: string | undefined): boolean {
  const mine = view.seats.find((s) => s.playerId === userId);
  if (!view.winners || !mine?.hasCards || !view.info.showCards) return false;
  const showdown = view.seats.some((s) => s.playerId !== userId && s.cards);
  return !showdown || (!!view.info.showCardsFolded && mine.status === 'folded');
}

/** Jde si teď karty označit? V rozehrané handě u stolu s povoleným ukazováním karet, dokud karty držím. */
export function canMarkCards(view: TableView, userId: string | undefined): boolean {
  const mine = view.seats.find((s) => s.playerId === userId);
  return !!view.handId && view.winners === null && !!mine?.hasCards && !!mine.cards && !!view.info.showCards;
}

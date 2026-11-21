/**
 * Nejlepší bounty hunter turnaje: jediný hráč ve hře, který zatím získal na bounty nejvíc. Dokud nikdo nic nezískal,
 * nebo je jich na prvním místě víc, se nikdo neoznačuje (stejně jako u koruny chipleadera).
 */
export function bountyHunterOf(standings: { userId: string; status: string; bounty?: number }[] | undefined): string | null {
  const alive = (standings ?? []).filter((p) => (p.status === 'playing' || p.status === 'deciding') && (p.bounty ?? 0) > 0);
  if (alive.length === 0) return null;
  const top = Math.max(...alive.map((p) => p.bounty!));
  const best = alive.filter((p) => p.bounty === top);
  return best.length === 1 ? best[0]!.userId : null;
}

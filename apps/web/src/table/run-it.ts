/** Stav jednoho hlasujícího při hlasování o run it twice: souhlasí, nesouhlasí, ještě neodpověděl, nestihl odpovědět. */
export type VoteMark = 'yes' | 'no' | 'wait' | 'silent';

/** Symbol ke stavu hlasujícího (stejný v okně hlasování, ve výsledku i u sedadla). */
export const VOTE_ICON: Record<VoteMark, string> = { yes: '👍', no: '🙅', wait: '🤔', silent: '😴' };

interface Voter {
  userId: string;
  vote: boolean | null;
}

/** Stav hlasujícího: dokud hlasování běží, kdo neodpověděl, „přemýšlí“; po uzavření „nestihl“. */
export function voteMark(voter: Voter, open: boolean): VoteMark {
  return voter.vote === true ? 'yes' : voter.vote === false ? 'no' : open ? 'wait' : 'silent';
}

/** Hlasující pod sebou se jménem a stavem, v pořadí sedadel u stolu (kdo u stolu už nesedí, jde na konec). */
export function voteRows(voters: readonly Voter[], open: boolean, seats: readonly { seat: number; playerId: string; name: string }[]): { userId: string; name: string; mark: VoteMark }[] {
  const seatOf = (id: string) => seats.find((s) => s.playerId === id);
  return voters
    .map((v) => ({ userId: v.userId, name: seatOf(v.userId)?.name ?? '?', mark: voteMark(v, open), order: seatOf(v.userId)?.seat ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.order - b.order)
    .map(({ userId, name, mark }) => ({ userId, name, mark }));
}

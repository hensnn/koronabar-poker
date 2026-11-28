import { describe, expect, it } from 'vitest';
import { arrivedSince, type Message } from './chat-store';

const msg = (id: number, threadId: number | null = null): Message => ({ id, channelId: 'c', userId: 'u', nickname: 'N', body: String(id), replyTo: null, system: false, mentions: [], createdAt: '', editedAt: null, deleted: false, pinned: false, reactions: {}, image: null, threadId });

describe('chat: zprávy došlé během načítání historie', () => {
  it('novější zprávy, než vrátila historie, zůstanou (vlastní právě odeslaná zpráva nezmizí)', () => {
    expect(arrivedSince([msg(1), msg(2), msg(7)], [msg(1), msg(2), msg(5)], false).map((m) => m.id)).toEqual([7]);
  });
  it('co historie obsahuje, se nezdvojí; bez dřívějších zpráv nic nepřidá', () => {
    expect(arrivedSince([msg(1), msg(2)], [msg(1), msg(2)], false)).toEqual([]);
    expect(arrivedSince(undefined, [msg(1)], false)).toEqual([]);
  });
  it('prázdná historie: všechno, co mezitím došlo, zůstane', () => {
    expect(arrivedSince([msg(3)], [], false).map((m) => m.id)).toEqual([3]);
  });
  it('v kanálu s vlákny odpověď do hlavní řady nepatří', () => {
    expect(arrivedSince([msg(8, 2), msg(9)], [msg(5)], true).map((m) => m.id)).toEqual([9]);
  });
});

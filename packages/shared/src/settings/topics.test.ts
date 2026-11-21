import { describe, expect, it } from 'vitest';
import { createDefaultRegistry, homeTopics, isLegacyMobileKey, PERSONAL_QUICK, PERSONAL_TOPICS, scopeAllowed, t, TABLE_QUICK, topicKeys, topicOf, usefulOnKind } from '../index.js';

const reg = createDefaultRegistry();
const personal = reg.all().filter((d) => !d.secret && scopeAllowed(d.scopes, 'user') && !isLegacyMobileKey(d.key));

describe('témata osobního nastavení', () => {
  it('každé osobní nastavení je právě v jednom tématu a žádné téma není prázdné', () => {
    const seen = new Map<string, number>();
    for (const topic of PERSONAL_TOPICS) {
      const keys = topicKeys(reg, topic);
      expect(keys.length, topic).toBeGreaterThan(0);
      for (const k of keys) seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    expect(seen.size).toBe(personal.length);
    expect([...seen.values()].every((n) => n === 1)).toBe(true);
  });

  it('nastavení jsou tam, kde je hráč čeká', () => {
    expect(topicOf('ui.planFold')).toBe('table');
    expect(topicOf('ui.showdownLosing')).toBe('table');
    expect(topicOf('ui.hideMyCards')).toBe('table');
    expect(topicOf('ui.sfxEnabled')).toBe('sound');
    expect(topicOf('announcer.mute')).toBe('sound');
    expect(topicOf('sounds.volume')).toBe('sound');
    expect(topicOf('email.notifyTournament')).toBe('notify');
    expect(topicOf('push.chatDm')).toBe('notify');
    expect(topicOf('ui.themeId')).toBe('look');
    expect(topicOf('ui.dealAnimation')).toBe('look');
    expect(topicOf('ui.mobileCompactSeats')).toBe('phone');
    expect(topicOf('ui.hotkeyFold')).toBe('desktop');
    expect(topicOf('ui.scaleLock')).toBe('desktop');
    expect(topicOf('ui.tablePanelWidth')).toBe('desktop');
    // paměť rozhraní se mezi běžná nastavení neplete
    for (const k of ['ui.foldState', 'ui.adminLast', 'ui.tableLayout', 'ui.tablePanel', 'ui.tableSide', 'ui.mobileOrder', 'ui.sizeProfiles']) expect(topicOf(k), k).toBe('advanced');
    // neznámý (budoucí) klíč je nastavení hry u stolu
    expect(topicOf('ui.neco.noveho')).toBe('table');
  });

  it('úvodní obrazovka má šest témat: společná, vlastní zařízení a Pokročilé', () => {
    expect(homeTopics('phone')).toEqual(['table', 'sound', 'notify', 'look', 'phone', 'advanced']);
    expect(homeTopics('desktop')).toEqual(['table', 'sound', 'notify', 'look', 'desktop', 'advanced']);
  });

  it('rychlé nastavení u stolu: existující osobní přepínače, které na daném zařízení dávají smysl', () => {
    for (const kind of ['phone', 'desktop'] as const) {
      expect(TABLE_QUICK[kind].length).toBeGreaterThan(2);
      for (const k of TABLE_QUICK[kind]) {
        expect(reg.get(k)?.type, k).toBe('bool');
        expect(personal.some((d) => d.key === k), k).toBe(true);
        expect(usefulOnKind(kind, k), `${kind}: ${k}`).toBe(true);
      }
    }
  });

  it('karta Rychlé obsahuje existující osobní přepínače a každé téma má český název a popis', () => {
    for (const k of PERSONAL_QUICK) {
      expect(reg.get(k)?.type, k).toBe('bool');
      expect(personal.some((d) => d.key === k), k).toBe(true);
    }
    for (const topic of PERSONAL_TOPICS) {
      expect(t(`settings.topic.${topic}`), topic).not.toBe(`settings.topic.${topic}`);
      expect(t(`settings.topic.${topic}.help`), topic).not.toBe(`settings.topic.${topic}.help`);
    }
  });
});

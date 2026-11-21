import { describe, expect, it } from 'vitest';
import { createDefaultRegistry, isVisible, LINK_PAGES, type SettingValues } from '@kb/shared';
import { blockingIssues, hiddenDependents, outsideLink } from './SettingsForm';

const reg = createDefaultRegistry();
const all = { global: true, templates: true };
const none = { global: false, templates: false };

describe('proklik na nastavení mimo tento formulář', () => {
  it('osobní nastavení vede na stránku Osobní nastavení (i pro hráče bez práv)', () => {
    expect(outsideLink(reg.get('ui.showChipLabelAtTable')!, '/admin/nastaveni', none)).toMatchObject({ to: '/nastaveni?nastaveni=ui.showChipLabelAtTable' });
  });
  it('globální nastavení vede do Globálního nastavení, herní parametr do Šablon; bez práv nikam', () => {
    expect(outsideLink(reg.get('economy.currencySymbol')!, '/nastaveni', all)).toMatchObject({ to: '/admin/nastaveni?nastaveni=economy.currencySymbol' });
    expect(outsideLink(reg.get('table.bigBlind')!, '/admin/nastaveni', all)).toMatchObject({ to: '/admin/sablony' });
    expect(outsideLink(reg.get('economy.currencySymbol')!, '/nastaveni', none)).toBeNull();
    expect(outsideLink(reg.get('table.bigBlind')!, '/admin/nastaveni', none)).toBeNull();
  });
  it('na stránku, kde už jsem, se neodkazuje', () => {
    expect(outsideLink(reg.get('economy.currencySymbol')!, '/admin/nastaveni', all)).toBeNull();
    expect(outsideLink(reg.get('ui.showChipLabelAtTable')!, '/nastaveni', all)).toBeNull();
  });
  it('osobní nastavení v jiném tématu (nebo z plochého výpisu) se otevře odkazem na téže stránce; globální tak ne', () => {
    expect(outsideLink(reg.get('ui.showChipLabelAtTable')!, '/nastaveni', none, { samePage: true })).toMatchObject({ to: '/nastaveni?nastaveni=ui.showChipLabelAtTable' });
    expect(outsideLink(reg.get('economy.currencySymbol')!, '/admin/nastaveni', all, { samePage: true })).toBeNull();
  });
});

describe('stránky, na které nastavení odkazuje', () => {
  it('každá stránka Správy z prokliků ve Správě opravdu existuje', async () => {
    const src = (await import('node:fs')).readFileSync(new URL('../pages/admin/index.tsx', import.meta.url), 'utf8');
    for (const path of Object.keys(LINK_PAGES)) if (path.startsWith('/admin')) expect(src.includes(`path: '${path}'`), path).toBe(true);
  });
});

describe('schované závislé volby', () => {
  const presentFor = (values: SettingValues, kind?: 'cash' | 'tournament') => new Set(reg.all().filter((d) => isVisible(reg, d.key, values, kind)).map((d) => d.key));
  it('vypnutý přepínač hlásí, kolik voleb se po zapnutí ukáže; zapnutý nic', () => {
    const off = { ...reg.defaults(), 'tournament.rebuyEnabled': false } as SettingValues;
    const hidden = hiddenDependents(reg, () => true, presentFor(off, 'tournament'), 'tournament');
    expect(hidden.get('tournament.rebuyEnabled')).toBeGreaterThan(2);
    const on = { ...off, 'tournament.rebuyEnabled': true } as SettingValues;
    const shown = hiddenDependents(reg, () => true, presentFor(on, 'tournament'), 'tournament');
    // po zapnutí zůstanou schované nejvýš volby, které závisejí až na dalších přepínačích uvnitř
    expect(shown.get('tournament.rebuyEnabled') ?? 0).toBe(0);
  });
  it('nepočítá volby, které do formuláře nepatří (jiný druh hry, nepovolená vrstva)', () => {
    const values = { ...reg.defaults(), 'special.sevenTwoBonus': false } as SettingValues;
    expect(hiddenDependents(reg, () => true, presentFor(values, 'tournament'), 'tournament').has('special.sevenTwoBonus')).toBe(false);
    expect(hiddenDependents(reg, () => false, presentFor(values, 'cash'), 'cash').size).toBe(0);
  });
});

describe('chyby, které brání uložení', () => {
  it('nesou text a nastavení, kterých se týkají; chyby nezměněných hodnot neblokují', () => {
    const issues = [
      { keys: ['a.x', 'a.y'], messageKey: 'settings.changed', params: {} },
      { keys: ['b.z'], messageKey: 'settings.changed', params: {} },
    ];
    const out = blockingIssues(issues as never, ['a.y']);
    expect(out).toHaveLength(1);
    expect(out[0]!.keys).toEqual(['a.x', 'a.y']);
    expect(typeof out[0]!.text).toBe('string');
  });
});

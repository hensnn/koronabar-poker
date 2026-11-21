import { describe, expect, it } from 'vitest';
import { createDefaultRegistry, LINK_PAGES } from '@kb/shared';
import { outsideLink } from './SettingsForm';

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
});

describe('stránky, na které nastavení odkazuje', () => {
  it('každá stránka Správy z prokliků ve Správě opravdu existuje', async () => {
    const src = (await import('node:fs')).readFileSync(new URL('../pages/admin/index.tsx', import.meta.url), 'utf8');
    for (const path of Object.keys(LINK_PAGES)) if (path.startsWith('/admin')) expect(src.includes(`path: '${path}'`), path).toBe(true);
  });
});

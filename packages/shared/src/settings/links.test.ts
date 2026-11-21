import { describe, expect, it } from 'vitest';
import { createDefaultRegistry, helpKey, isPageLink, labelKey, LINK_PAGES, SETTING_LINKS, settingLinks, t } from '../index.js';

const reg = createDefaultRegistry();

describe('prokliky v nastavení', () => {
  it('každý proklik vede na existující nastavení nebo na známou stránku a nikdy sám na sebe', () => {
    const bad: string[] = [];
    for (const [from, targets] of Object.entries(SETTING_LINKS)) {
      if (!reg.get(from)) bad.push(`${from}: zdroj neexistuje`);
      for (const target of targets) {
        if (target === from) bad.push(`${from}: odkaz sám na sebe`);
        else if (isPageLink(target) ? !(target in LINK_PAGES) : !reg.get(target)) bad.push(`${from} -> ${target}: cíl neexistuje`);
      }
      if (new Set(targets).size !== targets.length) bad.push(`${from}: cíl dvakrát`);
    }
    expect(bad).toEqual([]);
  });

  it('každá stránka má český název', () => {
    for (const [path, key] of Object.entries(LINK_PAGES)) expect(t(key), path).not.toBe(key);
  });

  it('závislost v jiné kartě se doplní sama, oběma směry; závislost ve stejné skupině ne', () => {
    // time.showCardsMs (Časování) závisí na special.showCards (Speciální prvky)
    expect(settingLinks(reg, 'time.showCardsMs')).toContain('special.showCards');
    expect(settingLinks(reg, 'special.showCards')).toContain('time.showCardsMs');
    // table.chipLabel leží hned pod table.showChipLabel
    expect(settingLinks(reg, 'table.chipLabel')).not.toContain('table.showChipLabel');
    expect(settingLinks(reg, 'neexistuje')).toEqual([]);
  });

  it('ručně zapsané prokliky zůstávají v pořadí a bez opakování', () => {
    expect(settingLinks(reg, 'time.potToWinnerMs')).toEqual(['time.showdownMs', 'time.betweenHandsMs']);
    for (const d of reg.all()) {
      const links = settingLinks(reg, d.key);
      expect(new Set(links).size, d.key).toBe(links.length);
      expect(links, d.key).not.toContain(d.key);
    }
  });

  // Hlídá, aby se na proklik nezapomnělo: nápověda, která doslova jmenuje jiné nastavení nebo stránku Správy, ho musí mít.
  it('nápověda, která jmenuje stránku Správy, má proklik na stránku', () => {
    const missing: string[] = [];
    for (const d of reg.all()) {
      const help = t(helpKey(d.key));
      if (!/Správa →|v sekci Napojení ven/.test(help)) continue;
      if (!settingLinks(reg, d.key).some(isPageLink)) missing.push(d.key);
    }
    expect(missing).toEqual([]);
  });

  it('názvy cílových nastavení existují (proklik má co ukázat)', () => {
    for (const targets of Object.values(SETTING_LINKS)) for (const target of targets) if (!isPageLink(target)) expect(t(labelKey(target)), target).not.toBe(labelKey(target));
  });
});

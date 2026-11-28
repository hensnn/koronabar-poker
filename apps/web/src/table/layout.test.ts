import { describe, expect, it } from 'vitest';
import { defaultLayout, LEFT_DEFAULT, moveToSide, parseLayout, reorder, RIGHT_DEFAULT, sideOf, toggleCollapsed, toggleHidden, toggleSide, WIDGET_IDS } from './layout';

const all = (l: ReturnType<typeof parseLayout>) => [...l.left, ...l.right].sort();

describe('rozložení widgetů: načtení', () => {
  it('prázdné nastavení dá výchozí rozložení (levý a pravý panel)', () => {
    const l = parseLayout('');
    expect(l.left).toEqual([...LEFT_DEFAULT]);
    expect(l.right).toEqual([...RIGHT_DEFAULT]);
    expect(l).toEqual(defaultLayout());
    expect(l.hiddenSides).toEqual([]);
  });
  it('akce hráče jsou součástí widgetu „O hře“, ne samostatné widgety', () => {
    for (const gone of ['plan', 'actions', 'deal', 'tools', 'reveal', 'hand']) expect(WIDGET_IDS as readonly string[]).not.toContain(gone);
  });
  it('rozbitý JSON nespadne', () => {
    expect(parseLayout('{nesmysl').left).toEqual([...LEFT_DEFAULT]);
  });
  it('uložené rozložení se zachová, i když je widget z pravého panelu v levém; zaniklé widgety se zahodí', () => {
    const l = parseLayout(JSON.stringify({ left: ['info', 'plan', 'players'], right: ['table', 'tools', 'bounties'], hidden: ['deal', 'sounds'], collapsed: ['plan', 'best'] }));
    expect(l.left.slice(0, 2)).toEqual(['info', 'players']);
    expect(l.right.slice(0, 2)).toEqual(['table', 'bounties']);
    expect(l.hidden).toEqual(['sounds']);
    expect(l.collapsed).toEqual(['best']);
    expect(all(l)).toEqual([...WIDGET_IDS].sort());
  });
  it('widget nikdy není ve dvou panelech a neznámé widgety se zahodí', () => {
    const l = parseLayout(JSON.stringify({ left: ['best', 'nic', 'info'], right: ['info', 'best'] }));
    expect(l.left).toContain('best');
    expect(l.right).not.toContain('best');
    expect(l.right).not.toContain('info');
    expect(all(l)).toEqual([...WIDGET_IDS].sort());
  });
  it('chybějící widget z novější verze se přidá do svého výchozího panelu za předchozí', () => {
    const l = parseLayout(JSON.stringify({ left: ['table', 'players', 'chat', 'sounds'], right: ['info', 'bounties'] }));
    expect(l.left.indexOf('best')).toBe(l.left.indexOf('table') + 1);
  });
  it('převezme dřívější nastavení levého a pravého panelu, dokud není uložené nové', () => {
    const left = JSON.stringify({ order: ['clock', 'players', 'best'], hidden: ['sounds', 'clock'], collapsed: ['best'] });
    const right = JSON.stringify({ order: ['tools', 'info'], hidden: ['deal'], collapsed: ['info'] });
    const l = parseLayout('', left, right);
    expect(l.left.indexOf('players')).toBeLessThan(l.left.indexOf('best'));
    expect(l.left).not.toContain('clock' as never);
    expect(l.right[0]).toBe('info');
    expect([...l.hidden].sort()).toEqual(['sounds']);
    expect([...l.collapsed].sort()).toEqual(['best', 'info']);
    expect(all(l)).toEqual([...WIDGET_IDS].sort());
  });
});

describe('rozložení widgetů: změny', () => {
  it('přesun do druhého panelu', () => {
    const l = moveToSide(defaultLayout(), 'players', 'right');
    expect(sideOf(l, 'players')).toBe('right');
    expect(l.right[l.right.length - 1]).toBe('players');
    expect(l.left).not.toContain('players');
    expect(moveToSide(l, 'players', 'left', 0).left[0]).toBe('players');
  });
  it('změna pořadí přeskakuje nezobrazené widgety a nepřeleze okraj', () => {
    const l = defaultLayout();
    expect(reorder(l, 'best', -1).left.slice(0, 2)).toEqual(['best', 'table']);
    expect(reorder(l, 'table', -1)).toBe(l);
    const skipped = reorder(l, 'table', 1, (id) => id === 'best');
    expect(skipped.left.slice(0, 3)).toEqual(['players', 'best', 'table']);
  });
  it('skrytí a sbalení se přepínají', () => {
    const l = toggleCollapsed(toggleHidden(defaultLayout(), 'info'), 'best');
    expect(l.hidden).toEqual(['info']);
    expect(l.collapsed).toEqual(['best']);
    expect(toggleHidden(l, 'info').hidden).toEqual([]);
  });
});

describe('vypnutí levého nebo pravého panelu', () => {
  it('panel jde vypnout i zapnout a uloží se s rozložením', () => {
    let l = toggleSide(defaultLayout(), 'right');
    expect(l.hiddenSides).toEqual(['right']);
    l = toggleSide(l, 'left');
    expect([...l.hiddenSides].sort()).toEqual(['left', 'right']);
    const back = parseLayout(JSON.stringify(l));
    expect([...back.hiddenSides].sort()).toEqual(['left', 'right']);
    expect(toggleSide(toggleSide(defaultLayout(), 'left'), 'left').hiddenSides).toEqual([]);
  });
  it('neplatné hodnoty se zahodí a vypnutí panelu nemění pořadí widgetů', () => {
    const l = parseLayout(JSON.stringify({ left: [...LEFT_DEFAULT], right: [...RIGHT_DEFAULT], hiddenSides: ['left', 'dole', 5] }));
    expect(l.hiddenSides).toEqual(['left']);
    expect(l.left).toEqual([...LEFT_DEFAULT]);
  });
});

// ---- rozmístění sedadel: počítač se nesmí změnit, plný stůl na telefonu má volný střední pás ----
import { DENSE_SEATS, DENSE_SPREAD, SEAT_LAYER_BETS, SEAT_LAYER_RAISED, seatLayers, seatPosition, seatSpread } from './format';

describe('vrstvy sedadel na telefonu (sázka vždy nad kartami souseda)', () => {
  it('sedadlo výš na stole leží vždy nad sedadlem pod ním, stejná výška má stejnou vrstvu', () => {
    for (let count = 2; count <= 10; count++)
      for (const spread of [1, DENSE_SPREAD])
        for (let viewer = 0; viewer < count; viewer++) {
          const z = seatLayers(count, viewer, spread);
          const top = (s: number) => Math.round(seatPosition(s, viewer, count, spread).top * 10);
          for (let a = 0; a < count; a++)
            for (let b = 0; b < count; b++) {
              if (top(a) < top(b)) expect(z[a]!, `${count} míst, ${a} nad ${b}`).toBeGreaterThan(z[b]!);
              if (top(a) === top(b)) expect(z[a]).toBe(z[b]);
            }
        }
  });
  it('moje místo (dole) je nejníž a žádná vrstva sedadla nedosáhne na vrstvu sázek ani zvednutého sedadla', () => {
    for (let count = 2; count <= 10; count++) {
      const z = seatLayers(count, 3 % count, 1);
      expect(z[3 % count]).toBe(1);
      expect(Math.max(...z)).toBeLessThan(SEAT_LAYER_BETS);
    }
    expect(SEAT_LAYER_BETS).toBeLessThan(SEAT_LAYER_RAISED);
  });
});

describe('rozmístění sedadel', () => {
  it('na počítači (a všude s rozprostřením 1) je to stejný ovál jako dřív', () => {
    // Hodnoty zapsané před úpravou pro telefon: zajišťují, že se vzhled na počítači nepohne.
    const round = (p: { left: number; top: number }) => [Math.round(p.left * 100) / 100, Math.round(p.top * 100) / 100];
    expect(round(seatPosition(0, 0, 9))).toEqual([50, 90]);
    expect(round(seatPosition(1, 0, 9))).toEqual([21.72, 80.64]);
    expect(round(seatPosition(2, 0, 9))).toEqual([6.67, 56.95]);
    expect(round(seatPosition(3, 0, 9))).toEqual([11.89, 30]);
    expect(round(seatPosition(4, 0, 9))).toEqual([34.95, 12.41]);
    expect(round(seatPosition(3, 0, 6))).toEqual([50, 10]);
    expect(round(seatPosition(5, 2, 6))).toEqual([50, 10]);
    for (const count of [2, 3, 6, 9, 10]) for (let s = 0; s < count; s++) expect(seatPosition(s, 0, count, 1)).toEqual(seatPosition(s, 0, count));
    expect(seatSpread(false, 9)).toBe(1);
    expect(seatSpread(false, 10)).toBe(1);
  });

  it('úsporný telefon: až plný stůl se rozprostírá, malý stůl zůstává oválem', () => {
    expect(seatSpread(true, DENSE_SEATS - 1)).toBe(1);
    expect(seatSpread(true, DENSE_SEATS)).toBe(DENSE_SPREAD);
    expect(seatSpread(true, 10)).toBe(DENSE_SPREAD);
  });

  it('plný stůl na telefonu: žádné sedadlo neleží ve středním pásu s kartami a bankem a moje místo zůstává dole', () => {
    for (const count of [7, 8, 9, 10]) {
      const spread = seatSpread(true, count);
      expect(seatPosition(0, 0, count, spread)).toEqual({ left: 50, top: 90 });
      for (let s = 0; s < count; s++) {
        const p = seatPosition(s, 0, count, spread);
        // Střední pás (karty na stole a bank) je zhruba mezi 37 a 59 % výšky stolu. Smí v něm být jen sedadlo úplně u kraje
        // (při 8 hráčích sedí dva přesně uprostřed stran), které na karty vodorovně nedosáhne.
        const atEdge = Math.abs(p.left - 50) >= 42;
        expect(p.top < 37 || p.top > 59 || atEdge, `${count} sedadel, sedadlo ${s}: left ${p.left}, top ${p.top}`).toBe(true);
        expect(p.left).toBeGreaterThanOrEqual(6);
        expect(p.left).toBeLessThanOrEqual(94);
        // vodorovná poloha se nemění; svisle se hýbou jen sedadla horní poloviny (nahoru), spodní zůstávají na oválu
        const oval = seatPosition(s, 0, count);
        expect(p.left).toBeCloseTo(oval.left, 6);
        if (oval.top >= 50) expect(p.top).toBeCloseTo(oval.top, 6);
        else expect(p.top).toBeLessThanOrEqual(oval.top);
      }
    }
  });
});

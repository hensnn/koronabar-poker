import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { computePayouts, estimateTournament, formatStructure, generateStructure, isVisible, labelKey, optionKey, parseStructure, percentsFor, roundingIssue, scopeAllowed, scaleStructure, STRUCTURE_PRESETS, t, type Level, type PayoutPreset, type SettingValue, type SettingValues } from '@kb/shared';
import { get } from '../api';
import { registry } from '../settings';
import { can, useSession } from '../session';
import { Button, Card, DataTable, Notice, NumInput, Td } from '../ui';
import { StructureDialog, type BlindStructure } from './admin/structures';

type Set = (k: string, v: SettingValue) => void;
const numCls = 'w-24';
/** Parametry, které zúžené nastavení turnaje ukazuje výš vlastními poli (v přehledu speciálních prvků se neopakují). */
const SHOWN_ABOVE = ['tournament.rebuyEnabled', 'tournament.rebuyCost', 'tournament.rebuyMax', 'tournament.addonEnabled', 'tournament.addonCost'];
const selectCls = 'rounded-sm border border-line bg-surface px-2 py-1 text-text';

/** Levely ze zadané struktury, nebo vygenerované podle cílové délky (jako to udělá server při startu). */
export function levelsFor(values: SettingValues, players: number): { levels: Level[]; generated: boolean; error: string } {
  const text = String(values['tournament.structure'] ?? '').trim();
  const byHands = values['tournament.levelMode'] === 'hands';
  const minutes = byHands ? Math.max(1, Number(values['tournament.levelHands'])) : Number(values['tournament.levelMinutes']);
  if (!text) return { levels: generateStructure({ startingStack: Number(values['tournament.startingStack']), targetMinutes: Number(values['tournament.targetMinutes']), levelMinutes: minutes, players }), generated: true, error: '' };
  try {
    return { levels: parseStructure(text), generated: false, error: '' };
  } catch {
    return { levels: [], generated: false, error: t('tournament.structureInvalid') };
  }
}

/** Tabulka levelů (ante, SB, BB) s oddělením přestávek. */
export function LevelsTable({ levels, breakEvery }: { levels: Level[]; breakEvery: number }) {
  return (
    <DataTable sortable={false} head={['#', t('rules.ante'), t('rules.sb'), t('rules.bb')]}>
      {levels.map((l, i) => (
        <tr key={i} className={breakEvery > 0 && (i + 1) % breakEvery === 0 ? 'border-b-2 border-line' : ''}>
          <Td>{i + 1}</Td>
          <Td className="font-mono">{l.ante || '–'}</Td>
          <Td className="font-mono">{l.smallBlind}</Td>
          <Td className="font-mono">{l.bigBlind}</Td>
        </tr>
      ))}
    </DataTable>
  );
}

/** Věta s odhadem délky turnaje pro daný počet hráčů. */
export function EstimateLine({ values, players }: { values: SettingValues; players: number }) {
  const e = useMemo(() => estimateTournament(values, { players }), [values, players]);
  if (e.minutes === null) return <span className="text-danger">{t('tournament.estimateNone')}</span>;
  return <span className="text-sm">{t('tournament.estimateResult', { minutes: e.minutes, from: e.range![0], to: e.range![1], levels: e.levels ?? 0 })}</span>;
}

/** Sbalitelná karta: v hlavičce název a stručné shrnutí, obsah se ukáže po rozbalení. */
function Fold({ title, summary, children }: { title: string; summary?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="kd-card rounded-lg border border-line bg-surface">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left">
        <span aria-hidden="true" className="w-4 shrink-0 text-muted">{open ? '▾' : '▸'}</span>
        <h2 className="font-heading text-lg font-bold">{title}</h2>
        {summary && <span className="min-w-0 text-sm text-muted">{summary}</span>}
      </button>
      {open && <div className="mt-3">{children}</div>}
    </section>
  );
}

/** Číselné pole s popiskem z registru nastavení. */
function NumField({ k, values, set, min = 0, label }: { k: string; values: SettingValues; set: Set; min?: number; label?: string }) {
  return (
    <label className="flex items-center gap-1 text-sm">
      {label ?? t(labelKey(k))}
      <NumInput className={numCls} min={min} value={Number(values[k])} onChange={(n) => set(k, n)} />
    </label>
  );
}

function Toggle({ k, values, set }: { k: string; values: SettingValues; set: Set }) {
  return (
    <label className="flex items-center gap-2 font-medium">
      <input type="checkbox" checked={!!values[k]} onChange={(e) => set(k, e.target.checked)} />
      {t(labelKey(k))}
    </label>
  );
}

function PayoutSelect({ values, set }: { values: SettingValues; set: Set }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      {t('basics.payoutPlaces')}
      <select className={selectCls} value={String(values['tournament.payoutPreset'])} onChange={(e) => set('tournament.payoutPreset', e.target.value)}>
        {['standard', 'wta', 'top2', 'top3', 'custom'].map((o) => (
          <option key={o} value={o}>
            {t(optionKey('tournament.payoutPreset', o))}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Hlavní nastavení turnaje na jednom místě nahoře: buy-in, rebuy (cena a počet), add-on, dělení výhry,
 * délka levelu a přestávky. Podrobnosti jsou v kartách níž a v podrobném nastavení.
 */
export function TournamentBasics({ values, set }: { values: SettingValues; set: Set }) {
  const byHands = values['tournament.levelMode'] === 'hands';
  // Speciální prvky jen jako zaškrtávátka; podrobnosti jsou v podrobném nastavení.
  const specials = registry.all().filter((d) => d.category === 'special' && d.type === 'bool' && !d.dependsOn && scopeAllowed(d.scopes as never, 'table') && isVisible(registry, d.key, values, 'tournament') && !SHOWN_ABOVE.includes(d.key));
  return (
    <Card title={t('basics.title')}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <NumField k="tournament.buyIn" values={values} set={set} label={t('basics.buyIn')} />
          <NumField k="tournament.fee" values={values} set={set} label={t('money.fee')} />
          <NumField k="tournament.startingStack" values={values} set={set} min={1} />
        </div>
        <div className="flex flex-col gap-2">
          <Toggle k="tournament.rebuyEnabled" values={values} set={set} />
          {values['tournament.rebuyEnabled'] && (
            <div className="flex flex-wrap gap-3 pl-6">
              <NumField k="tournament.rebuyCost" values={values} set={set} min={1} label={t('basics.price')} />
              <NumField k="tournament.rebuyMax" values={values} set={set} min={1} label={t('basics.maxCount')} />
            </div>
          )}
          <Toggle k="tournament.addonEnabled" values={values} set={set} />
          {values['tournament.addonEnabled'] && (
            <div className="flex flex-wrap gap-3 pl-6">
              <NumField k="tournament.addonCost" values={values} set={set} min={1} label={t('basics.price')} />
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <PayoutSelect values={values} set={set} />
        </div>
        <div className="flex flex-col gap-2">
          {byHands ? <NumField k="tournament.levelHands" values={values} set={set} min={1} label={t('structure.levelHands')} /> : <NumField k="tournament.levelMinutes" values={values} set={set} min={1} label={t('structure.levelMinutes')} />}
          <div className="flex flex-wrap gap-3">
            <NumField k="tournament.breakEveryLevels" values={values} set={set} label={t('basics.breakEvery')} />
            {Number(values['tournament.breakEveryLevels']) > 0 && <NumField k="tournament.breakMinutes" values={values} set={set} min={1} label={t('basics.breakMinutes')} />}
          </div>
          {Number(values['tournament.breakEveryLevels']) > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={values['tournament.breakRepeat'] !== false} onChange={(e) => set('tournament.breakRepeat', e.target.checked)} />
              {t('basics.breakRepeat')}
            </label>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
        <h4 className="font-medium">{t('basics.special')}</h4>
        <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {specials.map((d) => (
            <Toggle key={d.key} k={d.key} values={values} set={set} />
          ))}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          {t(labelKey('tournament.bountyType'))}
          <select className={selectCls} value={String(values['tournament.bountyType'])} onChange={(e) => set('tournament.bountyType', e.target.value)}>
            {['none', 'fixed', 'pko', 'mystery'].map((o) => (
              <option key={o} value={o}>
                {t(optionKey('tournament.bountyType', o))}
              </option>
            ))}
          </select>
        </label>
        {values['tournament.bountyType'] !== 'none' && (
          <div className="flex flex-wrap gap-3 pl-6">
            <label className="flex flex-wrap items-center gap-2 text-sm">
              {t(labelKey('tournament.bountyMode'))}
              <select className={selectCls} value={String(values['tournament.bountyMode'])} onChange={(e) => set('tournament.bountyMode', e.target.value)}>
                {['percent', 'amount'].map((o) => (
                  <option key={o} value={o}>
                    {t(optionKey('tournament.bountyMode', o))}
                  </option>
                ))}
              </select>
            </label>
            {values['tournament.bountyMode'] === 'amount' ? (
              <NumField k="tournament.bountyAmount" values={values} set={set} />
            ) : (
              <NumField k="tournament.bountyPercent" values={values} set={set} />
            )}
            {values['tournament.bountyType'] === 'pko' && <NumField k="tournament.pkoCashPercent" values={values} set={set} />}
          </div>
        )}
        <p className="text-sm text-muted">{t('basics.specialMore')}</p>
      </div>
    </Card>
  );
}

/**
 * Struktura blindů: předvolby (pomalá, standardní, turbo, hyper) podle stacku a počtu hráčů, vlastní zápis,
 * nebo – jen na přání – automatické vygenerování při startu. Náhled levelů a živý odhad délky turnaje.
 */
export function StructureEditor({ values, set }: { values: SettingValues; set: Set }) {
  const seats = Number(values['table.seats']);
  const [players, setPlayers] = useState(Math.max(2, Math.min(seats, Number(values['tournament.minPlayers']) + 3)));
  const n = Math.max(2, Math.min(seats, players || 2));
  const text = String(values['tournament.structure'] ?? '');
  const preview = useMemo(() => levelsFor(values, n), [values, n]);
  const [showPreview, setShowPreview] = useState(true);
  const mode = text.trim() ? 'custom' : 'auto';
  // Uložené struktury (Správa → Struktury blindů): při výběru se přepočítají na aktuální stack.
  const { me } = useSession();
  const [saved, setSaved] = useState<BlindStructure[]>([]);
  const [saveAs, setSaveAs] = useState(false);
  useEffect(() => {
    get<{ structures: BlindStructure[] }>('/api/structures')
      .then((d) => setSaved(d.structures))
      .catch(() => undefined);
  }, []);
  const applyPreset = (id: string) => {
    if (id === 'auto') return set('tournament.structure', '');
    if (id === 'custom') return;
    if (id.startsWith('saved:')) {
      const s = saved.find((x) => x.id === id.slice(6));
      if (!s) return;
      try {
        const stack = Number(values['tournament.startingStack']);
        const levels = scaleStructure(parseStructure(s.levels), stack > 0 && s.startingStack > 0 ? stack / s.startingStack : 1);
        set('tournament.levelMinutes', s.levelMinutes);
        set('tournament.structure', formatStructure(levels));
      } catch {
        /* neplatný zápis uložené struktury se přeskočí */
      }
      return;
    }
    const p = STRUCTURE_PRESETS.find((x) => x.id === id);
    if (!p) return;
    set('tournament.levelMinutes', p.levelMinutes);
    set('tournament.targetMinutes', p.targetMinutes);
    set('tournament.structure', formatStructure(generateStructure({ startingStack: Number(values['tournament.startingStack']), targetMinutes: p.targetMinutes, levelMinutes: p.levelMinutes, players: n })));
  };
  const generate = () => set('tournament.structure', formatStructure(levelsFor({ ...values, 'tournament.structure': '' }, n).levels));
  return (
    <Fold title={t('tournament.structure')} summary={preview.error ? undefined : <EstimateLine values={values} players={n} />}>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            {t('structure.preset')}
            <select className={selectCls} value={mode} onChange={(e) => applyPreset(e.target.value)}>
              <option value="custom">{t('structure.mode.custom')}</option>
              {STRUCTURE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {t(`structure.preset.${p.id}`, { level: p.levelMinutes, minutes: p.targetMinutes })}
                </option>
              ))}
              <option value="auto">{t('structure.mode.auto')}</option>
              {saved.length > 0 && (
                <optgroup label={t('structures.savedGroup')}>
                  {saved.map((s) => (
                    <option key={s.id} value={`saved:${s.id}`}>
                      {s.name} ({s.startingStack} / {s.levelMinutes} min)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          {can(me, 'nastaveni.globalni') && text.trim() && !preview.error && (
            <Button onClick={() => setSaveAs(true)}>{t('structures.saveAs')}</Button>
          )}
          {saveAs && (
            <StructureDialog
              base={null}
              initial={{ levels: formatStructure(preview.levels), startingStack: Number(values['tournament.startingStack']), levelMinutes: Number(values['tournament.levelMinutes']) }}
              onClose={() => setSaveAs(false)}
              onSaved={() => {
                setSaveAs(false);
                get<{ structures: BlindStructure[] }>('/api/structures')
                  .then((d) => setSaved(d.structures))
                  .catch(() => undefined);
              }}
            />
          )}
          <label className="flex items-center gap-1 text-sm">
            {t('structure.players')}
            <NumInput className="w-20" min={2} max={seats} value={players} onChange={setPlayers} />
          </label>
        </div>
        <textarea className="min-h-20 w-full rounded-sm border border-line bg-surface px-2 py-1 font-mono text-text" aria-label={t('tournament.structure')} value={text} placeholder={t('tournament.structurePlaceholder')} onChange={(e) => set('tournament.structure', e.target.value)} />
        {preview.error && <span className="text-danger">{preview.error}</span>}
        {mode === 'auto' && (
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-raised p-2">
            <span className="text-sm text-muted">{t('tournament.structureAutoHint')}</span>
            <NumField k="tournament.targetMinutes" values={values} set={set} min={10} label={t('structure.targetMinutes')} />
            <Button onClick={generate}>{t('tournament.generate')}</Button>
          </div>
        )}
        {!preview.error && (
          <p>
            <EstimateLine values={values} players={n} />
          </p>
        )}
        <div>
          <Button onClick={() => setShowPreview((v) => !v)} aria-expanded={showPreview}>
            {showPreview ? t('structure.hidePreview') : t('structure.showPreview', { n: preview.levels.length })}
          </Button>
        </div>
        {showPreview && !preview.error && (
          <>
            {preview.generated && <span className="text-sm text-muted">{t('structure.generatedNote', { n })}</span>}
            <LevelsTable levels={preview.levels} breakEvery={Number(values['tournament.breakEveryLevels'] ?? 0)} />
          </>
        )}
      </div>
    </Fold>
  );
}

/**
 * Kam jdou peníze a rozpis výplat (jako „Players / Money & Prizes“): pro zadaný počet hráčů se ukáže,
 * kolik každý zaplatí, kolik jde do poolu, herně a do fondu, celkový prize pool a výhra po místech.
 */
export function MoneyPreview({ values }: { values: SettingValues; set?: Set }) {
  const seats = Number(values['table.seats']);
  const [players, setPlayers] = useState(Math.max(2, Math.min(seats, Number(values['tournament.minPlayers']) + 3)));
  const n = Math.max(2, Math.min(seats, players || 2));
  const buyIn = Number(values['tournament.buyIn']);
  const fee = Number(values['tournament.fee']);
  const housePct = Number(values['tournament.houseCutPercent']);
  const fundPct = Number(values['tournament.fundPercent']);
  const house = Math.floor((buyIn * housePct) / 100);
  const fund = Math.floor((buyIn * fundPct) / 100);
  const perPlayer = buyIn - house - fund;
  const pool = perPlayer * n;
  const guarantee = Number(values['tournament.guarantee']);
  const overlay = Math.max(0, guarantee - pool);
  const total = Math.max(pool, guarantee);
  const payouts = useMemo(() => {
    try {
      const pct = percentsFor(values['tournament.payoutPreset'] as PayoutPreset, String(values['tournament.payoutCustom'] ?? ''), n);
      return computePayouts(total, pct, { roundTo: Number(values['tournament.payoutRoundTo']), remainder: values['tournament.payoutRemainder'] as 'first' | 'house' | 'spread' });
    } catch {
      return null;
    }
  }, [values, n, total]);
  // Volitelné upozornění (nastavení „Upozornit na příliš hrubé zaokrouhlení výher“): projde všechny možné počty hráčů a ohlásí první, kde zaokrouhlení vadí.
  const roundWarning = useMemo(() => {
    if (values['tournament.payoutRoundWarning'] !== true) return null;
    const opt = { roundTo: Number(values['tournament.payoutRoundTo']), remainder: values['tournament.payoutRemainder'] as 'first' | 'house' | 'spread' };
    try {
      for (let k = Math.max(2, Math.min(seats, Number(values['tournament.minPlayers']) || 2)); k <= seats; k++) {
        const poolK = Math.max(perPlayer * k, guarantee);
        const issue = roundingIssue(poolK, percentsFor(values['tournament.payoutPreset'] as PayoutPreset, String(values['tournament.payoutCustom'] ?? ''), k), opt);
        if (issue) return { n: k, pool: poolK, unit: opt.roundTo, ...issue };
      }
    } catch {
      return null;
    }
    return null;
  }, [values, seats, perPlayer, guarantee]);
  return (
    <>
    {roundWarning && (
      <Notice kind="warning">
        {t('money.roundWarning', {
          unit: roundWarning.unit,
          n: roundWarning.n,
          pool: roundWarning.pool,
          what: [roundWarning.emptyPlaces > 0 ? t('money.roundWarning.empty') : '', roundWarning.houseExcess > 0 ? t('money.roundWarning.house', { amount: roundWarning.houseExcess }) : ''].filter(Boolean).join(t('money.roundWarning.and')),
        })}
      </Notice>
    )}
    <Fold title={t('money.title')} summary={t('money.playerPays', { total: buyIn + fee, buyIn, fee })}>
      <div className="flex flex-col gap-3">
        <label className="flex items-center gap-1 text-sm">
          {t('structure.players')}
          <NumInput className="w-20" min={2} max={seats} value={players} onChange={setPlayers} />
        </label>
        <ul className="flex flex-col gap-1 text-sm">
          <li>{t('money.playerPays', { total: buyIn + fee, buyIn, fee })}</li>
          <li>{t('money.toPool', { amount: perPlayer, house, housePct, fund, fundPct })}</li>
          <li>
            <strong>{t('money.pool', { n, each: perPlayer, pool })}</strong>
            {guarantee > 0 && ' ' + (overlay > 0 ? t('money.guaranteeOverlay', { guarantee, overlay }) : t('money.guaranteeOk', { guarantee }))}
          </li>
          {(house > 0 || fee > 0) && <li className="text-muted">{t('money.houseTotal', { amount: (house + fee) * n })}</li>}
          {fund > 0 && <li className="text-muted">{t('money.fundTotal', { amount: fund * n })}</li>}
        </ul>
        {payouts && (
          <div>
            <h3 className="mb-1 font-medium">{t('money.payouts', { n })}</h3>
            <DataTable sortable={false} head={[t('tournament.placeShort'), t('money.amount'), '%']}>
              {payouts.amounts.map((amt, i) => (
                <tr key={i}>
                  <Td>{i + 1}.</Td>
                  <Td className="font-mono">{amt}</Td>
                  <Td className="font-mono text-muted">{total > 0 ? Math.round((amt / total) * 1000) / 10 : 0}</Td>
                </tr>
              ))}
            </DataTable>
            {payouts.toHouse > 0 && <p className="text-sm text-muted">{t('money.remainderHouse', { amount: payouts.toHouse })}</p>}
          </div>
        )}
      </div>
    </Fold>
    </>
  );
}

/**
 * Hlavní nastavení cash stolu na jednom místě nahoře (stejně jako u turnaje): blindy, ante, big blind ante,
 * straddle, buy-in, noví hráči a ostatní speciální prvky. Podrobnosti jsou v podrobném nastavení níž.
 * `allowed` skryje parametry, které se u rozehraného stolu už nesmí měnit.
 */
export function CashBasics({ values, set, allowed }: { values: SettingValues; set: Set; allowed?: (key: string) => boolean }) {
  const ok = (k: string) => allowed?.(k) ?? true;
  const straddle = !!values['table.straddleEnabled'];
  // Speciální prvky jen jako zaškrtávátka; podrobnosti jsou v podrobném nastavení.
  const specials = registry.all().filter((d) => d.category === 'special' && d.type === 'bool' && !d.dependsOn && scopeAllowed(d.scopes as never, 'table') && isVisible(registry, d.key, values, 'cash') && ok(d.key));
  const choiceField = (k: string, options: string[]) => (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      {t(labelKey(k))}
      <select className={selectCls} value={String(values[k])} onChange={(e) => set(k, e.target.value)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {t(optionKey(k, o))}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <Card title={t('basics.cashTitle')} foldId="stoly|hlavni-nastaveni-cash">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h4 className="font-medium">{t('basics.blindsHeading')}</h4>
          {ok('table.smallBlind') && <NumField k="table.smallBlind" values={values} set={set} min={1} />}
          {ok('table.bigBlind') && <NumField k="table.bigBlind" values={values} set={set} min={1} />}
          {ok('table.ante') && <NumField k="table.ante" values={values} set={set} />}
          {ok('table.bbAnte') && <Toggle k="table.bbAnte" values={values} set={set} />}
        </div>
        <div className="flex flex-col gap-2">
          <h4 className="font-medium">{t('basics.buyInHeading')}</h4>
          {ok('cash.minBuyInBb') && <NumField k="cash.minBuyInBb" values={values} set={set} min={1} />}
          {ok('cash.maxBuyInBb') && <NumField k="cash.maxBuyInBb" values={values} set={set} min={1} />}
          {ok('table.seats') && <NumField k="table.seats" values={values} set={set} min={2} />}
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
        <h4 className="font-medium">{t('basics.specialCash')}</h4>
        {ok('table.straddleEnabled') && <Toggle k="table.straddleEnabled" values={values} set={set} />}
        {straddle && (
          <div className="flex flex-wrap items-center gap-3 pl-6">
            {ok('table.straddleType') && choiceField('table.straddleType', ['utg', 'mississippi'])}
            {ok('table.straddleMultiplier') && <NumField k="table.straddleMultiplier" values={values} set={set} min={2} />}
            {ok('table.straddleMandatory') && <Toggle k="table.straddleMandatory" values={values} set={set} />}
          </div>
        )}
        {ok('table.newPlayerRule') && choiceField('table.newPlayerRule', ['waitForBb', 'postDeadBlind'])}
        {values['table.newPlayerRule'] === 'postDeadBlind' && ok('table.deadBlindBb') && (
          <div className="pl-6">
            <NumField k="table.deadBlindBb" values={values} set={set} min={1} />
          </div>
        )}
        {specials.length > 0 && (
          <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {specials.map((d) => (
              <Toggle key={d.key} k={d.key} values={values} set={set} />
            ))}
          </div>
        )}
        <p className="text-sm text-muted">{t('basics.specialMore')}</p>
      </div>
    </Card>
  );
}

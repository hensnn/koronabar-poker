import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, navigate, queryParam, useLocation } from '../router';
import { SoundLibrary } from './sounds';
import { checkContrast, resolveTokens } from '@kb/tokens';
import { useThemes } from '../theme/ThemeProvider';
import { basicKeys, homeTopics, PERSONAL_QUICK, PERSONAL_TOPICS, resolveSettings, summaryPart, t, tCount, TOPIC_SUMMARY, topicKeys, topicOf, usefulOnKind, type PersonalTopic, type SettingDef, type SettingValue } from '@kb/shared';
import { errorText, post } from '../api';
import { logout, useSession } from '../session';
import { deviceId, deviceKindOverride, loadKindLayers, resetForBoth, resetKindSetting, saveForBoth, saveKindSetting, saveUserSetting, setDeviceKindOverride, registry, useSettings } from '../settings';
import { SettingsForm } from '../settings/SettingsForm';
import { Button, Card, Notice, Spinner, Tabs, TextInput } from '../ui';
import { Guide } from './guide';
import { MobileOrderEditor } from '../table/MobileOrderEditor';
import { LimitsSection } from './limits';
import { useFeatures } from '../features';
import { NotesSection } from './notes';
import { TokensSection } from './tokens';
import { InstallCard } from '../pwa';
import { SettingsShare } from '../settings-share';
import { Diagnostics } from '../diagnostics';
import { LookTitle, Trophies } from '../cosmetics-client';

/** Pořadí karet v osobním nastavení: Vzhled a ovládání, E-mail, Chat, Hlasatel, Zvukové emotikony; pod formulářem pak Správa nastavení, Zvukové emotikony (knihovna) a Diagnostika. */
const PERSONAL_ORDER = ['ui', 'email', 'chat', 'announcer', 'sounds'];

export function ProfilePage() {
  const { me } = useSession();
  const features = useFeatures();
  const [pw, setPw] = useState({ current: '', next: '' });
  const [mail, setMail] = useState({ password: '', email: '' });
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string; where: 'pw' | 'mail' } | null>(null);
  const notesOn = useSettings().values['ui.showPlayerNotes'] === true;
  if (!me) return null;
  return (
    <div className="flex flex-col gap-3">
      <h1 className="font-heading text-2xl font-bold">{t('profile.title')}</h1>
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <p>
            <strong>{me.user.nickname}</strong> <LookTitle userId={me.user.id} /> <Trophies userId={me.user.id} /> · {me.user.email}
            {me.roles && me.roles.length > 0 && (
              <>
                {' '}
                · <span className="text-muted">{t('profile.role')}:</span> {me.roles.join(', ')}
              </>
            )}
          </p>
          <Button className="ml-auto" onClick={() => void logout()}>
            {t('nav.logout')}
          </Button>
        </div>
        <p className="text-sm text-muted">{me.user.emailVerified ? t('profile.verified') : t('profile.unverified')}</p>
      </Card>
      {features.limits && <LimitsSection />}
      {notesOn && <NotesSection />}
      <Card title={t('pwa.install')}>
        <InstallCard />
      </Card>
      <TokensSection />
      <Card title={t('profile.changePassword')}>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await post('/api/auth/change-password', pw);
              setPw({ current: '', next: '' });
              setMsg({ kind: 'success', text: t('profile.passwordChanged'), where: 'pw' });
            } catch (er) {
              setMsg({ kind: 'error', text: errorText(er), where: 'pw' });
            }
          }}
        >
          <input type="text" name="username" autoComplete="username" defaultValue={me.user.nickname} readOnly tabIndex={-1} aria-hidden className="sr-only" />
          <TextInput label={t('profile.currentPassword')} type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" required />
          <TextInput label={t('auth.newPassword')} type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" required />
          {msg?.where === 'pw' && <Notice kind={msg.kind}>{msg.text}</Notice>}
          <Button variant="primary" type="submit">
            {t('profile.changePassword')}
          </Button>
        </form>
      </Card>
      <Card title={t('profile.changeEmail')}>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await post('/api/auth/change-email', mail);
              setMail({ password: '', email: '' });
              setMsg({ kind: 'success', text: t('profile.emailRequested'), where: 'mail' });
            } catch (er) {
              setMsg({ kind: 'error', text: errorText(er), where: 'mail' });
            }
          }}
        >
          <input type="text" name="username" autoComplete="username" defaultValue={me.user.nickname} readOnly tabIndex={-1} aria-hidden className="sr-only" />
          <TextInput label={t('profile.newEmail')} type="email" name="new-email" autoComplete="off" placeholder={me.user.email ?? ''} value={mail.email} onChange={(e) => setMail({ ...mail, email: e.target.value })} required />
          <TextInput label={t('profile.currentPassword')} type="password" autoComplete="current-password" value={mail.password} onChange={(e) => setMail({ ...mail, password: e.target.value })} required />
          {msg?.where === 'mail' && <Notice kind={msg.kind}>{msg.text}</Notice>}
          <Button variant="primary" type="submit">
            {t('profile.changeEmail')}
          </Button>
        </form>
      </Card>
    </div>
  );
}

/** Ikony témat osobního nastavení (názvy a popisy jsou v překladech). */
const TOPIC_ICON: Record<PersonalTopic, string> = { table: '🎮', sound: '🔊', notify: '🔔', look: '🎨', phone: '📱', desktop: '🖥️', advanced: '🧰' };

/** Samostatné obrazovky uvnitř témat (`?cast=`): dlouhé nebo zřídka potřebné části, ať téma samo zůstane krátké. */
const PARTS = {
  knihovna: { topic: 'sound', icon: '🎵', title: 'settings.topic.soundLibrary' },
  motivy: { topic: 'look', icon: '🖌️', title: 'app.theme.choose' },
  poradi: { topic: 'phone', icon: '🧩', title: 'mobile.order.title' },
  sady: { topic: 'advanced', icon: '🗂️', title: 'share.title' },
  diagnostika: { topic: 'advanced', icon: '🩺', title: 'diag.title' },
} as const satisfies Record<string, { topic: PersonalTopic; icon: string; title: string }>;
type PartId = keyof typeof PARTS;

interface NavRow {
  id: string;
  icon: string;
  title: string;
  /** Šedý popis pod názvem (co uvnitř je). */
  sub?: ReactNode;
  /** Současný stav (souhrn hodnot). */
  state?: ReactNode;
  badge?: string;
  onClick: () => void;
}

/** Seznam řádků, které vedou na další obrazovku nastavení (témata na úvodu, samostatné obrazovky v tématu). */
function NavRows({ label, rows }: { label: string; rows: NavRow[] }) {
  if (rows.length === 0) return null;
  return (
    <nav aria-label={label} className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
      {rows.map((r, i) => (
        <button key={r.id} type="button" onClick={r.onClick} className={`flex items-center px-3 py-3 gap-3 text-left ${i > 0 ? 'border-t border-line' : ''}`}>
          <span aria-hidden="true" className="w-7 shrink-0 text-center text-xl">
            {r.icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{r.title}</span>
              {r.badge && <span className="rounded-full bg-accent px-2 text-xs text-on-act">{r.badge}</span>}
            </span>
            {r.sub && <span className="block text-sm text-muted">{r.sub}</span>}
            {r.state && <span className="block text-sm">{r.state}</span>}
          </span>
          <span aria-hidden="true" className="shrink-0 text-muted">
            ›
          </span>
        </button>
      ))}
    </nav>
  );
}

/**
 * Osobní nastavení: úvodní obrazovka (hledání, karta Rychlé a šest témat) a obrazovka jednoho tématu.
 * Stejné členění na telefonu i na počítači; liší se jen tím, které zařízení má vlastní téma (to druhé je v Pokročilém).
 * Téma je v adrese (`?tema=`), takže funguje tlačítko Zpět i odkaz přímo na nastavení (`?nastaveni=klíč`).
 * V tématu jsou nejdřív jen základní volby (seznam je ve schématu), zbytek je pod „Vše“; dlouhé části mají vlastní obrazovku (`?cast=`).
 */
export function SettingsPage() {
  const [view, setView] = useState<'settings' | 'guide'>('settings');
  const settings = useSettings();
  const { search } = useLocation();
  const here = deviceId();
  const wantedKey = queryParam(search, 'nastaveni');
  const asked = queryParam(search, 'tema');
  // Odkaz přímo na nastavení otevře téma, ve kterém nastavení leží.
  const topic: PersonalTopic | null = (PERSONAL_TOPICS as readonly string[]).includes(asked) ? (asked as PersonalTopic) : wantedKey && registry.get(wantedKey) ? topicOf(wantedKey) : null;
  const partAsked = queryParam(search, 'cast');
  const part: PartId | null = topic && partAsked in PARTS && PARTS[partAsked as PartId].topic === topic ? (partAsked as PartId) : null;
  const { themes } = useThemes();
  const [query, setQuery] = useState('');
  // Hledání uvnitř jednoho tématu (např. „Všechna nastavení“ z okna u stolu); s jiným tématem začíná prázdné.
  const [topicQuery, setTopicQuery] = useState('');
  useEffect(() => setTopicQuery(''), [topic]);
  // Pro které zařízení se mění společná témata: Oboje (výchozí), nebo jen jeden druh zařízení (volí se v Pokročilém).
  const [chosen, setChosen] = useState<'both' | 'desktop' | 'phone'>('both');
  // Témata Telefon a Počítač mění vždy hodnoty svého zařízení, i když právě sedím u toho druhého.
  // Úvodní obrazovka (karta Rychlé, hledání) mění vždy společné hodnoty: volba zařízení z Pokročilého tam není vidět,
  // takže by jinak potichu měnila jen jedno zařízení.
  const target = topic === 'phone' ? 'phone' : topic === 'desktop' ? 'desktop' : topic === null ? 'both' : chosen;
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const remote = target !== 'both' && target !== here;
  const [other, setOther] = useState<Record<string, SettingValue> | null>(null);
  useEffect(() => {
    setOther(null);
    if (!remote) return;
    let alive = true;
    loadKindLayers(target as 'phone' | 'desktop')
      .then((l) => alive && setOther(l.device))
      .catch((e) => alive && setMsg({ kind: 'error', text: errorText(e) }));
    return () => {
      alive = false;
    };
  }, [target, remote]);
  const remoteResolved = useMemo(() => (remote && other ? resolveSettings(registry, [{ scope: 'global', values: settings.global }, { scope: 'user', values: settings.user }, { scope: 'userDevice', values: other }]) : null), [remote, other, settings.global, settings.user]);
  const values = remote ? (remoteResolved?.values ?? {}) : settings.values;
  const origins = remote ? (remoteResolved?.origins ?? {}) : settings.origins;
  const editScope = target === 'both' ? 'user' : 'userDevice';
  const fail = (e: unknown) => setMsg({ kind: 'error', text: errorText(e) });

  const change = (k: string, v: SettingValue) => {
    if (target === 'both') return void saveForBoth(k, v).catch(fail);
    if (!remote) return void saveKindSetting(target, k, v).catch(fail);
    const before = other;
    setOther((o) => ({ ...(o ?? {}), [k]: v }));
    void saveKindSetting(target, k, v).catch((e) => {
      setOther(before);
      fail(e);
    });
  };
  const reset = (k: string) => {
    if (target === 'both') return void resetForBoth(k).catch(fail);
    if (!remote) return void resetKindSetting(target, k).catch(fail);
    const before = other;
    setOther((o) => Object.fromEntries(Object.entries(o ?? {}).filter(([x]) => x !== k)));
    void resetKindSetting(target, k).catch((e) => {
      setOther(before);
      fail(e);
    });
  };

  // Klíče témat se počítají jednou; co se na daném zařízení nikdy neprojeví, se u společných témat nenabízí.
  const keysOf = useMemo(() => Object.fromEntries(PERSONAL_TOPICS.map((id) => [id, new Set(topicKeys(registry, id))])) as Record<PersonalTopic, Set<string>>, []);
  const useful = (key: string) => target === 'both' || usefulOnKind(target, key);
  const form = (allowed: (d: SettingDef) => boolean, extra: { bare?: boolean; searchText?: string; plainOrder?: readonly string[]; plainFull?: boolean }) => (
    <SettingsForm registry={registry} values={values} origins={origins} editScope={editScope} onChange={change} onReset={reset} issues={[]} allowedKeys={allowed} categoryOrder={PERSONAL_ORDER} {...extra} />
  );
  const ownOrigin = (key: string) => settings.origins[key] === 'user' || settings.origins[key] === 'userDevice';
  const open = (id: PersonalTopic | null, partId?: PartId) => {
    setMsg(null);
    navigate(id ? `/nastaveni?tema=${id}${partId ? `&cast=${partId}` : ''}` : '/nastaveni');
  };
  const themeName = (id: unknown): string => {
    const th = themes.find((x) => x.id === id);
    return th ? (th.builtin ? t(th.name) : th.name) : String(id ?? '');
  };
  /** Souhrn současného stavu tématu z hodnot na tomto zařízení („Zvuky hry zapnuté · hlasitost 60 %“). */
  const summaryOf = (id: PersonalTopic): string =>
    TOPIC_SUMMARY[id]
      .filter((k) => usefulOnKind(here, k))
      .map((k) => summaryPart(registry.get(k)!, settings.values[k], k === 'ui.themeId' ? themeName(settings.values[k]) : undefined))
      .join(' · ');

  const head = (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-2xl font-bold">{t(topic ? 'settings.personal.title' : 'settings.home.title')}</h1>
      </div>
      {!topic && <Tabs tabs={[{ id: 'settings', label: t('guide.tab.settings') }, { id: 'guide', label: `📖 ${t('guide.tab.guide')}` }]} value={view} onChange={setView} />}
    </>
  );

  if (!topic && view === 'guide')
    return (
      <div className="flex flex-col gap-3">
        {head}
        <Guide />
      </div>
    );

  // ---------- úvodní obrazovka ----------
  if (!topic) {
    const q = query.trim();
    return (
      <div className="flex flex-col gap-3">
        {head}
        <input className="rounded-sm border border-line bg-surface px-3 py-2 text-text" type="search" placeholder={t('settings.search')} aria-label={t('settings.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        {q ? (
          form((d) => PERSONAL_TOPICS.some((id) => keysOf[id].has(d.key)) && usefulOnKind(here, d.key), { searchText: q })
        ) : (
          <>
            <Card title={t('settings.quick')} foldable={false}>
              {form((d) => PERSONAL_QUICK.includes(d.key), { plainOrder: PERSONAL_QUICK })}
            </Card>
            <NavRows
              label={t('settings.sections')}
              rows={homeTopics(here).map((id) => {
                const changed = [...keysOf[id]].filter(ownOrigin).length;
                return { id, icon: TOPIC_ICON[id], title: t(`settings.topic.${id}`), sub: t(`settings.topic.${id}.help`), state: summaryOf(id) || undefined, badge: changed > 0 ? t('settings.topic.changed', { n: changed }) : undefined, onClick: () => open(id) };
              })}
            />
          </>
        )}
      </div>
    );
  }

  // ---------- samostatná obrazovka uvnitř tématu (motivy, pořadí widgetů, knihovna zvuků, sady, diagnostika) ----------
  if (part)
    return (
      <div className="flex flex-col gap-3">
        {head}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => open(topic)}>
            ← {TOPIC_ICON[topic]} {t(`settings.topic.${topic}`)}
          </Button>
        </div>
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        {remote && !other ? (
          <Spinner label={t('app.loading')} />
        ) : part === 'knihovna' ? (
          <SoundLibrary />
        ) : part === 'motivy' ? (
          <ThemeChooser onPick={(id) => change('ui.themeId', id)} current={String(values['ui.themeId'])} />
        ) : part === 'poradi' ? (
          <Card title={`📱 ${t('mobile.order.title')}`} foldable={false}>
            <MobileOrderEditor values={values} onChange={change} />
          </Card>
        ) : part === 'sady' ? (
          <SettingsShare />
        ) : (
          <Diagnostics />
        )}
      </div>
    );

  // ---------- jedno téma ----------
  const otherDevice = here === 'phone' ? 'desktop' : 'phone';
  const allKeys = [...keysOf[topic]].filter(useful);
  const basic = basicKeys(registry, topic).filter(useful);
  // Úrovně má téma, které má základní seznam a k němu ještě něco navíc. Odkaz na nastavení mimo základní seznam ukáže vše.
  const hasLevels = topic !== 'advanced' && basic.length > 0 && basic.length < allKeys.length;
  const wantedBeyond = !!wantedKey && allKeys.includes(wantedKey) && !basic.includes(wantedKey);
  const level: 'basic' | 'all' = !hasLevels || wantedBeyond || settings.values['ui.settingsLevel'] === 'all' ? 'all' : 'basic';
  const setLevel = (v: 'basic' | 'all') => {
    void saveUserSetting('ui.settingsLevel', v, true).catch(fail);
    if (wantedKey) navigate(`/nastaveni?tema=${topic}`);
  };
  const parts = (Object.keys(PARTS) as PartId[]).filter((id) => PARTS[id].topic === topic);
  const topicQ = topicQuery.trim();
  return (
    <div className="flex flex-col gap-3">
      {head}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => open(null)}>← {t('settings.topic.back')}</Button>
        <h2 className="font-heading text-xl font-bold">
          <span aria-hidden="true">{TOPIC_ICON[topic]}</span> {t(`settings.topic.${topic}`)}
        </h2>
      </div>
      {(topic === 'phone' || topic === 'desktop') && <p className="text-sm text-muted">{t(topic === 'phone' ? 'settings.topic.forPhone' : 'settings.topic.forDesktop')}</p>}
      {/* Společné téma, ale v Pokročilém je zvolené jen jedno zařízení: ať je vidět, kam se změny ukládají. */}
      {topic !== 'phone' && topic !== 'desktop' && topic !== 'advanced' && chosen !== 'both' && (
        <Notice kind="info">
          {t(chosen === 'phone' ? 'settings.topic.forPhone' : 'settings.topic.forDesktop')}{' '}
          <button type="button" className="underline" onClick={() => setChosen('both')}>
            {t('settings.topic.forBoth')}
          </button>
        </Notice>
      )}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <input className="rounded-sm border border-line bg-surface px-3 py-2 text-text" type="search" placeholder={t('settings.searchTopic', { topic: t(`settings.topic.${topic}`) })} aria-label={t('settings.searchTopic', { topic: t(`settings.topic.${topic}`) })} value={topicQuery} onChange={(e) => setTopicQuery(e.target.value)} />
      {topicQ ? (
        // Hledá se ve všech nastaveních tématu (i v těch pod „Vše“), výsledek je plochý seznam.
        remote && !other ? <Spinner label={t('app.loading')} /> : form((d) => keysOf[topic].has(d.key) && useful(d.key), { searchText: topicQ })
      ) : (
      <>
      {topic === 'advanced' && (
        <>
          <Card title={t('settings.advanced.device')} foldId="nastaveni|zarizeni">
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">{t('settings.personal.sync')}</p>
              <label className="flex flex-wrap items-center gap-2 text-sm">
                {t('settings.personal.deviceKind')}
                <select className="rounded-sm border border-line bg-surface px-2 py-1" value={deviceKindOverride()} onChange={(e) => setDeviceKindOverride(e.target.value as 'auto' | 'phone' | 'desktop')}>
                  <option value="auto">{t('settings.personal.kind.auto')}</option>
                  <option value="phone">{t('settings.personal.kind.phone')}</option>
                  <option value="desktop">{t('settings.personal.kind.desktop')}</option>
                </select>
              </label>
              <Tabs
                tabs={[
                  { id: 'both' as const, label: t('settings.personal.tab.both') },
                  { id: 'desktop' as const, label: '🖥️ ' + t('settings.personal.tab.desktop') + (here === 'desktop' ? ` ${t('settings.personal.thisDevice')}` : '') },
                  { id: 'phone' as const, label: '📱 ' + t('settings.personal.tab.phone') + (here === 'phone' ? ` ${t('settings.personal.thisDevice')}` : '') },
                ]}
                value={chosen}
                onChange={(id) => {
                  setChosen(id);
                  setMsg(null);
                }}
              />
              <p className="text-sm text-muted">{t(`settings.personal.hint.${chosen}`)}</p>
              <Button onClick={() => open(otherDevice)}>
                {TOPIC_ICON[otherDevice]} {t(`settings.topic.other.${otherDevice}`)} ›
              </Button>
            </div>
          </Card>
        </>
      )}
      <NavRows
        label={t('settings.parts')}
        rows={parts.map((id) => ({ id, icon: PARTS[id].icon, title: t(PARTS[id].title), state: id === 'motivy' ? themeName(values['ui.themeId']) : undefined, onClick: () => open(topic, id) }))}
      />
      {hasLevels && (
        <Tabs
          tabs={[
            { id: 'basic' as const, label: t('settings.level.basic') },
            { id: 'all' as const, label: t('settings.level.all', { n: allKeys.length }) },
          ]}
          value={level}
          onChange={setLevel}
        />
      )}
      {remote && !other ? (
        <Spinner label={t('app.loading')} />
      ) : (
        <>
          {topic === 'advanced' ? (
            <Card title={t('settings.advanced.memory')} foldId="nastaveni|pamet-rozhrani" defaultOpen={false}>
              <p className="mb-2 text-sm text-muted">{t('settings.advanced.memoryHelp')}</p>
              {form((d) => keysOf.advanced.has(d.key), { bare: true })}
            </Card>
          ) : level === 'basic' ? (
            <>
              {form((d) => basic.includes(d.key), { plainOrder: basic, plainFull: true })}
              <Button className="self-start" onClick={() => setLevel('all')}>
                {tCount('settings.level.more', allKeys.length - basic.length)} ›
              </Button>
            </>
          ) : (
            form((d) => keysOf[topic].has(d.key) && useful(d.key), { bare: true })
          )}
        </>
      )}
      </>
      )}
    </div>
  );
}

function ThemeChooser({ current, onPick }: { current: string; onPick: (id: string) => void }) {
  const { themes } = useThemes();
  return (
    <Card title={t('app.theme.choose')} actions={<Link to="/vzhled" className="rounded-md border border-line bg-surface px-3 py-1">{t('editor.open')}</Link>}>
      <div className="flex flex-wrap gap-2">
        {themes.map((th) => {
          const problems = (['light', 'dark'] as const).flatMap((m) => checkContrast(resolveTokens(th, m)));
          return (
            <Button key={th.id} variant={th.id === current ? 'primary' : 'secondary'} onClick={() => onPick(th.id)} aria-pressed={th.id === current}>
              {th.builtin ? t(th.name) : th.name}
              {problems.length > 0 ? ' ⚠' : ''}
            </Button>
          );
        })}
      </div>
    </Card>
  );
}

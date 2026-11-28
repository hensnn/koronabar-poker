import { t } from '../i18n/cs.js';
import type { SettingsRegistry } from './registry.js';
import { scopeAllowed } from './resolve.js';
import { isLegacyMobileKey } from './sets.js';
import { optionKey, type SettingDef, type SettingValue } from './types.js';

/**
 * Témata osobního nastavení: jak ho vidí hráč (úvodní obrazovka → jedno téma), nezávisle na technických kategoriích.
 * Každé osobní nastavení patří právě do jednoho tématu; nové nastavení se zařadí samo podle klíče (pravidla níže),
 * nejčastěji do „U stolu“.
 */
export const PERSONAL_TOPICS = ['table', 'sound', 'notify', 'look', 'phone', 'desktop', 'advanced'] as const;
export type PersonalTopic = (typeof PERSONAL_TOPICS)[number];

/** Platí první shoda; co neodpovídá ničemu, je nastavení hry u stolu. */
const TOPIC_RULES: readonly [PersonalTopic, RegExp][] = [
  // paměť rozhraní (rozložení, poslední volby, pořadí): aplikace si ji ukládá sama, hráč ji ručně nemění
  ['advanced', /^ui\.(foldState|adminLast|statsSeason|statsCompare|statsKind|settingsLevel|sizeProfiles|tableLayout|tablePanel$|tableSide$|mobileOrder)/],
  ['phone', /^ui\.(mobile|compactHeader)/],
  ['desktop', /^(ui\.(hotkey|scaleLock|tablePanel|tableSide|tableChatHeight|tableArea|tableFitWindow|tableHeightPercent|sizePerDisplay|noteWindow)|sounds\.hotkeys)/],
  ['sound', /^(ui\.(sfx|vibrate)|sounds\.|announcer\.)/],
  ['notify', /^(email\.notify|chat\.digest|push\.)/],
  ['look', /^ui\.(colorMode|density|themeId|fontScalePercent|reducedMotion|dealAnimation|dealCardMs|eventAnimations|winImpact|chatList|chatTablesWithChannels|chatHideEmpty)/],
];

/** Téma, do kterého osobní nastavení patří. */
export function topicOf(key: string): PersonalTopic {
  return TOPIC_RULES.find(([, re]) => re.test(key))?.[0] ?? 'table';
}

/** Osobní nastavení jednoho tématu v pořadí ze schématu (bez starých voleb, které už nemají vlastní ovládání). */
export function topicKeys(reg: SettingsRegistry, topic: PersonalTopic): string[] {
  return reg
    .all()
    .filter((d) => !d.secret && scopeAllowed(d.scopes, 'user') && !isLegacyMobileKey(d.key) && topicOf(d.key) === topic)
    .map((d) => d.key);
}

/** Témata na úvodní obrazovce podle zařízení: společná, k nim vlastní zařízení a Pokročilé (to druhé zařízení je uvnitř Pokročilého). */
export function homeTopics(device: 'phone' | 'desktop'): PersonalTopic[] {
  return ['table', 'sound', 'notify', 'look', device, 'advanced'];
}

/**
 * Okno „Nastavení u stolu“ (ozubené kolo): nejčastější přepínače podle zařízení, v tomto pořadí.
 * Zvuk tu není: na počítači je v liště stolu pod 🔊, na telefonu má v tomtéž okně vlastní oddíl se všemi přepínači.
 */
export const TABLE_QUICK: Readonly<Record<'phone' | 'desktop', readonly string[]>> = {
  phone: ['ui.vibrate', 'ui.hideMyCards', 'ui.mobileTurnAlert', 'ui.showPlayerNotes'],
  desktop: ['ui.hideMyCards', 'ui.hotkeysEnabled', 'ui.betChips', 'ui.showPlayerNotes'],
};

/** Karta „Rychlé“ na úvodní obrazovce: nejčastěji přepínaná nastavení, v tomto pořadí. */
export const PERSONAL_QUICK: readonly string[] = ['ui.sfxEnabled', 'ui.vibrate', 'announcer.mute', 'ui.reducedMotion', 'ui.hideMyCards'];

/**
 * Úroveň „Základní“: nastavení, která hráč v tématu vidí jako první, v tomto pořadí. Ostatní jsou pod „Vše“.
 * Nové nastavení je samo jen ve „Vše“, dokud ho sem někdo nezapíše. Téma bez seznamu úrovně nemá.
 */
export const PERSONAL_BASIC: Readonly<Record<PersonalTopic, readonly string[]>> = {
  table: ['ui.hideMyCards', 'ui.showInBb', 'ui.rotateToMe', 'ui.quickBetsPreflop', 'ui.quickBetsPostflop', 'ui.showdownLosing', 'ui.showdownWinning', 'ui.runItResponse', 'ui.autoRebuy', 'ui.autoReenter', 'ui.autoAddon', 'ui.autoJoinTournament'],
  sound: ['ui.sfxEnabled', 'ui.sfxVolumePercent', 'ui.sfxTheme', 'ui.vibrate', 'sounds.play', 'sounds.volume', 'sounds.jingles', 'announcer.mute', 'announcer.userVolumePercent'],
  notify: ['push.chatMentions', 'push.chatDm', 'email.notifyTournament', 'email.notifyEvening', 'chat.digest'],
  look: ['ui.colorMode', 'ui.fontScalePercent', 'ui.density', 'ui.reducedMotion', 'ui.dealAnimation'],
  phone: ['ui.mobileTableScale', 'ui.mobileTableHeight', 'ui.mobileCompactSeats', 'ui.mobileTurnAlert', 'ui.mobileAutoFullscreen', 'ui.mobileLayout'],
  desktop: ['ui.hotkeysEnabled', 'ui.tableHeightPercent', 'ui.tableFitWindow', 'ui.tableAreaWidthPercent', 'ui.scaleLock', 'sounds.hotkeys'],
  advanced: [],
};

/** Základní nastavení tématu, která ve schématu opravdu jsou a do tématu patří (v pořadí ze seznamu). */
export function basicKeys(reg: SettingsRegistry, topic: PersonalTopic): string[] {
  const own = new Set(topicKeys(reg, topic));
  return PERSONAL_BASIC[topic].filter((k) => own.has(k));
}

/** Souhrn současného stavu u řádku tématu na úvodní obrazovce: hodnoty těchto nastavení, v tomto pořadí. */
export const TOPIC_SUMMARY: Readonly<Record<PersonalTopic, readonly string[]>> = {
  table: ['ui.hideMyCards', 'ui.showInBb', 'ui.autoRebuy'],
  sound: ['ui.sfxEnabled', 'ui.sfxVolumePercent', 'sounds.play'],
  notify: ['push.chatMentions', 'email.notifyTournament', 'chat.digest'],
  look: ['ui.themeId', 'ui.colorMode', 'ui.fontScalePercent'],
  phone: ['ui.mobileTableScale', 'ui.mobileTableHeight', 'ui.mobileCompactSeats'],
  desktop: ['ui.tableHeightPercent', 'ui.hotkeysEnabled', 'ui.scaleLock'],
  advanced: [],
};

/** Klíč textu souhrnu: přepínač má tvary `.on` a `.off`, ostatní jeden text s hodnotou `{v}`. */
export const summaryKey = (key: string, value?: boolean): string => `settings.summary.${key}${value === undefined ? '' : value ? '.on' : '.off'}`;

/**
 * Jedna část souhrnu („hlasitost 60 %“, „Zvuky hry vypnuté“). U výběru se dosadí název volby; `shown` nahradí hodnotu,
 * kterou schéma neumí pojmenovat (název motivu).
 */
export function summaryPart(def: SettingDef, value: SettingValue | undefined, shown?: string): string {
  const v = value ?? def.default;
  if (def.type === 'bool') return t(summaryKey(def.key, v === true));
  return t(summaryKey(def.key), { v: shown ?? (def.type === 'enum' ? t(optionKey(def.key, String(v))) : String(v)) });
}

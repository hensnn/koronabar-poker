import type { SettingsRegistry } from './registry.js';
import { scopeAllowed } from './resolve.js';
import { isLegacyMobileKey } from './sets.js';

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
  ['advanced', /^ui\.(foldState|adminLast|statsSeason|statsCompare|statsKind|sizeProfiles|tableLayout|tablePanel$|tableSide$|mobileOrder)/],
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

/** Okno „Nastavení u stolu“ (ozubené kolo): nejčastější přepínače podle zařízení, v tomto pořadí. */
export const TABLE_QUICK: Readonly<Record<'phone' | 'desktop', readonly string[]>> = {
  phone: ['ui.sfxEnabled', 'ui.vibrate', 'ui.hideMyCards', 'ui.mobileTurnAlert'],
  desktop: ['ui.sfxEnabled', 'ui.hideMyCards', 'ui.hotkeysEnabled', 'ui.betChips'],
};

/** Karta „Rychlé“ na úvodní obrazovce: nejčastěji přepínaná nastavení, v tomto pořadí. */
export const PERSONAL_QUICK: readonly string[] = ['ui.sfxEnabled', 'ui.vibrate', 'announcer.mute', 'ui.reducedMotion', 'ui.hideMyCards'];

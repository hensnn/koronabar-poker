import type { SettingsRegistry } from './registry.js';
import { panelGroupOf } from './sections.js';
import { t } from '../i18n/cs.js';

/**
 * Prokliky z nápovědy nastavení: kam se má dát jedním klepnutím přejít. Cíl je buď jiné nastavení (jeho klíč),
 * nebo stránka aplikace (cesta začínající lomítkem, musí být v `LINK_PAGES`).
 *
 * Pravidlo: kdykoli nápověda zmiňuje jiné nastavení nebo místo, kde se věc nastavuje pohodlněji, patří sem záznam.
 * Závislosti ze schématu (`dependsOn`) se doplňují samy, ty se sem nepíšou.
 */
export const SETTING_LINKS: Readonly<Record<string, readonly string[]>> = {
  // stůl a časy
  'table.showChipLabel': ['ui.showChipLabelAtTable'],
  'table.ante': ['table.bbAnte'],
  'table.newPlayerRule': ['table.newPlayerChoice'],
  'time.turnSeconds': ['time.timeBankSeconds'],
  'time.showCardsMs': ['time.betweenHandsMs'],
  'time.allInRiverDramaMs': ['time.allInRunoutDelayMs'],
  'time.potToWinnerMs': ['time.showdownMs', 'time.betweenHandsMs'],
  'time.showdownChoiceMs': ['ui.showdownLosing'],
  // speciální prvky
  'special.muckAllowed': ['ui.showdownLosing'],
  'special.showCards': ['ui.showdownWinning'],
  'special.showCardsFolded': ['time.showCardsMs'],
  'special.runItTwice': ['ui.runItResponse'],
  'ui.tableNotices': ['special.sevenTwoBonus', 'special.bombPot', 'chat.showSystemAtTable'],
  // turnaj
  'tournament.maxTables': ['table.seats'],
  'tournament.minPlayers': ['table.seats', 'tournament.maxTables'],
  'tournament.targetMinutes': ['tournament.structure', '/admin/struktury'],
  'tournament.structure': ['tournament.targetMinutes', '/admin/struktury'],
  'tournament.rebuyBelowChips': ['tournament.startingStack'],
  'tournament.rebuyWaitsForOffline': ['tournament.rebuyDecisionSeconds'],
  'tournament.rebuyTimerStops': ['tournament.rebuyDecisionSeconds'],
  'tournament.rated': ['rating.tournamentsEnabled', 'rating.minPlayers'],
  'tournament.headBounty': ['headBounty.enabled'],
  'tournament.fundId': ['tournament.fundPercent', '/admin/pokladna'],
  'templates.order': ['/admin/sablony'],
  // skill a zkušenosti
  'rating.tournamentsEnabled': ['tournament.rated'],
  'rating.minPlayers': ['tournament.rated'],
  'rating.lengthRefMinutes': ['tournament.targetMinutes'],
  'rating.divisions': ['rating.divisionStyle'],
  'live.ratingWeightPercent': ['rating.tournamentsEnabled'],
  'xp.showdownWin': ['xp.perHand'],
  // statistiky
  'stats.publicEnabled': ['/admin/prehledy'],
  'stats.yearFieldsWeb': ['/admin/rocni-statistika'],
  'stats.yearFieldsEmail': ['/admin/rocni-statistika', 'email.notifyYear'],
  'stats.yearFieldsApi': ['/admin/rocni-statistika'],
  'stats.yearEmailAuto': ['email.enabled', 'email.notifyYear'],
  'stats.categoryTop': ['/statistiky'],
  // peníze
  'finance.expenseCategories': ['/admin/finance'],
  'economy.creditEnabled': ['economy.creditAutoRepay', 'economy.creditLimit', '/admin/pokladna'],
  'economy.creditLimit': ['/admin/pokladna'],
  // logo a přihlašovací stránka
  'branding.logoAssetId': ['/admin/logo'],
  'branding.logoDarkAssetId': ['/admin/logo', 'branding.darkLogoMode'],
  'branding.loginBgAssetId': ['/admin/logo', 'branding.loginBackground'],
  'login.logoSizePercent': ['branding.logoHeightPercent'],
  'login.showName': ['branding.showName'],
  // zvuky
  'sounds.volume': ['ui.sfxVolumePercent'],
  'ui.sfxVolumePercent': ['sounds.volume'],
  'sounds.jingleOnTv': ['tv.enabled'],
  'ui.warnFinalSeconds': ['ui.sfxWarning'],
  'ui.sfxWarning': ['ui.warnSeconds', 'ui.warnFinalSeconds'],
  'ui.showSymbolAtTable': ['economy.currencySymbol'],
  // napojení ven, asistent, hlasatel, televize, e-mail
  'integrations.enabled': ['/admin/napojeni'],
  'integrations.discordEvents': ['/admin/napojeni'],
  'integrations.discord2Enabled': ['/admin/napojeni'],
  'integrations.discord2Events': ['/admin/napojeni'],
  'integrations.discord3Enabled': ['/admin/napojeni'],
  'integrations.discord3Events': ['/admin/napojeni'],
  'integrations.discord4Enabled': ['/admin/napojeni'],
  'integrations.discord4Events': ['/admin/napojeni'],
  'integrations.mqttEvents': ['/admin/napojeni'],
  'integrations.pictureMode': ['theme.defaultId'],
  'assistant.enabled': ['/admin/asistent'],
  'mcp.enabled': ['/admin/asistent'],
  'announcer.enabled': ['/admin/hlasatel'],
  'announcer.allowUserChoice': ['announcer.userVoice'],
  'announcer.userVolumePercent': ['announcer.volumePercent'],
  'tv.enabled': ['/admin/tv'],
  'tv.themeId': ['theme.defaultId'],
  'email.enabled': ['/admin/email', '/admin/tajne-udaje'],
  'email.notifyTournament': ['tournament.reminders'],
};

/** Stránky, na které smí nastavení odkazovat, a klíč jejich názvu v překladech. */
export const LINK_PAGES: Readonly<Record<string, string>> = {
  '/admin/sablony': 'admin.templates',
  '/admin/struktury': 'admin.structures',
  '/admin/prehledy': 'admin.boards',
  '/admin/rocni-statistika': 'admin.year',
  '/admin/finance': 'admin.finance',
  '/admin/pokladna': 'admin.cashier',
  '/admin/logo': 'admin.logo',
  '/admin/napojeni': 'admin.integrations',
  '/admin/asistent': 'admin.assistant',
  '/admin/hlasatel': 'admin.announcer',
  '/admin/tv': 'admin.tv',
  '/admin/email': 'admin.email',
  '/admin/tajne-udaje': 'admin.secrets',
  '/statistiky': 'nav.stats',
  '/admin/role': 'admin.roles',
  '/admin/udrzba': 'admin.maintenance',
  '/nastaveni': 'nav.personalSettings',
};

/**
 * Nastavení, která se pohodlně upravují na vlastní stránce (zaškrtávátka, šipky, nahrání obrázku) a ve formuláři jsou jen
 * jako technický text (klíče oddělené čárkou, interní identifikátor). Formulář u nich místo pole ukáže odkaz na tu stránku;
 * ruční úprava zůstává dostupná po rozbalení.
 */
export const SETTING_EDITED_AT: Readonly<Record<string, string>> = {
  'templates.order': '/admin/sablony',
  'stats.yearFieldsWeb': '/admin/rocni-statistika',
  'stats.yearFieldsEmail': '/admin/rocni-statistika',
  'stats.yearFieldsApi': '/admin/rocni-statistika',
  'integrations.discordEvents': '/admin/napojeni',
  'integrations.discord2Events': '/admin/napojeni',
  'integrations.discord3Events': '/admin/napojeni',
  'integrations.discord4Events': '/admin/napojeni',
  'integrations.mqttEvents': '/admin/napojeni',
  'branding.logoAssetId': '/admin/logo',
  'branding.logoDarkAssetId': '/admin/logo',
  'branding.loginBgAssetId': '/admin/logo',
};

/** Kus textu: obyčejný text, nebo zmínka o stránce aplikace, ze které se má stát odkaz. */
export type TextPart = string | { to: string; text: string };

/**
 * Najde v textu zmínky o stránkách aplikace („Správa → Tajné údaje“, „v osobním nastavení“) a vrátí text rozdělený na části,
 * aby z nich šel udělat odkaz. Texty zůstávají v překladech beze značek; rozpoznává se podle názvů stránek z `LINK_PAGES`.
 */
export function autoLinkParts(text: string): TextPart[] {
  const targets: { phrase: string; to: string }[] = [];
  for (const [path, key] of Object.entries(LINK_PAGES)) if (path.startsWith('/admin')) targets.push({ phrase: `${t('nav.admin')} → ${t(key)}`, to: path });
  // delší názvy napřed, aby „Správa → Roční statistika“ nevyhrála kratší shoda
  targets.sort((a, b) => b.phrase.length - a.phrase.length);
  const personal = /[Oo]sobní(?:m|ho)? nastavení/;
  const out: TextPart[] = [];
  let rest = text;
  while (rest) {
    let best: { at: number; len: number; to: string } | null = null;
    for (const x of targets) {
      const at = rest.indexOf(x.phrase);
      if (at >= 0 && (!best || at < best.at)) best = { at, len: x.phrase.length, to: x.to };
    }
    const m = personal.exec(rest);
    if (m && (!best || m.index < best.at)) best = { at: m.index, len: m[0].length, to: '/nastaveni' };
    if (!best) break;
    if (best.at > 0) out.push(rest.slice(0, best.at));
    out.push({ to: best.to, text: rest.slice(best.at, best.at + best.len) });
    rest = rest.slice(best.at + best.len);
  }
  if (rest) out.push(rest);
  return out;
}

/** Je cíl prokliku stránka (ne nastavení)? */
export const isPageLink = (target: string): boolean => target.startsWith('/');

/**
 * Všechny prokliky jednoho nastavení: ručně zapsané a k nim ty, které plynou ze schématu. Nastavení, na kterém toto závisí,
 * a nastavení, která závisejí na něm, se přidají jen tehdy, když leží v jiné kartě nebo podskupině (jinak jsou hned vedle).
 */
export function settingLinks(reg: SettingsRegistry, key: string): string[] {
  const def = reg.get(key);
  if (!def) return [];
  const place = (k: string) => {
    const d = reg.get(k);
    return d ? `${d.category}/${panelGroupOf(k, d.category) ?? ''}` : '';
  };
  const elsewhere = (k: string) => !!reg.get(k) && place(k) !== place(key);
  const out: string[] = [];
  const add = (target: string) => {
    if (target !== key && !out.includes(target)) out.push(target);
  };
  for (const parent of [def.dependsOn?.key, def.userChoiceDependsOn?.key]) if (parent && elsewhere(parent)) add(parent);
  for (const target of SETTING_LINKS[key] ?? []) add(target);
  for (const d of reg.all()) if (d.dependsOn?.key === key && elsewhere(d.key)) add(d.key);
  return out;
}

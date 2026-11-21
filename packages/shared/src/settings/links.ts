import type { SettingsRegistry } from './registry.js';
import { panelGroupOf } from './sections.js';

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
};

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

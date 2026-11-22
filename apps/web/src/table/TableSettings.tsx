import type { TableInfo } from '@kb/game-core';
import { TABLE_QUICK, t, type SettingValue } from '@kb/shared';
import { Link } from '../router';
import { deviceId, registry, saveUserSetting, useSettings } from '../settings';
import { SettingsForm } from '../settings/SettingsForm';
import { SoundSwitches } from '../sound-menu';
import { Button, Fold, Modal } from '../ui';
import { useTournamentInfo, type TournamentInfo } from './InfoCard';
import { MobileScalePanel } from './mobile-ui';
import { PanelSettingsButton } from './Panel';
import { TableSizePanel } from './size';
import { ShowdownPrefs } from './TablePanel';

/**
 * Nastavení u stolu na jednom místě (jediné ozubené kolo v liště stolu): nejčastější přepínače, plánované tahy, automatické odpovědi
 * a ukazování karet, na telefonu všechny přepínače zvuku, oddíl „Velikost a rozložení“ (velikost stolu, měřítko okna, panely nebo pořadí
 * widgetů, přepnutí mobilního rozložení) a odkaz na všechna nastavení. Hodnoty jsou osobní a ukládají se pro toto zařízení.
 */
export function TableSettingsBody({ info, tour, seatCount, phone, onLayout }: { info: TableInfo | null; tour: TournamentInfo | null; seatCount: number; /** Mobilní rozložení stolu (zvuk, velikost prvků a pořadí widgetů místo velikosti stolu a panelů). */ phone: boolean; onLayout?: () => void }) {
  const settings = useSettings();
  const quick = TABLE_QUICK[deviceId()];
  const change = (key: string, value: SettingValue) => void saveUserSetting(key, value, true).catch(() => undefined);
  return (
    <div className="flex flex-col gap-3">
      <SettingsForm registry={registry} values={settings.values} origins={settings.origins} editScope="userDevice" onChange={change} onReset={() => undefined} issues={[]} allowedKeys={(d) => quick.includes(d.key)} plainOrder={quick} />
      {info && (
        <div className="flex flex-col gap-2 rounded-md border border-line bg-surface p-2">
          <ShowdownPrefs info={info} tour={tour} />
        </div>
      )}
      {phone && (
        // Na telefonu lišta stolu zvuk nemá: všechny přepínače zvuku jsou tady.
        <Fold small title={`🔊 ${t('sound.menu')}`} foldId="stul|zvuk" className="text-sm">
          <SoundSwitches />
        </Fold>
      )}
      {/* Velikost a rozložení se mění zřídka: sbalené, ať okno zůstane krátké a stůl nad ním vidět. */}
      <Fold small title={`📐 ${t('table.settings.layout')}`} foldId="stul|velikost-rozlozeni" className="text-sm">
        <div className="flex flex-col gap-3">
          {phone ? <MobileScalePanel seatCount={seatCount} /> : <TableSizePanel />}
          <div className="flex flex-wrap gap-2 border-t border-line pt-2">
            {phone ? onLayout && <Button onClick={onLayout}>📱 {t('mobile.order.open')}</Button> : <PanelSettingsButton />}
            <Button onClick={() => change('ui.mobileLayout', phone ? 'off' : 'on')}>
              {phone ? '🖥️' : '📱'} {t(phone ? 'table.mobileOff' : 'table.mobileOn')}
            </Button>
          </div>
        </div>
      </Fold>
      <Link to="/nastaveni?tema=table" className="self-start underline">
        {t('table.settings.all')} ›
      </Link>
    </div>
  );
}

/** Okno „Nastavení u stolu“: leží u dolního okraje, stůl za ním zůstává vidět a hra běží dál. Údaje o turnaji si načte, jen když je otevřené. */
export function TableSettingsModal({ info, tournamentId, seatCount, phone, onLayout, onClose }: { info: TableInfo | null; tournamentId: string | null; seatCount: number; phone: boolean; onLayout?: () => void; onClose: () => void }) {
  const tour = useTournamentInfo(tournamentId);
  return (
    <Modal title={t('table.settings.title')} aside onClose={onClose}>
      <TableSettingsBody info={info} tour={tour} seatCount={seatCount} phone={phone} onLayout={onLayout} />
    </Modal>
  );
}

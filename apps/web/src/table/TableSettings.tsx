import { useEffect, type ReactNode } from 'react';
import type { TableInfo } from '@kb/game-core';
import { TABLE_QUICK, t, type SettingValue } from '@kb/shared';
import { Link } from '../router';
import { deviceId, registry, saveUserSetting, useSettings } from '../settings';
import { SettingsForm } from '../settings/SettingsForm';
import { Button, Fold, Modal } from '../ui';
import { useTournamentInfo, type TournamentInfo } from './InfoCard';
import { MobileScalePanel } from './mobile-ui';
import { ShowdownPrefs } from './TablePanel';

const OPEN_EVENT = 'kb:table-settings';
/** Požádá stránku stolu, aby otevřela okno „Nastavení u stolu“ (tlačítko je i ve widgetu O hře). */
export const openTableSettings = (): void => void window.dispatchEvent(new Event(OPEN_EVENT));
/** Stránka stolu tím poslouchá žádost o otevření okna s nastavením. */
export function useTableSettingsRequest(onOpen: () => void): void {
  useEffect(() => {
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [onOpen]);
}

/**
 * Nastavení u stolu na jednom místě: nejčastější přepínače, plánované tahy, automatické odpovědi a ukazování karet,
 * na telefonu velikost stolu a pořadí widgetů, a odkaz na všechna nastavení. Hodnoty jsou osobní a ukládají se pro toto zařízení.
 */
export function TableSettingsBody({ info, tour, seatCount, phone, onLayout, extra }: { info: TableInfo | null; tour: TournamentInfo | null; seatCount: number; /** Mobilní rozložení stolu (ukáže velikost stolu a pořadí widgetů). */ phone: boolean; onLayout?: () => void; /** Další tlačítka podle zařízení (na počítači rozložení panelů). */ extra?: ReactNode }) {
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
        // Velikost stolu a pořadí widgetů se mění zřídka: sbalené, ať okno zůstane krátké a stůl nad ním vidět.
        <Fold small title={t('table.scale.title')} foldId="stul|velikost-stolu" className="text-sm">
          <div className="flex flex-col gap-2">
            <MobileScalePanel seatCount={seatCount} />
            {onLayout && <Button onClick={onLayout}>📱 {t('mobile.order.open')}</Button>}
          </div>
        </Fold>
      )}
      {extra && <div className="flex flex-wrap gap-2">{extra}</div>}
      <Link to="/nastaveni?tema=table" className="self-start underline">
        {t('table.settings.all')} ›
      </Link>
    </div>
  );
}

/** Okno „Nastavení u stolu“: leží u dolního okraje, stůl za ním zůstává vidět a hra běží dál. Údaje o turnaji si načte, jen když je otevřené. */
export function TableSettingsModal({ info, tournamentId, seatCount, phone, onLayout, extra, onClose }: { info: TableInfo | null; tournamentId: string | null; seatCount: number; phone: boolean; onLayout?: () => void; extra?: ReactNode; onClose: () => void }) {
  const tour = useTournamentInfo(tournamentId);
  return (
    <Modal title={t('table.settings.title')} aside onClose={onClose}>
      <TableSettingsBody info={info} tour={tour} seatCount={seatCount} phone={phone} onLayout={onLayout} extra={extra} />
    </Modal>
  );
}

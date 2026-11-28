import { useEffect, useMemo, useState } from 'react';
import type { TableView } from '@kb/game-core';
import { t } from '@kb/shared';
import { errorText } from '../api';
import { sendMessage, type Channel } from '../chat-store';
import { uploadChatImage } from '../pages/chat-extras';
import { useSettings } from '../settings';
import { Button, Modal, Notice, TextInput } from '../ui';
import { handRunning, ownCardsAllowed, snapshotScene } from './snapshot';
import { drawSnapshot, snapshotBlob } from './snapshot-draw';

/** Šířka obrázku se snímkem stolu podle osobního nastavení (nesmyslná hodnota = nejmenší dovolená z nastavení se doplní na serveru). */
export function snapshotWidth(values: Record<string, unknown>): number {
  const w = Math.round(Number(values['ui.snapshotWidth']));
  return Number.isFinite(w) && w > 0 ? w : 0;
}

/**
 * Okno „Snímek stolu“: zachytí situaci ve chvíli otevření (další dění u stolu ji už nemění), ukáže náhled a nabídne
 * uložení obrázku nebo odeslání do chatu stolu. Do chatu se během rozehrané handy posílá verze bez mých karet.
 */
export function SnapshotDialog({ view, inBb, viewerSeat, title, channel, onClose }: { view: TableView; inBb: boolean; /** Sedadlo, které je na obrazovce dole (otočení stolu ke mně). */ viewerSeat: number; title: string; channel: Channel | undefined; onClose: () => void }) {
  const values = useSettings().values as Record<string, unknown>;
  // Snímek je okamžik, kdy hráč nástroj otevřel; okno pak může zůstat otevřené, jak dlouho chce.
  const [frozen] = useState(view);
  const [when] = useState(() => new Date().toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }));
  const seated = frozen.viewerSeat !== null;
  const [ownCards, setOwnCards] = useState(true);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const width = snapshotWidth(values);
  const render = (forChat: boolean) => drawSnapshot(snapshotScene(frozen, { ownCards: ownCardsAllowed(frozen, ownCards, forChat), inBb, title, when, viewerSeat }), width);
  // Náhled je verze „pro mě“ (to, co se uloží).
  const canvas = useMemo(() => (width > 0 ? render(false) : null), [frozen, ownCards, inBb, title, when, viewerSeat, width]); // eslint-disable-line react-hooks/exhaustive-deps
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!canvas) return;
    let alive = true;
    let made = '';
    void snapshotBlob(canvas)
      .then((b) => {
        if (!alive) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch(() => setError(t('table.snapshot.failed')));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [canvas]);
  const fileName = `${t('table.snapshot.file', { n: frozen.handNumber })}.png`;
  const hidesCards = seated && ownCards && handRunning(frozen);
  const canSend = !!channel && values['chat.imagesEnabled'] !== false;
  const send = async () => {
    if (!channel) return;
    setBusy(true);
    setError('');
    try {
      const blob = await snapshotBlob(render(true));
      const id = await uploadChatImage(new File([blob], fileName, { type: 'image/png' }));
      await sendMessage(channel.id, caption.trim() || t('table.snapshot.captionDefault', { n: frozen.handNumber }), null, id);
      setSent(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={t('table.snapshot.title')} onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t('table.snapshot.help')}</p>
        {url ? <img src={url} alt={t('table.snapshot.alt')} className="max-w-full rounded-md border border-line" /> : <p className="text-muted">{t('table.snapshot.loading')}</p>}
        {seated && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" role="switch" checked={ownCards} onChange={(e) => setOwnCards(e.target.checked)} />
            {t('table.snapshot.ownCards')}
          </label>
        )}
        {canSend && hidesCards && <Notice kind="info">{t('table.snapshot.hiddenNote')}</Notice>}
        {canSend ? <TextInput label={t('table.snapshot.caption')} value={caption} maxLength={Number(values['chat.maxLength']) || undefined} onChange={(e) => setCaption(e.target.value)} /> : <p className="text-sm text-muted">{t('table.snapshot.noChat')}</p>}
        {error && <Notice kind="error">{error}</Notice>}
        {sent && <Notice kind="success">{t('table.snapshot.sent')}</Notice>}
        <div className="flex flex-wrap gap-2">
          {url && (
            <a href={url} download={fileName} className="rounded-md border border-line bg-surface px-3 py-2 font-medium">
              ⬇ {t('table.snapshot.save')}
            </a>
          )}
          {canSend && (
            <Button variant="primary" disabled={busy || sent || !url} onClick={() => void send()}>
              💬 {t('table.snapshot.send')}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

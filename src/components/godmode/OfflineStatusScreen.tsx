import React, { useEffect, useState } from 'react';
import { clearScreen } from '../../utils/screenStore';
import { DecoratedButton } from '../ui/DecoratedButton';
import { useT } from '../../i18n';
import GameModal from '../screens/GameModal';
import '../../styles/modal.css';
import '../../styles/CheatScreen.css';

interface OfflineStatus {
  controlled: boolean;
  registered: boolean;
  precached: number;
  precachedImages: number;
  runtimeImages: number;
  persisted: boolean | null;
  usedMb: number | null;
  quotaMb: number | null;
}

const isImage = (url: string) => /\.(png|jpe?g|svg|webp|gif)(\?|$)/i.test(url);
const mb = (bytes?: number) => (bytes === undefined ? null : Math.round(bytes / 1048576));

/** What the offline cache holds right now -- to tell an uncontrolled page from an evicted cache. */
async function readOfflineStatus(): Promise<OfflineStatus> {
  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  const status: OfflineStatus = {
    controlled: !!sw?.controller,
    registered: !!(await sw?.getRegistration()),
    precached: 0,
    precachedImages: 0,
    runtimeImages: 0,
    persisted: (await navigator.storage?.persisted?.()) ?? null,
    usedMb: null,
    quotaMb: null,
  };

  if ('caches' in window) {
    for (const name of await caches.keys()) {
      const urls = (await (await caches.open(name)).keys()).map((r) => r.url);
      if (name.includes('precache')) {
        status.precached += urls.length;
        status.precachedImages += urls.filter(isImage).length;
      } else if (name === 'images') {
        status.runtimeImages += urls.length;
      }
    }
  }

  const estimate = await navigator.storage?.estimate?.();
  status.usedMb = mb(estimate?.usage);
  status.quotaMb = mb(estimate?.quota);
  return status;
}

export const OfflineStatusScreen: React.FC = () => {
  const t = useT();
  const [status, setStatus] = useState<OfflineStatus | null>(null);

  useEffect(() => {
    readOfflineStatus().then(setStatus);
  }, []);

  const yesNo = (v: boolean | null) => (v === null ? '?' : v ? '✅' : '❌');

  return (
    <GameModal className="game-modal" backgroundImage="assets/screens/dragon.jpg" noBorder>
      <div className="modal-content cheat-screen">
        <h2 className="game-title">📶 {t('offlineStatus.title')}</h2>
        {!status ? (
          <div className="cheat-row">…</div>
        ) : (
          <>
            <div className="cheat-row">
              {t('offlineStatus.online')}: {yesNo(navigator.onLine)}
            </div>
            <div className="cheat-row">
              {t('offlineStatus.registered')}: {yesNo(status.registered)}
            </div>
            <div className="cheat-row">
              {t('offlineStatus.controlled')}: {yesNo(status.controlled)}
            </div>
            <div className="cheat-row">
              {t('offlineStatus.precached', { total: status.precached, images: status.precachedImages })}
            </div>
            <div className="cheat-row">{t('offlineStatus.runtimeImages', { count: status.runtimeImages })}</div>
            <div className="cheat-row">
              {t('offlineStatus.persisted')}: {yesNo(status.persisted)}
            </div>
            <div className="cheat-row">
              {t('offlineStatus.storage', { used: status.usedMb ?? '?', quota: status.quotaMb ?? '?' })}
            </div>
          </>
        )}
        <DecoratedButton onClick={clearScreen}>{t('common.close')}</DecoratedButton>
      </div>
    </GameModal>
  );
};

export default OfflineStatusScreen;

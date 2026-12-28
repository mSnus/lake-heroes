import { getSettings, setSettings } from './settingsStore';

type FullscreenDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FullscreenEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const doc = document as FullscreenDoc;

/** False on iPhone Safari, which only lets videos go fullscreen. */
export const fullscreenSupported = (): boolean => !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);

const isFullscreen = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);

function enter(): void {
  if (isFullscreen()) return;
  const el = document.documentElement as FullscreenEl;
  const result = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen?.();
  Promise.resolve(result).catch(() => {});
}

function exit(): void {
  if (!isFullscreen()) return;
  const result = doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.();
  Promise.resolve(result).catch(() => {});
}

/** Must run inside a user gesture: browsers refuse fullscreen otherwise. */
export function setFullscreen(on: boolean): void {
  setSettings({ fullscreen: on });
  if (on) enter();
  else exit();
}

/** Re-enters fullscreen on the first tap after a reload, and unticks the setting when the player leaves it (Esc, back gesture). */
export function initFullscreen(): void {
  if (!fullscreenSupported()) return;

  const onFirstGesture = () => {
    window.removeEventListener('pointerup', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
    if (getSettings().fullscreen) enter();
  };

  window.addEventListener('pointerup', onFirstGesture, true);
  window.addEventListener('keydown', onFirstGesture, true);

  const onChange = () => {
    if (!isFullscreen() && getSettings().fullscreen) setSettings({ fullscreen: false });
  };

  document.addEventListener('fullscreenchange', onChange);
  document.addEventListener('webkitfullscreenchange', onChange);
}

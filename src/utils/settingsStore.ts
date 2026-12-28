import { useSyncExternalStore } from 'react';

/**
 * Persistent, user-facing app preferences (⚙️ Settings screen). Unlike
 * overridesStore (wiped by "New Game"/slot delete) and saveSlots (scoped to
 * one save), these survive page reload, a fresh game, AND switching save
 * slots -- a single raw localStorage key, same durability model as
 * i18n/languageStore.ts's 'language' key. No resetSettings() is exported on
 * purpose -- nothing should ever wipe this.
 */
export interface AppSettings {
  musicVolume: number;
  effectsVolume: number;
  autoEndTurn: boolean;
  doNotDisplayBattles: boolean;
  /** Narrows doNotDisplayBattles to only battles with no human on either
   * side -- a battle a human attacks or defends in still shows normally.
   * No effect by itself when doNotDisplayBattles is off. */
  onlyAiBattles: boolean;
  mapAutoZoom: boolean;
  heroMotion: 'system' | 'on' | 'off';
  /** Fog of war: tiles start undiscovered (Tile.fog) until a player lands
   * on them. Disabling this reveals every tile from the start of a new
   * game. Unrelated to the fog screen-transition wipe (transitionStore.ts). */
  disableFogOfWar: boolean;
  /** Which log the drawer shows: one line per turn (plus every message of your own turns), or every message. Both are always collected. */
  logMode: 'summary' | 'detailed';
  /** Browser fullscreen (see utils/fullscreen.ts); entering needs a tap, so a reload re-enters on the first one. */
  fullscreen: boolean;
}

// autoEndTurn/mapAutoZoom default true (preserve today's always-on
// behavior); the rest default false (preserve today's behavior) unless
// explicitly opted in.
export const SETTINGS_DEFAULTS: AppSettings = {
  musicVolume: 35,
  effectsVolume: 65,
  autoEndTurn: true,
  doNotDisplayBattles: false,
  onlyAiBattles: false,
  mapAutoZoom: true,
  heroMotion: 'system',
  disableFogOfWar: false,
  logMode: 'detailed',
  fullscreen: false,
};

const STORAGE_KEY = 'app-settings';

function volume(value: number, fallback: number) {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : fallback;
}

function sanitize(raw: Partial<AppSettings> | null | undefined): AppSettings {
  const merged = { ...SETTINGS_DEFAULTS, ...(raw ?? {}) };
  return {
    musicVolume: volume(merged.musicVolume, SETTINGS_DEFAULTS.musicVolume),
    effectsVolume: volume(merged.effectsVolume, SETTINGS_DEFAULTS.effectsVolume),
    autoEndTurn: !!merged.autoEndTurn,
    doNotDisplayBattles: !!merged.doNotDisplayBattles,
    onlyAiBattles: !!merged.onlyAiBattles,
    mapAutoZoom: !!merged.mapAutoZoom,
    heroMotion: merged.heroMotion === 'on' || merged.heroMotion === 'off' ? merged.heroMotion : 'system',
    disableFogOfWar: !!merged.disableFogOfWar,
    logMode: merged.logMode === 'summary' ? 'summary' : 'detailed',
    fullscreen: !!merged.fullscreen,
  };
}

function load(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return sanitize(raw ? (JSON.parse(raw) as Partial<AppSettings>) : null);
  } catch {
    return { ...SETTINGS_DEFAULTS };
  }
}

let current: AppSettings = load();
const listeners = new Set<() => void>();

function persist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // storage unavailable -- settings still live in memory for this session
  }
}

export function getSettings(): AppSettings {
  return current;
}

/** Volume sliders and toggles take effect immediately and persist across games. */
export function setSettings(patch: Partial<AppSettings>): void {
  current = sanitize({ ...current, ...patch });
  persist();
  listeners.forEach((l) => l());
}

export function useSettings(): AppSettings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current
  );
}

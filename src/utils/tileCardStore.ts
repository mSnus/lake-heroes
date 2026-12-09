import { useSyncExternalStore } from 'react';

/** Whether the floating tile card is showing (see CurrentTile) -- it pauses the idle thought timer. */
let open = false;
const listeners = new Set<() => void>();

export function setTileCardOpen(value: boolean): void {
  if (value === open) return;
  open = value;
  listeners.forEach((l) => l());
}

export function useTileCardOpen(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => open
  );
}

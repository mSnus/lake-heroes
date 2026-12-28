import { useEffect, useState } from 'react';

// Keep in sync with --season-fade in Board.css.
export const SEASON_FADE_MS = 1600;

/** The value just replaced, for SEASON_FADE_MS after a change, so its art can fade out under the new one. */
export function useLeaving<T>(value: T): T | undefined {
  const [state, setState] = useState<{ value: T; leaving?: T }>({ value });
  // Updated during render, so the old layer is never unmounted for a frame.
  if (state.value !== value) setState({ value, leaving: state.value });
  useEffect(() => {
    if (state.leaving === undefined) return;
    // Twice the fade, so a busy main thread that delays its start never cuts it short.
    const id = setTimeout(() => setState((s) => ({ value: s.value })), 2 * SEASON_FADE_MS);
    return () => clearTimeout(id);
  }, [state]);
  return state.value !== value ? state.value : state.leaving;
}

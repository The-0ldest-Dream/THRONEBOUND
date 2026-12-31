import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../../core/api';

/** Countdown data and settings, kept in sync with the main process. */
export function useAppState(): AppState | null {
  const [state, setState] = useState<AppState | null>(null);
  useEffect(() => {
    let alive = true;
    void window.thronebound.getState().then((s) => alive && setState(s));
    const off = window.thronebound.onState((s) => setState(s));
    return () => {
      alive = false;
      off();
    };
  }, []);
  return state;
}

/**
 * The current time, refreshed on every whole second. Display only: the value
 * is read straight from the system clock each time, so it can never drift,
 * and it is refreshed immediately after sleep/wake, focus or a clock resync.
 */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer = 0;
    const tick = (): void => {
      setNow(Date.now());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 4);
    };
    tick();
    const bump = (): void => setNow(Date.now());
    document.addEventListener('visibilitychange', bump);
    window.addEventListener('focus', bump);
    const offResync = window.thronebound.onResync(bump);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', bump);
      window.removeEventListener('focus', bump);
      offResync();
    };
  }, []);
  return now;
}

export function useSize(ref: React.RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry.contentRect;
      setSize({ width: Math.round(r.width), height: Math.round(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

export function usePrevious<T>(value: T): T | undefined {
  const r = useRef<T>(undefined);
  useEffect(() => {
    r.current = value;
  });
  return r.current;
}

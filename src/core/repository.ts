import type { Countdown, CountdownEvent, CountdownEventKind } from './types';

/** Storage contract for countdowns. Implemented with SQLite in the main process. */
export interface CountdownRepository {
  list(): Countdown[];
  get(id: string): Countdown | undefined;
  insert(c: Countdown): void;
  update(c: Countdown): void;
  delete(id: string): boolean;
  /** Make `id` the only primary (or clear all with null). */
  setPrimary(id: string | null): void;
  markReached(id: string, at: number): boolean;
  clearReached(id: string): void;
  getFiredThresholds(id: string): number[];
  markThresholdFired(id: string, thresholdMs: number, at: number): boolean;
  clearFiredThresholds(id: string): void;
  addEvent(countdownId: string, at: number, kind: CountdownEventKind, data?: Record<string, unknown>): void;
  listEvents(countdownId: string, limit?: number): CountdownEvent[];
  transaction<T>(fn: () => T): T;
}

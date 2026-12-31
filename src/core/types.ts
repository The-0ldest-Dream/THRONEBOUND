/**
 * Shared data types. This file is imported by the main process, the preload
 * script (types only) and the renderers, so it must stay free of Node/Electron
 * APIs.
 */

export type CountdownLayout = 'blocks' | 'inline' | 'compact';

/** A user-created countdown. `targetTimestamp` (UTC epoch ms) is the source of truth. */
export interface Countdown {
  id: string;
  title: string;
  description: string;
  /** Wall-clock date the user typed, YYYY-MM-DD (kept so it can be edited and re-resolved). */
  localDate: string;
  /** Wall-clock time the user typed, HH:mm. */
  localTime: string;
  /** IANA zone the wall-clock values were resolved in. */
  timeZone: string;
  /** When true the wall-clock time is re-resolved if this computer's time zone changes. */
  followSystemZone: boolean;
  /** Absolute target instant, UTC epoch milliseconds. Every calculation uses this. */
  targetTimestamp: number;
  isPrimary: boolean;
  /** Notify when this much time (ms) remains. */
  notifyBeforeMs: number[];
  createdAt: number;
  updatedAt: number;
  /** When the app first observed the target being reached. Null while running. */
  reachedAt: number | null;
  archivedAt: number | null;
}

export type CountdownEventKind =
  | 'created'
  | 'edited'
  | 'retargeted'
  | 'reached'
  | 'archived'
  | 'restored'
  | 'primary'
  | 'threshold';

export interface CountdownEvent {
  id: number;
  countdownId: string;
  at: number;
  kind: CountdownEventKind;
  data: Record<string, unknown>;
}

export interface CountdownInput {
  title: string;
  description?: string;
  localDate: string;
  localTime: string;
  timeZone?: string;
  followSystemZone?: boolean;
  notifyBeforeMs?: number[];
  makePrimary?: boolean;
}

export type CountdownPatch = Partial<Omit<CountdownInput, 'makePrimary'>>;

export type FieldErrors = Record<string, string>;
export type Result<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

export interface Remaining {
  /** Milliseconds left; never negative. */
  totalMs: number;
  /** Milliseconds past the target; 0 while still running. */
  overdueMs: number;
  reached: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export type UrgencyLevel = 'calm' | 'week' | 'day' | 'hour' | 'critical' | 'expired';

export type CountdownStatus = 'running' | 'reached' | 'archived';

export interface CountdownView {
  countdown: Countdown;
  remaining: Remaining;
  urgency: UrgencyLevel;
  status: CountdownStatus;
}

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

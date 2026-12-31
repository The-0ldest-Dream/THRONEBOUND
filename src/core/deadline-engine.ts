/**
 * The deadline engine.
 *
 * Everything here is a pure function of (absolute target timestamp, now).
 * There is no stored counter that is decremented, no timers, and no
 * dependency on the game, the UI or Electron. Task deadlines (stage 3) reuse
 * these same functions.
 */
import { urgencyFor } from './urgency';
import { SECOND, type Countdown, type CountdownView, type Remaining } from './types';

export function computeRemaining(targetTimestamp: number, now: number): Remaining {
  const diff = targetTimestamp - now;
  if (diff <= 0) {
    return { totalMs: 0, overdueMs: -diff, reached: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  // Round UP to whole seconds so the display only reads 0 at the exact target.
  let total = Math.ceil(diff / SECOND);
  const days = Math.floor(total / 86400);
  total -= days * 86400;
  const hours = Math.floor(total / 3600);
  total -= hours * 3600;
  const minutes = Math.floor(total / 60);
  const seconds = total - minutes * 60;
  return { totalMs: diff, overdueMs: 0, reached: false, days, hours, minutes, seconds };
}

export function evaluateCountdown(c: Countdown, now: number): CountdownView {
  const remaining = computeRemaining(c.targetTimestamp, now);
  return {
    countdown: c,
    remaining,
    urgency: urgencyFor(remaining.totalMs, remaining.reached),
    status: c.archivedAt !== null ? 'archived' : remaining.reached ? 'reached' : 'running',
  };
}

/** The soonest running (non-archived, not yet reached) countdown, or undefined. */
export function nearestRunning(countdowns: Countdown[], now: number): Countdown | undefined {
  return countdowns
    .filter((c) => c.archivedAt === null && c.targetTimestamp > now)
    .sort((a, b) => a.targetTimestamp - b.targetTimestamp)[0];
}

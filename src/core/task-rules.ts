/**
 * Pure rules for task deadlines and consequences. No storage, no Electron.
 * Remaining time always comes from the shared deadline engine
 * (target timestamp - now); nothing is ever decremented.
 */
import { computeRemaining } from './deadline-engine';
import type { Remaining } from './types';
import type { ConsequenceMode } from './settings';
import { HOUR } from './types';
import type { Task, TaskPhase, TaskStatus } from './task-types';

/** A deadline counts as "due soon" when it is less than this far away. */
export const DUE_SOON_MS = 48 * HOUR;

export interface ConsequenceConfig {
  enabled: boolean;
}

/** When the consequence fires: deadline plus grace. Null when the task has no deadline or no consequence mode. */
export function consequenceTrigger(t: Task): number | null {
  if (t.dueTimestamp === null || t.consequenceMode === 'none') return null;
  return t.dueTimestamp + t.graceMs;
}

export function effectiveMode(t: Task): ConsequenceMode | null {
  return t.consequenceMode === 'none' ? null : t.consequenceMode;
}

/** True if this task is currently armed: it has a deadline, a consequence mode, is open, and has not been resolved. */
export function isArmed(t: Task): boolean {
  return t.completedAt === null && t.archivedAt === null && t.consequenceResolvedAt === null && consequenceTrigger(t) !== null;
}

export function taskStatus(t: Task, now: number): TaskStatus {
  if (t.archivedAt !== null) return 'archived';
  if (t.completedAt !== null) return 'completed';
  if (t.dueTimestamp !== null && t.dueTimestamp <= now) {
    return t.consequenceResolvedAt !== null && t.consequenceMode !== 'none' ? 'failed' : 'overdue';
  }
  return 'active';
}

/** The five states a person cares about. Overdue tasks stay open and completable; only completing or archiving changes that. */
export function taskPhase(t: Task, now: number): TaskPhase {
  if (t.archivedAt !== null) return 'archived';
  if (t.completedAt !== null) return 'completed';
  if (t.dueTimestamp !== null) {
    if (t.dueTimestamp <= now) return 'overdue';
    if (t.dueTimestamp - now < DUE_SOON_MS) return 'due-soon';
  }
  return 'open';
}

/** Completed after the deadline that was in force at the time. */
export function completedLate(t: Task): boolean {
  return t.completedAt !== null && t.completedDueTimestamp !== null && t.completedAt > t.completedDueTimestamp;
}

export interface TaskTiming {
  /** Time until the deadline (never negative). Null if no deadline. */
  remaining: Remaining | null;
  /** Time until the character falls (deadline + grace). Null unless the consequence is armed. */
  untilConsequence: Remaining | null;
  inGracePeriod: boolean;
}

export function taskTiming(t: Task, now: number): TaskTiming {
  const remaining = t.dueTimestamp === null ? null : computeRemaining(t.dueTimestamp, now);
  const trigger = consequenceTrigger(t);
  const untilConsequence = trigger !== null && isArmed(t) ? computeRemaining(trigger, now) : null;
  const inGracePeriod = Boolean(remaining?.reached) && untilConsequence !== null && !untilConsequence.reached;
  return { remaining, untilConsequence, inGracePeriod };
}

/** Order for lists: nearest deadline first, undated last, then priority. */
export function compareByDeadline(a: Task, b: Task): number {
  if (a.dueTimestamp !== b.dueTimestamp) {
    if (a.dueTimestamp === null) return 1;
    if (b.dueTimestamp === null) return -1;
    return a.dueTimestamp - b.dueTimestamp;
  }
  return a.sortOrder - b.sortOrder || a.createdAt - b.createdAt;
}

/** Would setting `parentId` on `taskId` create a loop? */
export function wouldCreateCycle(tasks: Task[], taskId: string, parentId: string | null): boolean {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let cur = parentId;
  const seen = new Set<string>();
  while (cur !== null) {
    if (cur === taskId || seen.has(cur)) return true;
    seen.add(cur);
    cur = byId.get(cur)?.parentId ?? null;
  }
  return false;
}

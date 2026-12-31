/**
 * Statistics for the Home dashboard. Everything here is computed from the real
 * saved tasks (their completion times and deadlines). Nothing is sampled,
 * estimated or invented, and each function is pure so it can be tested.
 *
 * "Units of work" are tasks with no subtasks, so a group and its subtasks are
 * never counted twice.
 */
import { getSystemTimeZone, resolveWallClock } from './timezone';
import { compareByDeadline } from './task-rules';
import { overallProgress, units, type Progress } from './task-tree';
import type { Task } from './task-types';
import { DAY } from './types';

const keyFormatters = new Map<string, Intl.DateTimeFormat>();

/** The calendar date (YYYY-MM-DD) of an instant in a zone. */
export function localDateKey(ts: number, zone: string): string {
  let f = keyFormatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
    keyFormatters.set(zone, f);
  }
  return f.format(new Date(ts));
}

/** Midnight (00:00) at the start of the local day containing `ts`. DST-safe. */
export function startOfLocalDay(ts: number, zone: string): number {
  return resolveWallClock(localDateKey(ts, zone), '00:00', zone).timestamp;
}

/** Midnight at the start of the local day after the one containing `ts`. DST-safe (a day may be 23 or 25 hours). */
export function startOfNextLocalDay(ts: number, zone: string): number {
  return startOfLocalDay(startOfLocalDay(ts, zone) + DAY * 1.5, zone);
}

/** Start of the local day `n` days before the one containing `ts`. */
export function startOfLocalDayMinus(ts: number, n: number, zone: string): number {
  let day = startOfLocalDay(ts, zone);
  for (let i = 0; i < n; i++) day = startOfLocalDay(day - 1, zone);
  return day;
}

export interface DayBucket {
  /** Start of the local day. */
  start: number;
  key: string;
  count: number;
  isToday: boolean;
}

/** Completions per day for the last `days` days, oldest first, today last. Counts units of work. */
export function completionsPerDay(tasks: Task[], now: number, days = 7, zone = getSystemTimeZone()): DayBucket[] {
  const done = units(tasks).filter((t) => t.completedAt !== null);
  const buckets: DayBucket[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const start = startOfLocalDayMinus(now, i, zone);
    buckets.push({ start, key: localDateKey(start, zone), count: 0, isToday: i === 0 });
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  for (const t of done) {
    const b = byKey.get(localDateKey(t.completedAt!, zone));
    if (b) b.count++;
  }
  return buckets;
}

export interface WeekSummary {
  days: DayBucket[];
  total: number;
  activeDays: number;
  average: number;
  best: DayBucket | null;
  /** Completions in the seven days before these seven. */
  previousTotal: number;
}

export function weekSummary(tasks: Task[], now: number, zone = getSystemTimeZone()): WeekSummary {
  const fourteen = completionsPerDay(tasks, now, 14, zone);
  const days = fourteen.slice(7);
  const total = days.reduce((n, d) => n + d.count, 0);
  const best = days.reduce<DayBucket | null>((b, d) => (d.count > 0 && (!b || d.count > b.count) ? d : b), null);
  return {
    days,
    total,
    activeDays: days.filter((d) => d.count > 0).length,
    average: total / 7,
    best,
    previousTotal: fourteen.slice(0, 7).reduce((n, d) => n + d.count, 0),
  };
}

export interface WeekPoint {
  /** Start of the 7-day window. */
  start: number;
  count: number;
}

/** Completions in each of the last `weeks` rolling 7-day windows, oldest first. */
export function weeklyTrend(tasks: Task[], now: number, weeks = 6, zone = getSystemTimeZone()): WeekPoint[] {
  const perDay = completionsPerDay(tasks, now, weeks * 7, zone);
  const out: WeekPoint[] = [];
  for (let w = 0; w < weeks; w++) {
    const slice = perDay.slice(w * 7, w * 7 + 7);
    out.push({ start: slice[0].start, count: slice.reduce((n, d) => n + d.count, 0) });
  }
  return out;
}

export interface TodayProgress {
  completedToday: number;
  /** Open work that is due today or already overdue. */
  stillDue: number;
  /** 0..1, or null when nothing was due or done today. */
  fraction: number | null;
}

export function todayProgress(tasks: Task[], now: number, zone = getSystemTimeZone()): TodayProgress {
  const todayKey = localDateKey(now, zone);
  const completedToday = units(tasks).filter((t) => t.completedAt !== null && localDateKey(t.completedAt, zone) === todayKey).length;
  const tomorrowStart = startOfNextLocalDay(now, zone);
  const stillDue = units(tasks.filter((t) => t.archivedAt === null)).filter((t) => t.completedAt === null && t.dueTimestamp !== null && t.dueTimestamp < tomorrowStart).length;
  const denominator = completedToday + stillDue;
  return { completedToday, stillDue, fraction: denominator === 0 ? null : completedToday / denominator };
}

export interface Split {
  completed: number;
  /** Open and not yet late. */
  remaining: number;
  overdue: number;
  total: number;
}

/** Completed versus remaining work, counting each unit once. */
export function completionSplit(tasks: Task[], now: number): Split {
  const list = units(tasks.filter((t) => t.archivedAt === null));
  const completed = list.filter((t) => t.completedAt !== null).length;
  const overdue = list.filter((t) => t.completedAt === null && t.dueTimestamp !== null && t.dueTimestamp <= now).length;
  return { completed, overdue, remaining: list.length - completed - overdue, total: list.length };
}

const priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 } as const;

/** Open units of work, most urgent first: overdue (oldest first), then nearest deadline, then undated by priority. */
export function openWork(tasks: Task[]): Task[] {
  return units(tasks.filter((t) => t.archivedAt === null))
    .filter((t) => t.completedAt === null)
    .sort((a, b) => {
      const byDue = compareByDeadline(a, b);
      if (a.dueTimestamp === null && b.dueTimestamp === null) return priorityRank[a.priority] - priorityRank[b.priority] || byDue;
      return byDue;
    });
}

export const overdueTasks = (tasks: Task[], now: number): Task[] => openWork(tasks).filter((t) => t.dueTimestamp !== null && t.dueTimestamp <= now);

export const upcomingDeadlines = (tasks: Task[], now: number, limit = 6): Task[] =>
  openWork(tasks).filter((t) => t.dueTimestamp !== null && t.dueTimestamp > now).slice(0, limit);

/** The task to work on now: the most overdue, else the nearest deadline, else the highest priority. */
export const currentTask = (tasks: Task[]): Task | null => openWork(tasks)[0] ?? null;

/** Today's priorities: overdue and due-today work first, then urgent/high priority, capped. */
export function todaysPriorities(tasks: Task[], now: number, limit = 6, zone = getSystemTimeZone()): Task[] {
  const tomorrow = startOfNextLocalDay(now, zone);
  const open = openWork(tasks);
  const rank = (t: Task): number => (t.dueTimestamp !== null && t.dueTimestamp < tomorrow ? 0 : t.priority === 'urgent' ? 1 : t.priority === 'high' ? 2 : 3);
  return open
    .map((t, i) => ({ t, i, r: rank(t) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.t);
}

/** Overall journey progress: effort-weighted completion of all active work (parents never double counted). */
export function journeyProgress(tasks: Task[]): { fraction: number; progress: Progress } {
  const progress = overallProgress(tasks);
  return { fraction: progress.totalWeight === 0 ? 0 : progress.doneWeight / progress.totalWeight, progress };
}


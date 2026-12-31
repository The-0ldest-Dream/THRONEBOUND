/**
 * Routines: recurring checklists. Days are civil dates ("YYYY-MM-DD"), so
 * schedules are unaffected by daylight saving.
 */
import { addDays, parseKey, splitTime, weekdayOf } from './datetime';

export type ScheduleType = 'daily' | 'weekdays' | 'weekly' | 'interval';
export interface Schedule {
  type: ScheduleType;
  /** 0 = Sunday. Used by "weekdays" (any number) and "weekly" (one). */
  days: number[];
  /** "interval": every N days, counted from the start date. */
  every: number;
}
export interface RoutineInput {
  name: string;
  description?: string;
  items: Array<{ id?: string; title: string }>;
  schedule: Schedule;
  time?: string | null;
  reminder?: boolean;
  environment?: string;
  foe?: string | null;
}
export interface Routine {
  id: string;
  name: string;
  description: string;
  items: Array<{ id: string; title: string }>;
  schedule: Schedule;
  time: string | null;
  reminder: boolean;
  environment: string;
  foe: string | null;
  startDate: string;
  paused: boolean;
}
export interface RunItem {
  itemId: string;
  title: string;
  done: boolean;
}
/** One scheduled day of one routine. */
export interface Run {
  routineId: string;
  date: string;
  items: RunItem[];
}
export type RunState = 'done' | 'partial' | 'pending' | 'missed';
export interface RoutineView extends Routine {
  today: Run | null;
  /** Newest first, excluding today. */
  history: Run[];
  nextDate: string | null;
}

export function isScheduled(s: Schedule, startDate: string, date: string): boolean {
  if (date < startDate) return false;
  if (s.type === 'daily') return true;
  if (s.type === 'weekdays' || s.type === 'weekly') return s.days.includes(weekdayOf(date));
  const a = parseKey(startDate)!, b = parseKey(date)!;
  const diff = Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
  return diff % Math.max(1, s.every) === 0;
}

export function nextScheduled(s: Schedule, startDate: string, after: string): string | null {
  let d = after;
  for (let i = 0; i < 400; i++) {
    d = addDays(d, 1);
    if (isScheduled(s, startDate, d)) return d;
  }
  return null;
}

export function runState(run: Run, today: string): RunState {
  const done = run.items.filter((i) => i.done).length;
  if (run.items.length > 0 && done === run.items.length) return 'done';
  if (run.date < today) return 'missed';
  return done > 0 ? 'partial' : 'pending';
}

/** Consecutive completed scheduled days, ending with the most recent (an unfinished today does not break it). */
export function streak(view: RoutineView, today: string): number {
  const runs = [...(view.today ? [view.today] : []), ...view.history];
  let n = 0;
  for (const r of runs) {
    const s = runState(r, today);
    if (s === 'done') n++;
    else if (r.date !== today) break;
  }
  return n;
}

export function describeSchedule(s: Schedule): string {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  if (s.type === 'daily') return 'Every day';
  if (s.type === 'interval') return s.every === 1 ? 'Every day' : `Every ${s.every} days`;
  const days = [...s.days].sort().map((d) => names[d]).join(', ');
  return s.type === 'weekly' ? `Weekly on ${days}` : days;
}

export function validateRoutine(input: RoutineInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.name?.trim()) errors.name = 'Give the routine a name.';
  else if (input.name.trim().length > 80) errors.name = 'Keep the name under 80 characters.';
  const items = (input.items ?? []).filter((i) => i.title?.trim());
  if (items.length === 0) errors.items = 'Add at least one step.';
  if (items.length > 50) errors.items = 'Use at most 50 steps.';
  const s = input.schedule;
  if (!s || !['daily', 'weekdays', 'weekly', 'interval'].includes(s.type)) errors.schedule = 'Choose a schedule.';
  else if ((s.type === 'weekdays' || s.type === 'weekly') && (!s.days.length || s.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6))) errors.schedule = 'Choose at least one day.';
  else if (s.type === 'weekly' && s.days.length !== 1) errors.schedule = 'Weekly routines use one day.';
  else if (s.type === 'interval' && (!Number.isInteger(s.every) || s.every < 1 || s.every > 365)) errors.schedule = 'Repeat every 1 to 365 days.';
  if (input.time && !splitTime(input.time)) errors.time = 'Enter a time like 07:30, or leave it empty.';
  if (input.reminder && !input.time) errors.time = 'A reminder needs a time.';
  return errors;
}

import type { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import type { DeadlineSource } from '../core/clock';
import { addDays, wallClock } from '../core/datetime';
import { isScheduled, nextScheduled, validateRoutine, type Routine, type RoutineInput, type RoutineView, type Run } from '../core/routines';
import { resolveWallClock } from '../core/timezone';
import type { Result } from '../core/types';

interface Row {
  id: string; name: string; description: string; items: string; schedule: string; time: string | null; reminder: number;
  environment: string; foe: string | null; start_date: string; paused: number; synced_through: string;
}
const toRoutine = (r: Row): Routine => ({
  id: r.id, name: r.name, description: r.description, items: JSON.parse(r.items), schedule: JSON.parse(r.schedule), time: r.time,
  reminder: r.reminder === 1, environment: r.environment, foe: r.foe, startDate: r.start_date, paused: r.paused === 1,
});
/** Longest gap filled in as "missed" after the app has not been opened. */
const MAX_BACKFILL = 400;

/**
 * Routines and their daily records. A record exists at most once per routine per
 * day (primary key), so restarts, wake-ups and time-zone changes cannot duplicate it.
 */
export class RoutineStore {
  private listeners = new Set<() => void>();
  constructor(private readonly db: DatabaseSync, private readonly deps: { now: () => number; zone: () => string }) {}

  onChanged(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private changed(): void {
    for (const fn of this.listeners) fn();
  }
  today(): string {
    return wallClock(this.deps.now(), this.deps.zone()).date;
  }
  private rows(): Row[] {
    return this.db.prepare('SELECT * FROM routines ORDER BY time IS NULL, time, name COLLATE NOCASE').all() as unknown as Row[];
  }
  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private addRun(r: Routine, date: string): void {
    this.db.prepare('INSERT OR IGNORE INTO routine_runs (routine_id, date, items) VALUES (?,?,?)')
      .run(r.id, date, JSON.stringify(r.items.map((i) => ({ itemId: i.id, title: i.title, done: false }))));
  }

  /** Create records for every scheduled day up to today. Safe to call any number of times. */
  sync(): boolean {
    const today = this.today();
    const due = this.rows().filter((r) => r.synced_through < today);
    if (due.length === 0) return false;
    this.tx(() => {
      for (const row of due) {
        const r = toRoutine(row);
        if (!r.paused) {
          let d = addDays(row.synced_through, 1);
          if (d < addDays(today, -MAX_BACKFILL)) d = addDays(today, -MAX_BACKFILL);
          for (; d <= today; d = addDays(d, 1)) if (isScheduled(r.schedule, r.startDate, d)) this.addRun(r, d);
        }
        this.db.prepare('UPDATE routines SET synced_through = ? WHERE id = ?').run(today, r.id);
      }
    });
    return true;
  }

  private run(id: string, date: string): Run | null {
    const r = this.db.prepare('SELECT items FROM routine_runs WHERE routine_id = ? AND date = ?').get(id, date) as { items: string } | undefined;
    return r ? { routineId: id, date, items: JSON.parse(r.items) } : null;
  }

  list(): RoutineView[] {
    this.sync();
    const today = this.today();
    return this.rows().map((row) => {
      const r = toRoutine(row);
      const history = (this.db.prepare('SELECT date, items FROM routine_runs WHERE routine_id = ? AND date < ? ORDER BY date DESC LIMIT 60').all(r.id, today) as unknown as Array<{ date: string; items: string }>)
        .map((h) => ({ routineId: r.id, date: h.date, items: JSON.parse(h.items) }));
      return { ...r, today: this.run(r.id, today), history, nextDate: r.paused ? null : nextScheduled(r.schedule, r.startDate, today) };
    });
  }

  /** Create (no id) or edit a routine. Past records are never rewritten; today's follows the new steps. */
  save(input: RoutineInput, id?: string): Result<string> {
    const errors = validateRoutine(input);
    if (Object.keys(errors).length) return { ok: false, errors };
    this.sync();
    const today = this.today();
    const existing = id ? this.rows().find((r) => r.id === id) : undefined;
    if (id && !existing) return { ok: false, errors: { name: 'That routine no longer exists.' } };
    const r: Routine = {
      id: id ?? crypto.randomUUID(),
      name: input.name.trim(),
      description: (input.description ?? '').trim().slice(0, 1000),
      items: input.items.filter((i) => i.title.trim()).map((i) => ({ id: i.id ?? crypto.randomUUID(), title: i.title.trim().slice(0, 200) })),
      schedule: input.schedule,
      time: input.time || null,
      reminder: Boolean(input.reminder && input.time),
      environment: input.environment || 'sunrise-temple',
      foe: input.foe ?? null,
      startDate: existing?.start_date ?? today,
      paused: existing?.paused === 1,
    };
    const values = [r.name, r.description, JSON.stringify(r.items), JSON.stringify(r.schedule), r.time, r.reminder ? 1 : 0, r.environment, r.foe];
    this.tx(() => {
      if (existing) {
        this.db.prepare('UPDATE routines SET name=?, description=?, items=?, schedule=?, time=?, reminder=?, environment=?, foe=?, reminded=NULL WHERE id=?').run(...values, r.id);
      } else {
        this.db.prepare('INSERT INTO routines (name, description, items, schedule, time, reminder, environment, foe, id, start_date, paused, synced_through) VALUES (?,?,?,?,?,?,?,?,?,?,0,?)')
          .run(...values, r.id, today, today);
      }
      if (r.paused) return;
      const run = this.run(r.id, today);
      if (isScheduled(r.schedule, r.startDate, today)) {
        if (!run) this.addRun(r, today);
        else {
          const done = new Set(run.items.filter((i) => i.done).map((i) => i.itemId));
          this.db.prepare('UPDATE routine_runs SET items=? WHERE routine_id=? AND date=?').run(JSON.stringify(r.items.map((i) => ({ itemId: i.id, title: i.title, done: done.has(i.id) }))), r.id, today);
        }
      } else if (run && run.items.every((i) => !i.done)) this.db.prepare('DELETE FROM routine_runs WHERE routine_id=? AND date=?').run(r.id, today);
    });
    this.changed();
    return { ok: true, value: r.id };
  }

  /** Tick or untick a step of today's record. */
  check(id: string, itemId: string, done: boolean): boolean {
    this.sync();
    const run = this.run(id, this.today());
    if (!run?.items.some((i) => i.itemId === itemId)) return false;
    run.items = run.items.map((i) => (i.itemId === itemId ? { ...i, done } : i));
    this.db.prepare('UPDATE routine_runs SET items=? WHERE routine_id=? AND date=?').run(JSON.stringify(run.items), id, run.date);
    this.changed();
    return true;
  }

  /** Paused days are not recorded, so they never count as missed. */
  setPaused(id: string, paused: boolean): void {
    this.sync();
    const today = this.today();
    this.db.prepare('UPDATE routines SET paused=?, synced_through=? WHERE id=?').run(paused ? 1 : 0, today, id);
    const row = this.rows().find((r) => r.id === id);
    if (row && !paused && isScheduled(toRoutine(row).schedule, row.start_date, today)) this.addRun(toRoutine(row), today);
    if (paused) {
      const run = this.run(id, today);
      if (run && run.items.every((i) => !i.done)) this.db.prepare('DELETE FROM routine_runs WHERE routine_id=? AND date=?').run(id, today);
    }
    this.changed();
  }

  remove(id: string): boolean {
    const n = Number(this.db.prepare('DELETE FROM routines WHERE id = ?').run(id).changes);
    this.changed();
    return n === 1;
  }

  name(id: string): string {
    return this.rows().find((r) => r.id === id)?.name ?? '';
  }

  /** Reminders (and the daily roll-over) ride on the existing deadline clock; no extra timer. */
  asDeadlineSource(): DeadlineSource {
    return {
      kind: 'routine',
      listTracked: () => {
        if (this.sync()) this.changed();
        const today = this.today();
        return this.rows()
          .filter((r) => r.reminder === 1 && r.paused === 0 && r.time)
          .filter((r) => this.run(r.id, today)?.items.some((i) => !i.done))
          .map((r) => ({ id: r.id, targetTimestamp: resolveWallClock(today, r.time!, this.deps.zone()).timestamp, thresholdsMs: [], firedThresholdsMs: [], reachedAt: (r as Row & { reminded: string | null }).reminded === today ? 1 : null }));
      },
      markReached: (id) => Number(this.db.prepare('UPDATE routines SET reminded=? WHERE id=? AND (reminded IS NULL OR reminded<>?)').run(this.today(), id, this.today()).changes) === 1,
      markThresholdFired: () => false,
    };
  }
}

import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { CountdownRepository } from '../core/repository';
import type { Countdown, CountdownEvent, CountdownEventKind } from '../core/types';

interface Row {
  id: string;
  title: string;
  description: string;
  local_date: string;
  local_time: string;
  time_zone: string;
  follow_system_zone: number;
  target_ts: number;
  is_primary: number;
  notify_before_ms: string;
  created_at: number;
  updated_at: number;
  reached_at: number | null;
  archived_at: number | null;
}

const toCountdown = (r: Row): Countdown => ({
  id: r.id,
  title: r.title,
  description: r.description,
  localDate: r.local_date,
  localTime: r.local_time,
  timeZone: r.time_zone,
  followSystemZone: r.follow_system_zone === 1,
  targetTimestamp: Number(r.target_ts),
  isPrimary: r.is_primary === 1,
  notifyBeforeMs: JSON.parse(r.notify_before_ms) as number[],
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  reachedAt: r.reached_at === null ? null : Number(r.reached_at),
  archivedAt: r.archived_at === null ? null : Number(r.archived_at),
});

export class SqliteCountdownRepository implements CountdownRepository {
  private depth = 0;

  constructor(private readonly db: DatabaseSync) {}

  transaction<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.depth++;
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    } finally {
      this.depth--;
    }
  }

  list(): Countdown[] {
    return (this.db.prepare('SELECT * FROM countdowns ORDER BY target_ts ASC').all() as unknown as Row[]).map(toCountdown);
  }

  get(id: string): Countdown | undefined {
    const row = this.db.prepare('SELECT * FROM countdowns WHERE id = ?').get(id) as unknown as Row | undefined;
    return row ? toCountdown(row) : undefined;
  }

  private values(c: Countdown): SQLInputValue[] {
    return [
      c.title,
      c.description,
      c.localDate,
      c.localTime,
      c.timeZone,
      c.followSystemZone ? 1 : 0,
      c.targetTimestamp,
      JSON.stringify(c.notifyBeforeMs),
      c.createdAt,
      c.updatedAt,
      c.reachedAt,
      c.archivedAt,
    ];
  }

  insert(c: Countdown): void {
    this.db
      .prepare(
        `INSERT INTO countdowns (title, description, local_date, local_time, time_zone, follow_system_zone, target_ts,
           notify_before_ms, created_at, updated_at, reached_at, archived_at, id, is_primary)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0)`,
      )
      .run(...this.values(c), c.id);
  }

  update(c: Countdown): void {
    // is_primary is changed only through setPrimary so the one-primary rule holds.
    this.db
      .prepare(
        `UPDATE countdowns SET title=?, description=?, local_date=?, local_time=?, time_zone=?, follow_system_zone=?,
           target_ts=?, notify_before_ms=?, created_at=?, updated_at=?, reached_at=?, archived_at=? WHERE id=?`,
      )
      .run(...this.values(c), c.id);
  }

  delete(id: string): boolean {
    return Number(this.db.prepare('DELETE FROM countdowns WHERE id = ?').run(id).changes) > 0;
  }

  setPrimary(id: string | null): void {
    this.transaction(() => {
      this.db.exec('UPDATE countdowns SET is_primary = 0 WHERE is_primary = 1');
      if (id !== null) this.db.prepare('UPDATE countdowns SET is_primary = 1 WHERE id = ?').run(id);
    });
  }

  markReached(id: string, at: number): boolean {
    return Number(this.db.prepare('UPDATE countdowns SET reached_at = ? WHERE id = ? AND reached_at IS NULL').run(at, id).changes) === 1;
  }

  clearReached(id: string): void {
    this.db.prepare('UPDATE countdowns SET reached_at = NULL WHERE id = ?').run(id);
  }

  getFiredThresholds(id: string): number[] {
    return (
      this.db.prepare('SELECT threshold_ms FROM countdown_thresholds_fired WHERE countdown_id = ?').all(id) as unknown as Array<{
        threshold_ms: number;
      }>
    ).map((r) => Number(r.threshold_ms));
  }

  markThresholdFired(id: string, thresholdMs: number, at: number): boolean {
    return (
      Number(
        this.db
          .prepare('INSERT OR IGNORE INTO countdown_thresholds_fired (countdown_id, threshold_ms, fired_at) VALUES (?,?,?)')
          .run(id, thresholdMs, at).changes,
      ) === 1
    );
  }

  clearFiredThresholds(id: string): void {
    this.db.prepare('DELETE FROM countdown_thresholds_fired WHERE countdown_id = ?').run(id);
  }

  addEvent(countdownId: string, at: number, kind: CountdownEventKind, data: Record<string, unknown> = {}): void {
    this.db.prepare('INSERT INTO countdown_events (countdown_id, at, kind, data) VALUES (?,?,?,?)').run(countdownId, at, kind, JSON.stringify(data));
  }

  listEvents(countdownId: string, limit = 100): CountdownEvent[] {
    const rows = this.db
      .prepare('SELECT id, countdown_id, at, kind, data FROM countdown_events WHERE countdown_id = ? ORDER BY at DESC, id DESC LIMIT ?')
      .all(countdownId, limit) as unknown as Array<{ id: number; countdown_id: string; at: number; kind: CountdownEventKind; data: string }>;
    return rows.map((r) => ({ id: Number(r.id), countdownId: r.countdown_id, at: Number(r.at), kind: r.kind, data: JSON.parse(r.data) as Record<string, unknown> }));
  }
}

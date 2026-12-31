import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { TaskRepository } from '../core/task-repository';
import type { Checkpoint, ConsequenceEvent, Task, TaskEvent, TaskEventKind } from '../core/task-types';

interface TaskRow {
  id: string; title: string; description: string; parent_id: string | null; created_at: number; updated_at: number;
  due_date: string | null; due_time: string | null; due_time_zone: string | null; due_ts: number | null;
  original_due_ts: number | null; completed_due_ts: number | null;
  completed_at: number | null; priority: Task['priority']; effort_weight: number; consequence_mode: Task['consequenceMode'];
  grace_ms: number; consequence_resolved_at: number | null; archived_at: number | null; sort_order: number;
}

const n = (v: number | null): number | null => (v === null ? null : Number(v));

const toTask = (r: TaskRow): Task => ({
  id: r.id, title: r.title, description: r.description, parentId: r.parent_id,
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
  dueDate: r.due_date, dueTime: r.due_time, dueTimeZone: r.due_time_zone, dueTimestamp: n(r.due_ts),
  originalDueTimestamp: n(r.original_due_ts), completedDueTimestamp: n(r.completed_due_ts),
  completedAt: n(r.completed_at), priority: r.priority, effortWeight: Number(r.effort_weight),
  consequenceMode: r.consequence_mode, graceMs: Number(r.grace_ms), consequenceResolvedAt: n(r.consequence_resolved_at),
  archivedAt: n(r.archived_at), sortOrder: Number(r.sort_order),
});

interface CpRow { id: number; task_id: string; title: string; created_at: number; valid: number }
const toCp = (r: CpRow): Checkpoint => ({ id: Number(r.id), taskId: r.task_id, title: r.title, createdAt: Number(r.created_at), valid: r.valid === 1 });

interface CeRow {
  id: number; task_id: string; task_title: string; at: number; deadline_ts: number; grace_ms: number; mode: ConsequenceEvent['mode'];
  outcome: ConsequenceEvent['outcome']; suppressed_reason: ConsequenceEvent['suppressedReason']; respawn_checkpoint_id: number | null;
  respawn_title: string | null; missed_while_away: number; acknowledged_at: number | null;
}
const toCe = (r: CeRow): ConsequenceEvent => ({
  id: Number(r.id), taskId: r.task_id, taskTitle: r.task_title, at: Number(r.at), deadlineTimestamp: Number(r.deadline_ts),
  graceMs: Number(r.grace_ms), mode: r.mode, outcome: r.outcome, suppressedReason: r.suppressed_reason,
  respawnCheckpointId: n(r.respawn_checkpoint_id), respawnCheckpointTitle: r.respawn_title,
  missedWhileAway: r.missed_while_away === 1, acknowledgedAt: n(r.acknowledged_at),
});

const CE_SELECT = `SELECT e.*, t.title AS task_title, c.title AS respawn_title
  FROM consequence_events e JOIN tasks t ON t.id = e.task_id LEFT JOIN checkpoints c ON c.id = e.respawn_checkpoint_id`;

export class SqliteTaskRepository implements TaskRepository {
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

  list(): Task[] {
    return (this.db.prepare('SELECT * FROM tasks ORDER BY sort_order ASC, created_at ASC').all() as unknown as TaskRow[]).map(toTask);
  }
  get(id: string): Task | undefined {
    const r = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as unknown as TaskRow | undefined;
    return r ? toTask(r) : undefined;
  }
  deleteMany(ids: string[]): void {
    // Another task's fall may point at a checkpoint of a deleted task ("respawned there").
    // That record stays; only its pointer is cleared, otherwise the delete would be refused.
    const unlink = this.db.prepare('UPDATE consequence_events SET respawn_checkpoint_id = NULL WHERE respawn_checkpoint_id IN (SELECT id FROM checkpoints WHERE task_id = ?)');
    const stmt = this.db.prepare('DELETE FROM tasks WHERE id = ?');
    this.transaction(() => {
      ids.forEach((id) => unlink.run(id));
      ids.forEach((id) => stmt.run(id));
    });
  }
  nextSortOrder(): number {
    return Number((this.db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM tasks').get() as { n: number }).n);
  }

  private values(t: Task): SQLInputValue[] {
    return [t.title, t.description, t.parentId, t.createdAt, t.updatedAt, t.dueDate, t.dueTime, t.dueTimeZone, t.dueTimestamp,
      t.originalDueTimestamp, t.completedDueTimestamp, t.completedAt, t.priority, t.effortWeight, t.consequenceMode, t.graceMs, t.consequenceResolvedAt, t.archivedAt, t.sortOrder];
  }
  insert(t: Task): void {
    this.db.prepare(`INSERT INTO tasks (title, description, parent_id, created_at, updated_at, due_date, due_time, due_time_zone, due_ts,
      original_due_ts, completed_due_ts, completed_at, priority, effort_weight, consequence_mode, grace_ms, consequence_resolved_at, archived_at, sort_order, id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(...this.values(t), t.id);
  }
  update(t: Task): void {
    this.db.prepare(`UPDATE tasks SET title=?, description=?, parent_id=?, created_at=?, updated_at=?, due_date=?, due_time=?, due_time_zone=?, due_ts=?,
      original_due_ts=?, completed_due_ts=?, completed_at=?, priority=?, effort_weight=?, consequence_mode=?, grace_ms=?, consequence_resolved_at=?, archived_at=?, sort_order=? WHERE id=?`)
      .run(...this.values(t), t.id);
  }

  addEvent(taskId: string, at: number, kind: TaskEventKind, data: Record<string, unknown> = {}): void {
    this.db.prepare('INSERT INTO task_events (task_id, at, kind, data) VALUES (?,?,?,?)').run(taskId, at, kind, JSON.stringify(data));
  }
  listEvents(taskId: string, limit = 100): TaskEvent[] {
    const rows = this.db.prepare('SELECT id, task_id, at, kind, data FROM task_events WHERE task_id = ? ORDER BY at DESC, id DESC LIMIT ?')
      .all(taskId, limit) as unknown as Array<{ id: number; task_id: string; at: number; kind: TaskEventKind; data: string }>;
    return rows.map((r) => ({ id: Number(r.id), taskId: r.task_id, at: Number(r.at), kind: r.kind, data: JSON.parse(r.data) as Record<string, unknown> }));
  }

  addCheckpoint(taskId: string, title: string, at: number): Checkpoint {
    const res = this.db.prepare('INSERT INTO checkpoints (task_id, title, created_at, valid) VALUES (?,?,?,1)').run(taskId, title, at);
    return { id: Number(res.lastInsertRowid), taskId, title, createdAt: at, valid: true };
  }
  invalidateCheckpoints(taskId: string): void {
    this.db.prepare('UPDATE checkpoints SET valid = 0 WHERE task_id = ?').run(taskId);
  }
  latestValidCheckpoint(): Checkpoint | undefined {
    const r = this.db.prepare('SELECT * FROM checkpoints WHERE valid = 1 ORDER BY created_at DESC, id DESC LIMIT 1').get() as unknown as CpRow | undefined;
    return r ? toCp(r) : undefined;
  }
  countValidCheckpoints(): number {
    return Number((this.db.prepare('SELECT COUNT(*) AS n FROM checkpoints WHERE valid = 1').get() as { n: number }).n);
  }

  resolveConsequence(input: Parameters<TaskRepository['resolveConsequence']>[0]): ConsequenceEvent | null {
    return this.transaction(() => {
      const marked = this.db.prepare(
        'UPDATE tasks SET consequence_resolved_at = ? WHERE id = ? AND consequence_resolved_at IS NULL AND completed_at IS NULL',
      ).run(input.at, input.taskId);
      if (Number(marked.changes) !== 1) return null;
      const ins = this.db.prepare(`INSERT OR IGNORE INTO consequence_events
        (task_id, at, deadline_ts, grace_ms, mode, outcome, suppressed_reason, respawn_checkpoint_id, missed_while_away, acknowledged_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
        input.taskId, input.at, input.deadlineTimestamp, input.graceMs, input.mode, input.outcome, input.suppressedReason,
        input.respawnCheckpointId, input.missedWhileAway ? 1 : 0,
        // suppressed outcomes need no ceremony, so they are born acknowledged
        input.outcome === 'suppressed' ? input.at : null,
      );
      if (Number(ins.changes) !== 1) return null;
      const row = this.db.prepare(`${CE_SELECT} WHERE e.id = ?`).get(Number(ins.lastInsertRowid)) as unknown as CeRow;
      return toCe(row);
    });
  }
  clearConsequenceResolution(taskId: string): void {
    this.db.prepare('UPDATE tasks SET consequence_resolved_at = NULL WHERE id = ?').run(taskId);
  }
  listConsequences(taskId?: string, limit = 100): ConsequenceEvent[] {
    const rows = (taskId
      ? this.db.prepare(`${CE_SELECT} WHERE e.task_id = ? ORDER BY e.at DESC, e.id DESC LIMIT ?`).all(taskId, limit)
      : this.db.prepare(`${CE_SELECT} ORDER BY e.at DESC, e.id DESC LIMIT ?`).all(limit)) as unknown as CeRow[];
    return rows.map(toCe);
  }
  pendingConsequences(): ConsequenceEvent[] {
    return (this.db.prepare(`${CE_SELECT} WHERE e.acknowledged_at IS NULL ORDER BY e.at ASC, e.id ASC`).all() as unknown as CeRow[]).map(toCe);
  }
  acknowledgeConsequences(ids: number[], at: number): void {
    const stmt = this.db.prepare('UPDATE consequence_events SET acknowledged_at = ? WHERE id = ? AND acknowledged_at IS NULL');
    this.transaction(() => ids.forEach((id) => stmt.run(at, id)));
  }
  countDeaths(): { total: number; lastAt: number | null } {
    const r = this.db.prepare("SELECT COUNT(*) AS n, MAX(at) AS last FROM consequence_events WHERE outcome = 'death'").get() as { n: number; last: number | null };
    return { total: Number(r.n), lastAt: r.last === null ? null : Number(r.last) };
  }
}

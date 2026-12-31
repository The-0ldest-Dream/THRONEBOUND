import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DAY, HOUR, MINUTE, SECOND } from '../src/core/types';
import { taskStatus, taskTiming, wouldCreateCycle } from '../src/core/task-rules';
import { formatCompact } from '../src/core/format';
import { MIGRATIONS, migrate, openDatabase, getUserVersion } from '../src/main/database';
import { ok, stack } from './helpers';

const due = (time: string, extra: Record<string, unknown> = {}) => ({ title: 'Passport application', dueDate: '2026-12-19', dueTime: time, dueTimeZone: 'UTC', ...extra });
/** Start of each test: 2026-12-19 10:00 UTC. */

describe('task deadlines', () => {
  it('stores a deadline and shows time remaining from target - now (never a stored counter)', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('12:32')));
    expect(t.dueTimestamp).toBe(Date.parse('2026-12-19T12:32:00Z'));
    const timing = taskTiming(t, s.w.now);
    expect([timing.remaining!.hours, timing.remaining!.minutes]).toEqual([2, 32]);
    s.w.sleep(90 * MINUTE); // no ticks happened; the answer is still exact
    expect(formatCompact(taskTiming(t, s.w.now).remaining!, true)).toBe('01h 02m 00s');
  });

  it('validates input and explains each problem', () => {
    const s = stack();
    const r = s.tasks.create({ title: ' ', dueDate: '2026-12-19', priority: 'epic' as never, effortWeight: 0, consequenceMode: 'normal', graceMs: -5 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['dueTime', 'effortWeight', 'graceMs', 'priority', 'title']);
    expect(s.tasks.create(due('09:00')).ok).toBe(false); // in the past
    const noDeadlineButConsequence = s.tasks.create({ title: 'x', consequenceMode: 'strict' });
    expect(noDeadlineButConsequence.ok).toBe(false);
    expect(s.tasks.create({ title: 'No deadline at all' }).ok).toBe(true);
  });

  it('keeps an extensible hierarchy: parents must exist and cannot form loops', () => {
    const s = stack();
    const parent = ok(s.tasks.create({ title: 'ABROAD' }));
    const child = ok(s.tasks.create({ title: 'PASSPORT', parentId: parent.id }));
    expect(s.tasks.create({ title: 'x', parentId: 'ghost' }).ok).toBe(false);
    expect(s.tasks.update(parent.id, { parentId: child.id }).ok).toBe(false);
    expect(wouldCreateCycle(s.tasks.list(), parent.id, child.id)).toBe(true);
    expect(s.tasks.update(child.id, { parentId: null }).ok).toBe(true);
  });
});

describe('completing before the deadline', () => {
  it('creates a checkpoint, never triggers a consequence, and is not affected by later deadline passing', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:30', { consequenceMode: 'normal' })));
    s.clock.start();
    s.w.advance(10 * MINUTE);
    ok(s.tasks.complete(t.id));
    expect(s.tasks.character().location?.taskId).toBe(t.id);
    expect(s.tasks.character().checkpointCount).toBe(1);
    s.w.advance(2 * HOUR);
    expect(s.deaths).toHaveLength(0);
    expect(taskStatus(s.tasks.list()[0], s.w.now)).toBe('completed');
    expect(s.tasks.character().deathsTotal).toBe(0);
  });
});

describe('missing a deadline', () => {
  it('normal mode: dies once at the deadline, respawns at the latest completed checkpoint, keeps all data', () => {
    const s = stack();
    const first = ok(s.tasks.create({ title: 'Warm-up' }));
    const second = ok(s.tasks.create({ title: 'Second step' }));
    ok(s.tasks.complete(first.id));
    s.w.advance(1 * MINUTE);
    ok(s.tasks.complete(second.id));
    const doomed = ok(s.tasks.create(due('10:30', { consequenceMode: 'normal' })));
    s.clock.start(); // it is 10:01 now, the deadline is 10:30
    s.w.advance(28 * MINUTE + 59 * SECOND);
    expect(s.deaths).toHaveLength(0);
    expect(taskStatus(s.tasks.list().find((t) => t.id === doomed.id)!, s.w.now)).toBe('active');
    s.w.advance(1 * SECOND);
    expect(s.deaths).toHaveLength(1);
    const e = s.deaths[0];
    expect(e).toMatchObject({ taskId: doomed.id, mode: 'normal', outcome: 'death', respawnCheckpointTitle: 'Second step', missedWhileAway: false });
    // nothing was deleted
    const all = s.tasks.list();
    expect(all).toHaveLength(3);
    expect(all.filter((t) => t.completedAt !== null).map((t) => t.title)).toEqual(['Warm-up', 'Second step']);
    expect(s.tasks.character().checkpointCount).toBe(2);
    expect(taskStatus(all.find((t) => t.id === doomed.id)!, s.w.now)).toBe('failed');
    s.w.advance(DAY);
    expect(s.deaths).toHaveLength(1); // once only
  });

  it('visual-only: shows the effect but records no respawn and moves nothing', () => {
    const s = stack();
    ok(s.tasks.complete(ok(s.tasks.create({ title: 'Done' })).id));
    ok(s.tasks.create(due('10:05', { consequenceMode: 'visual' })));
    s.clock.start();
    s.w.advance(6 * MINUTE);
    expect(s.deaths).toHaveLength(1);
    expect(s.deaths[0]).toMatchObject({ mode: 'visual', outcome: 'death', respawnCheckpointId: null });
    expect(s.tasks.character().location?.title).toBe('Done');
  });

  it('strict: respawns at the latest checkpoint, flagged strict, and still deletes nothing', () => {
    const s = stack();
    ok(s.tasks.complete(ok(s.tasks.create({ title: 'Done' })).id));
    ok(s.tasks.create(due('10:05', { consequenceMode: 'strict' })));
    s.clock.start();
    s.w.advance(6 * MINUTE);
    expect(s.deaths[0]).toMatchObject({ mode: 'strict', respawnCheckpointTitle: 'Done' });
    expect(s.tasks.list()).toHaveLength(2);
  });

  it('with no checkpoint yet the character respawns at the start of the journey', () => {
    const s = stack();
    ok(s.tasks.create(due('10:05', { consequenceMode: 'normal' })));
    s.clock.start();
    s.w.advance(6 * MINUTE);
    expect(s.deaths[0].respawnCheckpointId).toBeNull();
    expect(s.tasks.character().location).toBeNull();
  });

  it('a task without consequences stays overdue but never kills; tasks without deadlines never trigger', () => {
    const s = stack();
    const plain = ok(s.tasks.create(due('10:05'))); // consequenceMode none
    ok(s.tasks.create({ title: 'Someday' }));
    s.clock.start();
    s.w.advance(3 * DAY);
    expect(s.deaths).toHaveLength(0);
    expect(taskStatus(s.tasks.list().find((t) => t.id === plain.id)!, s.w.now)).toBe('overdue');
    expect(s.tasks.character().pendingEvents).toHaveLength(0);
  });
});

describe('grace period', () => {
  it('the task is overdue at the deadline but the consequence waits for deadline + grace', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:10', { consequenceMode: 'normal', graceMs: 15 * MINUTE })));
    s.clock.start();
    s.w.advance(10 * MINUTE + SECOND);
    const mid = s.tasks.list()[0];
    expect(taskStatus(mid, s.w.now)).toBe('overdue');
    expect(taskTiming(mid, s.w.now).inGracePeriod).toBe(true);
    expect(taskTiming(mid, s.w.now).untilConsequence!.minutes).toBe(14);
    expect(s.deaths).toHaveLength(0);
    s.w.advance(14 * MINUTE + 58 * SECOND);
    expect(s.deaths).toHaveLength(0);
    s.w.advance(2 * SECOND);
    expect(s.deaths).toHaveLength(1);
    expect(s.deaths[0].graceMs).toBe(15 * MINUTE);
    expect(t.id).toBe(s.deaths[0].taskId);
  });

  it('completing inside the grace period saves the character', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:10', { consequenceMode: 'strict', graceMs: 30 * MINUTE })));
    s.clock.start();
    s.w.advance(25 * MINUTE);
    ok(s.tasks.complete(t.id));
    s.w.advance(HOUR);
    expect(s.deaths).toHaveLength(0);
  });

  it('even with consequences off the task stays overdue after the grace window', () => {
    const s = stack();
    ok(s.tasks.create(due('10:10', { consequenceMode: 'none', graceMs: 15 * MINUTE })));
    s.w.advance(HOUR);
    expect(taskStatus(s.tasks.list()[0], s.w.now)).toBe('overdue');
  });
});

describe('global and per-task switches', () => {
  it('global switch off: the deadline resolves as "suppressed" (no death) and re-enabling later does not kill retroactively', () => {
    const s = stack();
    s.consequencesEnabled.value = false;
    ok(s.tasks.create(due('10:05', { consequenceMode: 'normal' })));
    s.clock.start();
    s.w.advance(10 * MINUTE);
    expect(s.deaths).toHaveLength(0);
    expect(s.taskRepo.listConsequences()[0]).toMatchObject({ outcome: 'suppressed', suppressedReason: 'consequences-disabled' });
    s.consequencesEnabled.value = true;
    s.w.advance(DAY);
    expect(s.deaths).toHaveLength(0);
    expect(s.tasks.character().deathsTotal).toBe(0);
  });

  it('switching a consequence on for an already-overdue task does not kill it', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:05')));
    s.clock.start();
    s.w.advance(HOUR);
    ok(s.tasks.update(t.id, { consequenceMode: 'strict' }));
    s.w.advance(HOUR);
    expect(s.deaths).toHaveLength(0);
    expect(s.taskRepo.listConsequences(t.id)[0].suppressedReason).toBe('edited-after-deadline');
  });
});

describe('several deadlines at once', () => {
  it('each task keeps its own countdown; tasks expiring together each resolve exactly once', () => {
    const s = stack();
    const a = ok(s.tasks.create(due('10:20', { title: 'A', consequenceMode: 'normal' })));
    const b = ok(s.tasks.create(due('10:20', { title: 'B', consequenceMode: 'visual' })));
    const c = ok(s.tasks.create(due('10:40', { title: 'C', consequenceMode: 'strict' })));
    const d = ok(s.tasks.create(due('10:20', { title: 'D' }))); // no consequence
    s.clock.start();
    const all = s.tasks.list();
    expect(taskTiming(all.find((t) => t.id === c.id)!, s.w.now).remaining!.minutes).toBe(40);
    expect(taskTiming(all.find((t) => t.id === a.id)!, s.w.now).remaining!.minutes).toBe(20);
    s.w.advance(21 * MINUTE);
    expect(s.deaths.map((e) => e.taskId).sort()).toEqual([a.id, b.id].sort());
    expect(s.deaths.find((e) => e.taskId === c.id)).toBeUndefined();
    s.w.advance(30 * MINUTE);
    expect(s.deaths.map((e) => e.taskTitle).sort()).toEqual(['A', 'B', 'C']);
    expect(s.deaths.find((e) => e.taskId === d.id)).toBeUndefined();
    s.w.advance(DAY);
    expect(s.deaths).toHaveLength(3);
  });

  it('completing tasks in a different order than their deadlines works, and the latest completion is the checkpoint', () => {
    const s = stack();
    const early = ok(s.tasks.create(due('10:20', { title: 'Early', consequenceMode: 'normal' })));
    const late = ok(s.tasks.create(due('11:00', { title: 'Late', consequenceMode: 'normal' })));
    s.clock.start();
    s.w.advance(1 * MINUTE);
    ok(s.tasks.complete(late.id));
    s.w.advance(2 * MINUTE);
    ok(s.tasks.complete(early.id));
    expect(s.tasks.character().location?.title).toBe('Early');
    s.w.advance(3 * HOUR);
    expect(s.deaths).toHaveLength(0);
  });

  it('the global countdown is completely independent of task events', () => {
    const s = stack();
    const cd = ok(s.countdowns.create({ title: 'Final Deadline', localDate: '2026-12-19', localTime: '12:00', timeZone: 'UTC' }));
    const before = { ...cd };
    const t = ok(s.tasks.create(due('10:20', { consequenceMode: 'strict' })));
    s.clock.start();
    s.w.advance(30 * MINUTE); // the task dies
    ok(s.tasks.complete(t.id)); // late completion
    ok(s.tasks.create({ title: 'more' }));
    expect(s.deaths).toHaveLength(1);
    const now = s.countdowns.list()[0];
    expect(now.targetTimestamp).toBe(before.targetTimestamp);
    expect(now.reachedAt).toBeNull();
    s.w.advance(HOUR + 31 * MINUTE);
    expect(s.countdownReached).toHaveLength(1);
    expect(s.countdownReached[0].targetTimestamp).toBe(before.targetTimestamp);
  });
});

describe('editing deadlines', () => {
  it('extending a deadline before it passes delays the consequence and keeps the original in history', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:20', { consequenceMode: 'normal' })));
    s.clock.start();
    s.w.advance(10 * MINUTE);
    ok(s.tasks.update(t.id, { dueTime: '10:50' }));
    s.w.advance(15 * MINUTE); // 10:25: past the original deadline
    expect(s.deaths).toHaveLength(0);
    s.w.advance(26 * MINUTE);
    expect(s.deaths).toHaveLength(1);
    expect(s.deaths[0].deadlineTimestamp).toBe(Date.parse('2026-12-19T10:50:00Z'));
    const changed = s.tasks.history(t.id).events.find((e) => e.kind === 'deadline-changed')!;
    expect(changed.data.previousDueTimestamp).toBe(Date.parse('2026-12-19T10:20:00Z'));
  });

  it('retrying after a death: a new deadline arms a fresh consequence, old events stay in the history', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:10', { consequenceMode: 'normal' })));
    s.clock.start();
    s.w.advance(11 * MINUTE);
    expect(s.deaths).toHaveLength(1);
    expect(s.tasks.update(t.id, { dueDate: '2026-12-19', dueTime: '10:00' }).ok).toBe(false); // cannot reschedule into the past
    ok(s.tasks.update(t.id, { dueTime: '11:00' }));
    expect(taskStatus(s.tasks.list()[0], s.w.now)).toBe('active');
    s.w.advance(50 * MINUTE);
    expect(s.deaths).toHaveLength(2);
    expect(s.taskRepo.listConsequences(t.id)).toHaveLength(2);
    expect(s.tasks.character().deathsTotal).toBe(2);
  });

  it('removing a deadline disarms the task; reopening an overdue completed task does not kill', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:20', { consequenceMode: 'normal' })));
    s.clock.start();
    ok(s.tasks.update(t.id, { dueDate: null, dueTime: null, consequenceMode: 'none' }));
    s.w.advance(HOUR);
    expect(s.deaths).toHaveLength(0);

    const u = ok(s.tasks.create(due('11:30', { consequenceMode: 'normal' })));
    ok(s.tasks.complete(u.id));
    s.w.advance(2 * HOUR);
    ok(s.tasks.reopen(u.id));
    s.w.advance(DAY);
    expect(s.deaths).toHaveLength(0);
    expect(s.taskRepo.listConsequences(u.id)[0].outcome).toBe('suppressed');
  });

  it('reopening invalidates the checkpoint, falling back to the previous one', () => {
    const s = stack();
    const a = ok(s.tasks.create({ title: 'A' }));
    const b = ok(s.tasks.create({ title: 'B' }));
    ok(s.tasks.complete(a.id));
    s.w.advance(MINUTE);
    ok(s.tasks.complete(b.id));
    expect(s.tasks.character().location?.title).toBe('B');
    ok(s.tasks.reopen(b.id));
    expect(s.tasks.character().location?.title).toBe('A');
    expect(s.tasks.character().checkpointCount).toBe(1);
  });
});

describe('restarts, sleep and duplicates', () => {
  it('a deadline missed while the app was closed fires exactly once, on the next start, and never again', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    migrate(db);
    const first = stack('2026-12-19T10:00:00Z', db);
    ok(first.tasks.complete(ok(first.tasks.create({ title: 'Before' })).id));
    ok(first.tasks.create(due('10:30', { consequenceMode: 'normal' })));
    first.clock.start();
    first.clock.stop(); // the app is closed here

    first.w.sleep(5 * HOUR);
    const second = stack('2026-12-19T10:00:00Z', db, first.w); // restart on the same database
    second.clock.start();
    expect(second.deaths).toHaveLength(1);
    expect(second.deaths[0].missedWhileAway).toBe(true);
    expect(second.deaths[0].respawnCheckpointTitle).toBe('Before');

    for (let i = 0; i < 3; i++) {
      second.clock.stop();
      const again = stack('2026-12-19T10:00:00Z', db, first.w);
      again.clock.start();
      again.w.advance(DAY);
      expect(again.deaths).toHaveLength(0);
    }
    expect(second.taskRepo.listConsequences()).toHaveLength(1);
  });

  it('system sleep through several deadlines: one wake-up resolves them all once', () => {
    const s = stack();
    ok(s.tasks.create(due('10:10', { title: 'A', consequenceMode: 'normal' })));
    ok(s.tasks.create(due('10:20', { title: 'B', consequenceMode: 'strict' })));
    s.clock.start();
    s.w.sleep(3 * HOUR);
    s.clock.handleResume();
    s.clock.handleResume();
    expect(s.deaths.map((d) => d.taskTitle)).toEqual(['A', 'B']);
    expect(s.deaths.every((d) => d.missedWhileAway)).toBe(true);
    s.w.advance(DAY);
    expect(s.deaths).toHaveLength(2);
  });

  it('resolution is idempotent at the database level too', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:10', { consequenceMode: 'normal' })));
    const input = { taskId: t.id, at: 1, deadlineTimestamp: t.dueTimestamp!, graceMs: 0, mode: 'normal' as const, outcome: 'death' as const, suppressedReason: null, respawnCheckpointId: null, missedWhileAway: false };
    expect(s.taskRepo.resolveConsequence(input)).not.toBeNull();
    expect(s.taskRepo.resolveConsequence(input)).toBeNull();
    // even if the "resolved" flag were lost, the unique (task, deadline) key still refuses a duplicate
    s.taskRepo.clearConsequenceResolution(t.id);
    expect(s.taskRepo.resolveConsequence(input)).toBeNull();
    expect(s.taskRepo.listConsequences(t.id)).toHaveLength(1);
  });

  it('pending deaths are shown until acknowledged, then never again (also after restart)', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    migrate(db);
    const s = stack('2026-12-19T10:00:00Z', db);
    ok(s.tasks.create(due('10:10', { consequenceMode: 'normal' })));
    s.clock.start();
    s.w.advance(11 * MINUTE);
    expect(s.tasks.character().pendingEvents).toHaveLength(1);
    s.tasks.acknowledge(s.tasks.character().pendingEvents.map((e) => e.id));
    expect(s.tasks.character().pendingEvents).toHaveLength(0);
    const restarted = stack('2026-12-19T10:00:00Z', db, s.w);
    expect(restarted.tasks.character().pendingEvents).toHaveLength(0);
    expect(restarted.tasks.character().deathsTotal).toBe(1);
  });

  it('archived tasks never trigger, and archiving keeps the record', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:10', { consequenceMode: 'normal' })));
    ok(s.tasks.archive(t.id));
    s.clock.start();
    s.w.advance(DAY);
    expect(s.deaths).toHaveLength(0);
    expect(s.tasks.list()).toHaveLength(1);
    ok(s.tasks.restore(t.id)); // restoring an overdue armed task does not kill it either
    s.w.advance(DAY);
    expect(s.deaths).toHaveLength(0);
  });
});

describe('migration 2', () => {
  it('upgrades an existing Stage 2 database without touching its countdowns or settings', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-mig-'));
    const file = path.join(dir, 'old.sqlite');
    const old = new DatabaseSync(file);
    old.exec('PRAGMA foreign_keys = ON');
    old.exec('BEGIN');
    old.exec(MIGRATIONS[0].sql);
    old.exec('PRAGMA user_version = 1');
    old.exec('COMMIT');
    old.prepare(`INSERT INTO countdowns (id,title,description,local_date,local_time,time_zone,follow_system_zone,target_ts,is_primary,notify_before_ms,created_at,updated_at)
      VALUES ('c1','Final Deadline','','2027-12-31','23:59','UTC',0,?,1,'[]',1,1)`).run(Date.parse('2027-12-31T23:59:00Z'));
    old.prepare("INSERT INTO settings (key,value) VALUES ('settings', ?)").run(JSON.stringify({ app: { theme: 'light' }, overlay: { width: 500 } }));
    old.close();

    const db = openDatabase(file);
    expect(getUserVersion(db)).toBe(MIGRATIONS[MIGRATIONS.length - 1].version);
    expect(db.prepare('SELECT title, is_primary FROM countdowns').all()).toEqual([{ title: 'Final Deadline', is_primary: 1 }]);
    expect(db.prepare('SELECT COUNT(*) n FROM tasks').get()).toEqual({ n: 0 });
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

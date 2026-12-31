import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DAY, HOUR, MINUTE } from '../src/core/types';
import { completedLate, taskPhase, DUE_SOON_MS } from '../src/core/task-rules';
import { buildTree, flatten, groupProgress, groupProgressMap, isTickedInOpenGroup, overallProgress, units } from '../src/core/task-tree';
import { MIGRATIONS, migrate, openDatabase } from '../src/main/database';
import type { Task } from '../src/core/task-types';
import { ok, stack, world } from './helpers';

const due = (time: string, extra: Record<string, unknown> = {}) => ({ title: 'T', dueDate: '2026-12-19', dueTime: time, dueTimeZone: 'UTC', ...extra });
const titles = (nodes: ReturnType<typeof buildTree>): unknown[] => nodes.map((n) => (n.children.length ? [n.task.title, titles(n.children)] : n.task.title));

/** The ABROAD example from the specification. */
function abroad(s: ReturnType<typeof stack>) {
  const make = (title: string, parentId: string | null = null) => ok(s.tasks.create({ title, parentId })).id;
  const root = make('ABROAD');
  const passport = make('PASSPORT', root);
  const uni = make('UNIVERSITY APPLICATIONS', root);
  const fin = make('FINANCES', root);
  const ids = {
    root, passport, uni, fin,
    form: make('Application form', passport), docs: make('Required documents', passport), appt: make('Appointment', passport),
    research: make('Research universities', uni), prep: make('Prepare applications', uni), submit: make('Submit documents', uni),
    scholar: make('Research scholarships', fin), budget: make('Prepare budget', fin), bank: make('Collect bank statements', fin),
  };
  return ids;
}

describe('creating many tasks and subtasks', () => {
  it('builds the nested ABROAD checklist, keeps its order and its structure', () => {
    const s = stack();
    abroad(s);
    expect(titles(buildTree(s.tasks.list()))).toEqual([
      ['ABROAD', [
        ['PASSPORT', ['Application form', 'Required documents', 'Appointment']],
        ['UNIVERSITY APPLICATIONS', ['Research universities', 'Prepare applications', 'Submit documents']],
        ['FINANCES', ['Research scholarships', 'Prepare budget', 'Collect bank statements']],
      ]],
    ]);
  });

  it('supports unlimited practical nesting (50 levels) and more than 300 tasks', () => {
    const s = stack();
    let parent: string | null = null;
    for (let i = 0; i < 50; i++) parent = ok(s.tasks.create({ title: `level ${i}`, parentId: parent })).id;
    for (let i = 0; i < 300; i++) ok(s.tasks.create({ title: `flat ${i}` }));
    expect(s.tasks.list()).toHaveLength(350);
    const deepest = flatten(buildTree(s.tasks.list())).find((n) => n.task.title === 'level 49')!;
    expect(deepest.depth).toBe(49);
  });

  it('creating another task is always possible (no state blocks a second, third or hundredth)', () => {
    const s = stack();
    for (let i = 0; i < 5; i++) expect(s.tasks.create({ title: `task ${i}` }).ok).toBe(true);
    expect(s.tasks.list().map((t) => t.title)).toEqual(['task 0', 'task 1', 'task 2', 'task 3', 'task 4']);
  });
});

describe('completing', () => {
  it('a task with no deadline can be completed, undone, and reopened', () => {
    const s = stack();
    const t = ok(s.tasks.create({ title: 'No deadline' }));
    const done = ok(s.tasks.complete(t.id));
    expect(done.completedAt).toBe(s.w.now);
    expect(done.completedDueTimestamp).toBeNull();
    expect(completedLate(done)).toBe(false);
    const undone = ok(s.tasks.reopen(t.id));
    expect(undone.completedAt).toBeNull();
    expect(ok(s.tasks.complete(t.id)).completedAt).not.toBeNull();
  });

  it('completing before the deadline is on time', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('11:00')));
    s.w.advance(30 * MINUTE);
    const done = ok(s.tasks.complete(t.id));
    expect(completedLate(done)).toBe(false);
    expect(done.completedDueTimestamp).toBe(Date.parse('2026-12-19T11:00:00Z'));
  });

  it('an overdue task stays open and completable, and the late completion is recorded with its original deadline', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:30', { consequenceMode: 'normal' })));
    s.clock.start();
    s.w.advance(2 * HOUR + 15 * MINUTE); // 12:15, the deadline was 10:30, and the character fell
    expect(s.deaths).toHaveLength(1);
    const overdue = s.tasks.list()[0];
    expect(taskPhase(overdue, s.w.now)).toBe('overdue');
    expect(overdue.archivedAt).toBeNull();
    const done = ok(s.tasks.complete(t.id));
    expect(completedLate(done)).toBe(true);
    expect(done.completedDueTimestamp).toBe(Date.parse('2026-12-19T10:30:00Z'));
    expect(done.dueTimestamp).toBe(Date.parse('2026-12-19T10:30:00Z')); // the deadline is still there
    const ev = s.tasks.history(t.id).events.find((e) => e.kind === 'completed')!;
    expect(ev.data).toMatchObject({ late: true, lateByMs: 105 * MINUTE });
    expect(s.tasks.character().location?.taskId).toBe(t.id); // and a checkpoint was created
    expect(s.tasks.history(t.id).consequences).toHaveLength(1); // the fall stays in the history
  });

  it('reopening a late task clears the completion but not the history', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:30')));
    s.w.advance(3 * HOUR);
    ok(s.tasks.complete(t.id));
    const re = ok(s.tasks.reopen(t.id));
    expect(re.completedAt).toBeNull();
    expect(re.completedDueTimestamp).toBeNull();
    expect(taskPhase(re, s.w.now)).toBe('overdue');
    expect(s.tasks.history(t.id).events.map((e) => e.kind)).toEqual(expect.arrayContaining(['created', 'completed', 'reopened']));
  });

  it('an overdue task can be rescheduled and retried; the original deadline and every change are kept', () => {
    const s = stack();
    const t = ok(s.tasks.create(due('10:30', { consequenceMode: 'normal' })));
    const original = Date.parse('2026-12-19T10:30:00Z');
    s.clock.start();
    s.w.advance(2 * HOUR);
    expect(s.deaths).toHaveLength(1);
    const r1 = ok(s.tasks.update(t.id, { dueDate: '2026-12-20', dueTime: '09:00' }));
    expect(r1.dueTimestamp).toBe(Date.parse('2026-12-20T09:00:00Z'));
    expect(r1.originalDueTimestamp).toBe(original);
    expect(taskPhase(r1, s.w.now)).toBe('due-soon');
    const r2 = ok(s.tasks.update(t.id, { dueDate: '2026-12-28', dueTime: '09:00' }));
    expect(r2.originalDueTimestamp).toBe(original);
    expect(taskPhase(r2, s.w.now)).toBe('open');
    const changes = s.tasks.history(t.id).events.filter((e) => e.kind === 'deadline-changed');
    expect(changes.map((e) => e.data.previousDueTimestamp).sort()).toEqual([original, Date.parse('2026-12-20T09:00:00Z')].sort());
  });

  it('a deadline added later becomes the remembered original; removing it keeps the memory', () => {
    const s = stack();
    const t = ok(s.tasks.create({ title: 'later' }));
    expect(t.originalDueTimestamp).toBeNull();
    const withDue = ok(s.tasks.update(t.id, { dueDate: '2026-12-25', dueTime: '10:00', dueTimeZone: 'UTC' }));
    expect(withDue.originalDueTimestamp).toBe(Date.parse('2026-12-25T10:00:00Z'));
    const removed = ok(s.tasks.update(t.id, { dueDate: null, dueTime: null, dueTimeZone: null }));
    expect(removed.dueTimestamp).toBeNull();
    expect(removed.originalDueTimestamp).toBe(Date.parse('2026-12-25T10:00:00Z'));
  });

  it('completed tasks stay in the history and can always be found again', () => {
    const s = stack();
    const t = ok(s.tasks.create({ title: 'finished' }));
    ok(s.tasks.complete(t.id));
    s.w.advance(40 * DAY);
    expect(s.tasks.list().filter((x) => x.completedAt !== null).map((x) => x.title)).toEqual(['finished']);
  });
});

describe('the five phases', () => {
  const task = (over: Partial<Task>): Task => ({
    id: 'x', title: 't', description: '', parentId: null, createdAt: 0, updatedAt: 0, dueDate: null, dueTime: null, dueTimeZone: null, dueTimestamp: null,
    originalDueTimestamp: null, completedAt: null, completedDueTimestamp: null, priority: 'normal', effortWeight: 1, consequenceMode: 'none', graceMs: 0,
    consequenceResolvedAt: null, archivedAt: null, sortOrder: 1, ...over,
  });
  const now = 1_000_000_000;
  it('distinguishes open, due soon, overdue, completed and archived', () => {
    expect(taskPhase(task({}), now)).toBe('open');
    expect(taskPhase(task({ dueTimestamp: now + 30 * DAY }), now)).toBe('open');
    expect(taskPhase(task({ dueTimestamp: now + DUE_SOON_MS - 1 }), now)).toBe('due-soon');
    expect(taskPhase(task({ dueTimestamp: now + DUE_SOON_MS }), now)).toBe('open');
    expect(taskPhase(task({ dueTimestamp: now - 1 }), now)).toBe('overdue');
    expect(taskPhase(task({ dueTimestamp: now - 1, completedAt: now }), now)).toBe('completed');
    expect(taskPhase(task({ archivedAt: 5 }), now)).toBe('archived');
    expect(taskPhase(task({ archivedAt: 5, completedAt: 3 }), now)).toBe('archived');
  });
});

describe('group progress never double counts', () => {
  it('shows "4 / 6 completed" for a group and counts each unit of work once overall', () => {
    const s = stack();
    const parent = ok(s.tasks.create({ title: 'Group' }));
    const kids = Array.from({ length: 6 }, (_, i) => ok(s.tasks.create({ title: `k${i}`, parentId: parent.id })).id);
    kids.slice(0, 4).forEach((id) => ok(s.tasks.complete(id)));
    expect(groupProgress(s.tasks.list(), parent.id)).toMatchObject({ done: 4, total: 6 });
    // The parent itself is not a unit: overall counts the 6 subtasks only.
    expect(overallProgress(s.tasks.list())).toMatchObject({ done: 4, total: 6 });
    ok(s.tasks.complete(parent.id)); // ticking the parent by hand does not inflate the numbers
    expect(overallProgress(s.tasks.list())).toMatchObject({ done: 4, total: 6 });
    expect(units(s.tasks.list())).toHaveLength(6);
  });

  it('nested groups: a group counts the units beneath it, and weights are used for the weighted figure', () => {
    const s = stack();
    const ids = abroad(s);
    ok(s.tasks.complete(ids.form));
    ok(s.tasks.complete(ids.docs));
    expect(groupProgress(s.tasks.list(), ids.passport)).toMatchObject({ done: 2, total: 3 });
    expect(groupProgress(s.tasks.list(), ids.root)).toMatchObject({ done: 2, total: 9 });
    expect(groupProgress(s.tasks.list(), ids.form)).toBeNull();
    ok(s.tasks.update(ids.appt, { effortWeight: 3 }));
    expect(overallProgress(s.tasks.list())).toMatchObject({ done: 2, total: 9, doneWeight: 2, totalWeight: 11 });
  });

  it('archived tasks do not count towards remaining work', () => {
    const s = stack();
    const ids = abroad(s);
    ok(s.tasks.archive(ids.fin));
    expect(overallProgress(s.tasks.list())).toMatchObject({ done: 0, total: 6 });
  });
});

describe('ticked items stay in their open group', () => {
  it('a finished subtask stays visible while its group is open; a finished top-level task does not', () => {
    const s = stack();
    const ids = abroad(s);
    const lone = ok(s.tasks.create({ title: 'lone' })).id;
    ok(s.tasks.complete(ids.form));
    ok(s.tasks.complete(lone));
    const byId = (id: string) => s.tasks.list().find((t) => t.id === id)!;
    expect(isTickedInOpenGroup(s.tasks.list(), byId(ids.form))).toBe(true);
    expect(isTickedInOpenGroup(s.tasks.list(), byId(lone))).toBe(false);
    ok(s.tasks.complete(ids.root, { withSubtasks: true }));
    expect(isTickedInOpenGroup(s.tasks.list(), byId(ids.form))).toBe(false);
  });

  it('the one-pass progress map agrees with the per-group calculation', () => {
    const s = stack();
    const ids = abroad(s);
    ok(s.tasks.complete(ids.form));
    ok(s.tasks.complete(ids.budget));
    const map = groupProgressMap(s.tasks.list());
    for (const id of [ids.root, ids.passport, ids.uni, ids.fin]) expect(map.get(id)).toEqual(groupProgress(s.tasks.list(), id));
    expect(map.has(ids.form)).toBe(false);
  });
});

describe('completing a group', () => {
  it('can complete every open subtask with it, creating a checkpoint for each', () => {
    const s = stack();
    const ids = abroad(s);
    ok(s.tasks.complete(ids.form));
    ok(s.tasks.complete(ids.passport, { withSubtasks: true }));
    const list = s.tasks.list();
    for (const id of [ids.passport, ids.form, ids.docs, ids.appt]) expect(list.find((t) => t.id === id)!.completedAt).not.toBeNull();
    expect(list.find((t) => t.id === ids.uni)!.completedAt).toBeNull();
    expect(s.tasks.character().checkpointCount).toBe(4); // form, appt, docs, then the group
    expect(s.tasks.character().location?.taskId).toBe(ids.passport);
  });

  it('completing a parent alone leaves its subtasks as they are', () => {
    const s = stack();
    const ids = abroad(s);
    ok(s.tasks.complete(ids.passport));
    expect(s.tasks.list().find((t) => t.id === ids.form)!.completedAt).toBeNull();
  });
});

describe('moving and ordering', () => {
  it('moves a subtask to another parent and to the top level, and places it at an exact position', () => {
    const s = stack();
    const ids = abroad(s);
    ok(s.tasks.move(ids.bank, ids.passport, ids.docs)); // before "Required documents"
    expect(titles(buildTree(s.tasks.list()))[0]).toEqual(['ABROAD', [
      ['PASSPORT', ['Application form', 'Collect bank statements', 'Required documents', 'Appointment']],
      ['UNIVERSITY APPLICATIONS', ['Research universities', 'Prepare applications', 'Submit documents']],
      ['FINANCES', ['Research scholarships', 'Prepare budget']],
    ]]);
    ok(s.tasks.move(ids.appt, null));
    const top = buildTree(s.tasks.list()).map((n) => n.task.title);
    expect(top).toEqual(['ABROAD', 'Appointment']);
    expect(s.tasks.history(ids.appt).events.some((e) => e.kind === 'moved')).toBe(true);
  });

  it('reorders siblings and the order survives; it does not depend on titles or creation dates', () => {
    const s = stack();
    const a = ok(s.tasks.create({ title: 'a' })).id;
    s.w.advance(MINUTE);
    const b = ok(s.tasks.create({ title: 'b' })).id;
    const c = ok(s.tasks.create({ title: 'c' })).id;
    ok(s.tasks.move(c, null, a));
    ok(s.tasks.move(a, null)); // to the end
    expect(buildTree(s.tasks.list()).map((n) => n.task.title)).toEqual(['c', 'b', 'a']);
    expect(b).toBeTruthy();
  });

  it('refuses to move a task into itself or its own descendants, or under an archived parent', () => {
    const s = stack();
    const ids = abroad(s);
    expect(s.tasks.move(ids.root, ids.form).ok).toBe(false);
    expect(s.tasks.move(ids.passport, ids.passport).ok).toBe(false);
    ok(s.tasks.archive(ids.fin));
    expect(s.tasks.move(ids.form, ids.fin).ok).toBe(false);
    expect(s.tasks.move(ids.form, ids.passport, 'ghost').ok).toBe(false);
    expect(s.tasks.list().find((t) => t.id === ids.form)!.parentId).toBe(ids.passport);
  });
});

describe('archive, restore and delete', () => {
  it('archiving a group archives its subtasks; restoring brings them back; completed subtasks stay completed', () => {
    const s = stack();
    const ids = abroad(s);
    ok(s.tasks.complete(ids.form));
    ok(s.tasks.archive(ids.passport));
    expect(s.tasks.list().filter((t) => t.archivedAt !== null).map((t) => t.title).sort()).toEqual(['Appointment', 'Application form', 'PASSPORT', 'Required documents'].sort());
    expect(s.tasks.restore(ids.form).ok).toBe(false); // restore the parent first
    ok(s.tasks.restore(ids.passport));
    expect(s.tasks.list().filter((t) => t.archivedAt !== null)).toHaveLength(0);
    expect(s.tasks.list().find((t) => t.id === ids.form)!.completedAt).not.toBeNull();
  });

  it('a subtask archived on its own is not restored along with its parent later', () => {
    const s = stack();
    const ids = abroad(s);
    ok(s.tasks.archive(ids.form));
    s.w.advance(MINUTE);
    ok(s.tasks.archive(ids.passport));
    ok(s.tasks.restore(ids.passport));
    const list = s.tasks.list();
    expect(list.find((t) => t.id === ids.form)!.archivedAt).not.toBeNull();
    expect(list.find((t) => t.id === ids.docs)!.archivedAt).toBeNull();
  });

  it('open, overdue, completed and archived tasks can all be permanently deleted, with their records', () => {
    const s = stack();
    const open = ok(s.tasks.create({ title: 'open' }));
    const over = ok(s.tasks.create(due('10:05', { consequenceMode: 'normal' })));
    const done = ok(s.tasks.create({ title: 'done' }));
    ok(s.tasks.complete(done.id));
    const arch = ok(s.tasks.create({ title: 'arch' }));
    ok(s.tasks.archive(arch.id));
    s.clock.start();
    s.w.advance(10 * MINUTE);
    for (const t of [open, over, done, arch]) expect(s.tasks.remove(t.id).ok).toBe(true);
    for (const table of ['tasks', 'task_events', 'checkpoints', 'consequence_events']) {
      expect(s.db.prepare(`SELECT COUNT(*) n FROM ${table}`).get(), table).toEqual({ n: 0 });
    }
  });

  it('deleting a task whose checkpoint another task respawned at keeps the other record (regression)', () => {
    const s = stack();
    const a = ok(s.tasks.create({ title: 'A' }));
    ok(s.tasks.complete(a.id));
    const b = ok(s.tasks.create(due('10:05', { consequenceMode: 'normal' })));
    s.clock.start();
    s.w.advance(10 * MINUTE);
    expect(s.tasks.remove(a.id).ok).toBe(true);
    expect(s.tasks.history(b.id).consequences).toHaveLength(1);
    expect(s.tasks.history(b.id).consequences[0].respawnCheckpointId).toBeNull();
  });

  it('deleting a group removes the whole subtree and nothing else', () => {
    const s = stack();
    const ids = abroad(s);
    expect(ok(s.tasks.remove(ids.passport)).deleted).toBe(4);
    expect(s.tasks.list()).toHaveLength(13 - 4);
  });
});

describe('persistence', () => {
  it('tasks, nesting, order, completion and deadline history survive closing and reopening the database', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-cl-'));
    const file = path.join(dir, 'tb.sqlite');
    const db1 = openDatabase(file);
    const s1 = stack('2026-12-19T10:00:00Z', db1);
    const ids = abroad(s1);
    ok(s1.tasks.complete(ids.form));
    ok(s1.tasks.update(ids.docs, { dueDate: '2026-12-30', dueTime: '12:00', dueTimeZone: 'UTC' }));
    ok(s1.tasks.move(ids.bank, ids.passport));
    db1.close();

    const db2 = openDatabase(file);
    const s2 = stack('2026-12-19T10:00:00Z', db2);
    expect(titles(buildTree(s2.tasks.list()))[0]).toEqual(['ABROAD', [
      ['PASSPORT', ['Application form', 'Required documents', 'Appointment', 'Collect bank statements']],
      ['UNIVERSITY APPLICATIONS', ['Research universities', 'Prepare applications', 'Submit documents']],
      ['FINANCES', ['Research scholarships', 'Prepare budget']],
    ]]);
    expect(s2.tasks.list().find((t) => t.id === ids.form)!.completedAt).not.toBeNull();
    expect(s2.tasks.list().find((t) => t.id === ids.docs)!.originalDueTimestamp).toBe(Date.parse('2026-12-30T12:00:00Z'));
    db2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('migration 3', () => {
  it('adds the deadline-history columns to a version 0.2.0 database and backfills them from the existing history', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('BEGIN');
    for (const m of MIGRATIONS.filter((m) => m.version <= 2)) db.exec(m.sql);
    db.exec('PRAGMA user_version = 2');
    db.exec('COMMIT');
    const ins = db.prepare("INSERT INTO tasks (id,title,created_at,updated_at,due_date,due_time,due_time_zone,due_ts,completed_at,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?)");
    ins.run('a', 'plain', 1, 1, null, null, null, null, null, 1);
    ins.run('b', 'rescheduled', 1, 1, '2027-01-10', '10:00', 'UTC', 1_800_000_000_000, null, 2);
    ins.run('c', 'done with deadline', 1, 1, '2027-01-10', '10:00', 'UTC', 1_700_000_000_000, 1_699_000_000_000, 3);
    db.prepare("INSERT INTO task_events (task_id, at, kind, data) VALUES ('b', 5, 'deadline-changed', ?)").run(JSON.stringify({ previousDueTimestamp: 1_750_000_000_000 }));
    db.prepare("INSERT INTO task_events (task_id, at, kind, data) VALUES ('b', 9, 'deadline-changed', ?)").run(JSON.stringify({ previousDueTimestamp: 1_790_000_000_000 }));
    migrate(db);
    const rows = db.prepare('SELECT id, original_due_ts o, completed_due_ts c FROM tasks ORDER BY id').all();
    expect(rows).toEqual([
      { id: 'a', o: null, c: null },
      { id: 'b', o: 1_750_000_000_000, c: null }, // the earliest previous deadline, not the latest
      { id: 'c', o: 1_700_000_000_000, c: 1_700_000_000_000 },
    ]);
    db.close();
  });
});

describe('time zones do not break "overdue"', () => {
  it('uses absolute instants, so a deadline set in another zone is overdue at exactly the right moment', () => {
    const w = world('2026-12-19T10:00:00Z');
    const s = stack('2026-12-19T10:00:00Z', undefined, w);
    const t = ok(s.tasks.create({ title: 'NY', dueDate: '2026-12-19', dueTime: '06:00', dueTimeZone: 'America/New_York' })); // 11:00Z
    expect(taskPhase(t, w.now)).toBe('due-soon');
    s.w.advance(HOUR);
    expect(taskPhase(s.tasks.list()[0], w.now)).toBe('overdue');
  });
});

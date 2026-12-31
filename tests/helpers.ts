import { DatabaseSync } from 'node:sqlite';
import { DeadlineClock, type ClockDeps } from '../src/core/clock';
import { CountdownService } from '../src/core/countdown-service';
import { TaskService } from '../src/core/task-service';
import { migrate } from '../src/main/database';
import { SqliteCountdownRepository } from '../src/main/sqlite-repository';
import { SqliteTaskRepository } from '../src/main/sqlite-task-repository';
import type { ConsequenceEvent } from '../src/core/task-types';
import type { ReachedEvent } from '../src/core/clock';

/** A hand-driven world: fake time and timers, so tests can sleep, wake and jump. */
export function world(startIso: string) {
  let now = Date.parse(startIso);
  let zone = 'UTC';
  let nextId = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const deps: ClockDeps = {
    now: () => now,
    setTimeout: (fn, ms) => { const id = ++nextId; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimeout: (h) => { timers.delete(h as number); },
    systemZone: () => zone,
  };
  return {
    deps,
    get now() { return now; },
    setZone: (z: string) => { zone = z; },
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = Math.max(now, due[1].at);
        due[1].fn();
      }
      now = end;
    },
    sleep(ms: number) { now += ms; },
    pendingTimers: () => timers.size,
  };
}

export type World = ReturnType<typeof world>;

/** Everything wired together on one in-memory database, like the real runtime. */
export function stack(startIso = '2026-12-19T10:00:00Z', db: DatabaseSync = freshDb(), w: World = world(startIso), consequencesEnabled = { value: true }) {
  let id = 0;
  const uid = () => `${db.prepare('SELECT COUNT(*) n FROM tasks').get() ? 't' : 't'}${++id}-${Math.random().toString(36).slice(2, 7)}`;
  const taskRepo = new SqliteTaskRepository(db);
  const countdownRepo = new SqliteCountdownRepository(db);
  const tasks = new TaskService(taskRepo, { now: w.deps.now, newId: uid, systemZone: w.deps.systemZone, consequences: () => ({ enabled: consequencesEnabled.value }) });
  const countdowns = new CountdownService(countdownRepo, { now: w.deps.now, newId: uid, systemZone: w.deps.systemZone });
  const clock = new DeadlineClock([countdowns.asDeadlineSource(), tasks.asDeadlineSource()], w.deps);
  tasks.onChanged(() => clock.poke());
  countdowns.onChanged(() => clock.poke());
  const deaths: ConsequenceEvent[] = [];
  const countdownReached: ReachedEvent[] = [];
  const allReached: ReachedEvent[] = [];
  tasks.onConsequence((e) => deaths.push(e));
  clock.on('reached', (e) => { allReached.push(e); if (e.sourceKind === 'countdown') countdownReached.push(e); });
  return { db, w, tasks, countdowns, clock, taskRepo, deaths, countdownReached, allReached, consequencesEnabled };
}

export function freshDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  return db;
}

export const ok = <T>(r: { ok: true; value: T } | { ok: false; errors: Record<string, string> }): T => {
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r.errors)}`);
  return r.value;
};

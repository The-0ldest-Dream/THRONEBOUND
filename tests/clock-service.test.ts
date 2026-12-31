import { describe, expect, it, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DeadlineClock, type ClockDeps, type ReachedEvent, type ThresholdEvent, type ResyncReason } from '../src/core/clock';
import { CountdownService } from '../src/core/countdown-service';
import { SqliteCountdownRepository } from '../src/main/sqlite-repository';
import { migrate } from '../src/main/database';
import { resolveWallClock } from '../src/core/timezone';
import { DAY, HOUR, MINUTE, SECOND } from '../src/core/types';

/** A hand-driven world: fake time, fake timers, so we can sleep/wake/jump. */
function world(startIso: string) {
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
    /** Advance time like a normally running computer: timers fire at their due time. */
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
    /** The computer sleeps: wall time jumps, no timers run. */
    sleep(ms: number) { now += ms; },
    pendingTimers: () => timers.size,
  };
}

function setup(startIso = '2026-12-19T10:00:00Z') {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  const w = world(startIso);
  let id = 0;
  const repo = new SqliteCountdownRepository(db);
  const service = new CountdownService(repo, { now: w.deps.now, newId: () => `c${++id}`, systemZone: w.deps.systemZone });
  const clock = new DeadlineClock([service.asDeadlineSource()], w.deps);
  const reached: ReachedEvent[] = [];
  const thresholds: ThresholdEvent[] = [];
  const resyncs: ResyncReason[] = [];
  clock.on('reached', (e) => reached.push(e));
  clock.on('threshold', (e) => thresholds.push(e));
  clock.on('resync', (e) => resyncs.push(e.reason));
  return { db, w, repo, service, clock, reached, thresholds, resyncs };
}

const input = (over: Record<string, unknown> = {}) => ({
  title: 'Final Deadline', localDate: '2026-12-19', localTime: '10:10', timeZone: 'UTC', notifyBeforeMs: [], ...over,
});

describe('DeadlineClock', () => {
  it('fires "reached" exactly at the target while the app keeps running', () => {
    const t = setup();
    t.service.create(input());
    t.clock.start();
    t.w.advance(9 * MINUTE + 59 * SECOND);
    expect(t.reached).toHaveLength(0);
    t.w.advance(1 * SECOND);
    expect(t.reached).toHaveLength(1);
    expect(t.reached[0].lateMs).toBe(0);
    expect(t.reached[0].missedWhileAway).toBe(false);
    t.w.advance(10 * MINUTE);
    expect(t.reached).toHaveLength(1);
  });

  it('after sleeping past the target, reports it once on wake and flags it as missed while away', () => {
    const t = setup();
    t.service.create(input());
    t.clock.start();
    t.w.sleep(3 * HOUR); // laptop lid closed
    t.clock.handleResume();
    expect(t.reached).toHaveLength(1);
    expect(t.reached[0].missedWhileAway).toBe(true);
    expect(t.reached[0].lateMs).toBe(3 * HOUR - 10 * MINUTE);
    expect(t.resyncs).toContain('resume');
    t.clock.handleResume();
    t.w.advance(HOUR);
    expect(t.reached).toHaveLength(1);
  });

  it('detects a long sleep even if no resume event arrives (late timer)', () => {
    const t = setup();
    t.service.create(input());
    t.clock.start();
    t.w.sleep(2 * HOUR);
    t.w.advance(1); // the late timer finally fires
    expect(t.reached).toHaveLength(1);
    expect(t.resyncs).toContain('time-jump');
  });

  it('an app restart does not repeat the consequence', () => {
    const t = setup();
    t.service.create(input());
    t.clock.start();
    t.w.advance(11 * MINUTE);
    expect(t.reached).toHaveLength(1);
    t.clock.stop();

    // "Restart": a brand-new service+clock on the same database
    const repo2 = new SqliteCountdownRepository(t.db);
    const service2 = new CountdownService(repo2, { now: t.w.deps.now, newId: () => 'x', systemZone: t.w.deps.systemZone });
    const clock2 = new DeadlineClock([service2.asDeadlineSource()], t.w.deps);
    const again: ReachedEvent[] = [];
    clock2.on('reached', (e) => again.push(e));
    clock2.start();
    t.w.advance(5 * MINUTE);
    expect(again).toHaveLength(0);
  });

  it('a deadline that passed while the app was closed fires once on the next start', () => {
    const t = setup();
    t.service.create(input());
    t.w.sleep(DAY); // app closed, time passes
    t.clock.start();
    expect(t.reached).toHaveLength(1);
    expect(t.reached[0].missedWhileAway).toBe(true);
    t.clock.stop();
    t.clock.start();
    expect(t.reached).toHaveLength(1);
  });

  it('fires each notification threshold once, and collapses several missed ones into one', () => {
    const t = setup();
    t.service.create(input({ localDate: '2026-12-20', localTime: '10:00', notifyBeforeMs: [DAY, HOUR, 10 * MINUTE] }));
    t.clock.start();
    expect(t.thresholds.map((e) => e.thresholdMs)).toEqual([DAY]); // exactly 1 day left right now
    t.w.advance(23 * HOUR);
    expect(t.thresholds.map((e) => e.thresholdMs)).toEqual([DAY, HOUR]);
    t.w.sleep(55 * MINUTE); // wake with 5 minutes left: the 10m threshold is crossed
    t.clock.handleResume();
    expect(t.thresholds.map((e) => e.thresholdMs)).toEqual([DAY, HOUR, 10 * MINUTE]);
    t.w.advance(10 * MINUTE);
    expect(t.thresholds).toHaveLength(3);
    expect(t.reached).toHaveLength(1);

    const t2 = setup();
    t2.service.create(input({ localDate: '2026-12-20', localTime: '10:00', notifyBeforeMs: [3 * DAY, DAY, HOUR] }));
    t2.w.sleep(23 * HOUR + 30 * MINUTE); // closed for ages; 30 min left
    t2.clock.start();
    expect(t2.thresholds).toHaveLength(1);
    expect(t2.thresholds[0].thresholdMs).toBe(HOUR);
    expect(t2.thresholds[0].skippedThresholdsMs.sort()).toEqual([DAY, 3 * DAY].sort());
  });

  it('handles several countdowns and re-targeting a countdown that was reached', () => {
    const t = setup();
    const a = t.service.create(input({ title: 'A', localTime: '10:05' }));
    const b = t.service.create(input({ title: 'B', localTime: '10:20' }));
    if (!a.ok || !b.ok) throw new Error('create failed');
    t.clock.start();
    t.w.advance(6 * MINUTE);
    expect(t.reached.map((e) => e.id)).toEqual([a.value.id]);
    t.w.advance(15 * MINUTE);
    expect(t.reached.map((e) => e.id)).toEqual([a.value.id, b.value.id]);

    const moved = t.service.update(a.value.id, { localDate: '2026-12-25', localTime: '09:00' });
    expect(moved.ok).toBe(true);
    t.clock.poke();
    t.w.advance(6 * DAY);
    expect(t.reached.filter((e) => e.id === a.value.id)).toHaveLength(2); // a new deadline reached once more
    expect(t.service.history(a.value.id).map((e) => e.kind)).toContain('retargeted');
  });

  it('follows a time-zone change only for countdowns that opted in', () => {
    const t = setup('2026-12-19T00:00:00Z');
    const fixed = t.service.create(input({ title: 'fixed', localDate: '2027-06-01', localTime: '09:00', timeZone: 'Asia/Kolkata' }));
    const follow = t.service.create(input({ title: 'follow', localDate: '2027-06-01', localTime: '09:00', timeZone: 'Asia/Kolkata', followSystemZone: true }));
    if (!fixed.ok || !follow.ok) throw new Error('create failed');
    t.clock.start();
    t.w.setZone('America/New_York'); // the user flies to New York
    t.w.advance(31_000);
    expect(t.resyncs).toContain('zone-change');
    const f1 = t.repo.get(fixed.value.id)!;
    const f2 = t.repo.get(follow.value.id)!;
    expect(f1.targetTimestamp).toBe(resolveWallClock('2027-06-01', '09:00', 'Asia/Kolkata').timestamp);
    expect(f2.targetTimestamp).toBe(resolveWallClock('2027-06-01', '09:00', 'America/New_York').timestamp);
    expect(f2.timeZone).toBe('America/New_York');
  });

  it('does not busy-loop: sleeps up to the cap when nothing is due', () => {
    const t = setup();
    t.service.create(input({ localDate: '2027-12-31', localTime: '23:59' }));
    t.clock.start();
    expect(t.w.pendingTimers()).toBe(1);
    t.w.advance(10 * 60_000);
    expect(t.w.pendingTimers()).toBe(1);
  });
});

describe('CountdownService rules', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => { t = setup(); });

  it('validates input and explains what is wrong', () => {
    const r = t.service.create({ title: '  ', localDate: '2026-02-31', localTime: '25:00' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['localDate', 'localTime', 'title']);
    const past = t.service.create(input({ localDate: '2026-12-18' }));
    expect(past.ok).toBe(false);
  });

  it('first countdown becomes primary; only one primary at a time; archiving promotes the next', () => {
    const a = t.service.create(input({ title: 'A', localDate: '2027-01-01' }));
    const b = t.service.create(input({ title: 'B', localDate: '2026-12-30' }));
    if (!a.ok || !b.ok) throw new Error();
    expect(t.service.list().filter((c) => c.isPrimary).map((c) => c.title)).toEqual(['A']);
    t.service.setPrimary(b.value.id);
    expect(t.service.list().filter((c) => c.isPrimary).map((c) => c.title)).toEqual(['B']);
    t.service.archive(b.value.id);
    expect(t.service.list().filter((c) => c.isPrimary).map((c) => c.title)).toEqual(['A']);
    expect(t.service.setPrimary(b.value.id).ok).toBe(false);
  });

  it('never deletes history silently: delete requires archive first and a reached countdown can be edited', () => {
    const a = t.service.create(input());
    if (!a.ok) throw new Error();
    expect(t.service.remove(a.value.id).ok).toBe(false);
    t.clock.start();
    t.w.advance(11 * MINUTE);
    const renamed = t.service.update(a.value.id, { title: 'Renamed after passing' });
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.value.reachedAt).not.toBeNull();
      expect(renamed.value.targetTimestamp).toBe(a.value.targetTimestamp);
    }
    t.service.archive(a.value.id);
    expect(t.service.history(a.value.id).map((e) => e.kind)).toEqual(expect.arrayContaining(['created', 'reached', 'archived']));
    expect(t.service.remove(a.value.id).ok).toBe(true);
  });

  it('notifies listeners of changes (used to refresh both windows)', () => {
    let n = 0;
    t.service.onChanged(() => n++);
    t.service.create(input());
    expect(n).toBe(1);
  });
});

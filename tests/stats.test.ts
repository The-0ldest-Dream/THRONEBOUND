import { describe, expect, it } from 'vitest';
import { DAY, HOUR } from '../src/core/types';
import { completionSplit, completionsPerDay, currentTask, journeyProgress, localDateKey, openWork, overdueTasks, startOfLocalDay, startOfNextLocalDay, todayProgress, todaysPriorities, upcomingDeadlines, weekSummary, weeklyTrend } from '../src/core/stats';
import type { Task } from '../src/core/task-types';

let n = 0;
const task = (over: Partial<Task>): Task => ({
  id: `t${++n}`, title: `Task ${n}`, description: '', parentId: null, createdAt: 0, updatedAt: 0, dueDate: null, dueTime: null, dueTimeZone: null, dueTimestamp: null,
  originalDueTimestamp: null, completedAt: null, completedDueTimestamp: null, priority: 'normal', effortWeight: 1, consequenceMode: 'none', graceMs: 0,
  consequenceResolvedAt: null, archivedAt: null, sortOrder: n, ...over,
});
const at = (iso: string): number => Date.parse(iso);
const Z = 'UTC';
const NOW = at('2026-12-19T15:00:00Z'); // a Saturday afternoon

describe('local day maths', () => {
  it('finds day boundaries in any zone', () => {
    expect(localDateKey(at('2026-12-19T23:30:00Z'), 'Asia/Kolkata')).toBe('2026-12-20');
    expect(startOfLocalDay(at('2026-12-19T15:00:00Z'), 'Asia/Kolkata')).toBe(at('2026-12-18T18:30:00Z'));
  });
  it('handles the 23-hour and 25-hour days around daylight saving', () => {
    const ny = 'America/New_York';
    const spring = at('2027-03-14T18:00:00Z');
    expect(startOfNextLocalDay(spring, ny) - startOfLocalDay(spring, ny)).toBe(23 * HOUR);
    const fall = at('2027-11-07T18:00:00Z');
    expect(startOfNextLocalDay(fall, ny) - startOfLocalDay(fall, ny)).toBe(25 * HOUR);
  });
});

describe('completions per day (real history only)', () => {
  it('counts completions on the right local days, oldest first, with today last', () => {
    const tasks = [
      task({ completedAt: at('2026-12-19T09:00:00Z') }), task({ completedAt: at('2026-12-19T14:59:00Z') }),
      task({ completedAt: at('2026-12-17T23:59:00Z') }), task({ completedAt: at('2026-12-13T00:00:01Z') }),
      task({ completedAt: at('2026-12-12T23:59:59Z') }), // eight days ago: outside the window
      task({}), // never completed
    ];
    const days = completionsPerDay(tasks, NOW, 7, Z);
    expect(days.map((d) => d.key)).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
    expect(days.map((d) => d.count)).toEqual([1, 0, 0, 0, 1, 0, 2]);
    expect(days[6].isToday).toBe(true);
  });

  it('an empty history gives zeros, not invented numbers', () => {
    expect(completionsPerDay([], NOW, 7, Z).every((d) => d.count === 0)).toBe(true);
    const w = weekSummary([], NOW, Z);
    expect([w.total, w.activeDays, w.average, w.previousTotal, w.best]).toEqual([0, 0, 0, 0, null]);
  });

  it('a group and its subtasks are never counted twice', () => {
    const parent = task({ id: 'p', completedAt: at('2026-12-19T10:00:00Z') });
    const kids = [1, 2, 3].map((i) => task({ parentId: 'p', completedAt: at('2026-12-19T09:0' + i + ':00Z') }));
    expect(completionsPerDay([parent, ...kids], NOW, 7, Z)[6].count).toBe(3);
  });

  it('archived completed work still counts as history; reopened work does not', () => {
    const archived = task({ completedAt: at('2026-12-18T10:00:00Z'), archivedAt: at('2026-12-19T00:00:00Z') });
    const reopened = task({ completedAt: null });
    const days = completionsPerDay([archived, reopened], NOW, 7, Z);
    expect(days[5].count).toBe(1);
    expect(days.reduce((s, d) => s + d.count, 0)).toBe(1);
  });
});

describe('week summary and trend', () => {
  const tasks = [
    ...[19, 19, 18, 16].map((d) => task({ completedAt: at(`2026-12-${d}T10:00:00Z`) })),
    ...[10, 10, 9].map((d) => task({ completedAt: at(`2026-12-${String(d).padStart(2, '0')}T10:00:00Z`) })),
  ];
  it('totals the last seven days, finds active days and the best day, and compares with the week before', () => {
    const w = weekSummary(tasks, NOW, Z);
    expect(w.total).toBe(4);
    expect(w.activeDays).toBe(3);
    expect(w.best?.key).toBe('2026-12-19');
    expect(w.average).toBeCloseTo(4 / 7);
    expect(w.previousTotal).toBe(3);
  });
  it('gives one point per rolling week', () => {
    const trend = weeklyTrend(tasks, NOW, 3, Z);
    expect(trend.map((p) => p.count)).toEqual([0, 3, 4]);
  });
});

describe('today, remaining and overdue', () => {
  const tasks = [
    task({ completedAt: at('2026-12-19T08:00:00Z') }),
    task({ dueTimestamp: at('2026-12-19T20:00:00Z') }), // due today
    task({ dueTimestamp: at('2026-12-18T10:00:00Z') }), // overdue
    task({ dueTimestamp: at('2026-12-21T10:00:00Z') }), // later
    task({}), // no deadline
    task({ archivedAt: 1, dueTimestamp: at('2026-12-19T01:00:00Z') }), // archived: ignored
    task({ completedAt: at('2026-12-18T08:00:00Z') }),
  ];
  it('today progress = done today / (done today + still due today or overdue)', () => {
    expect(todayProgress(tasks, NOW, Z)).toEqual({ completedToday: 1, stillDue: 2, fraction: 1 / 3 });
    expect(todayProgress([], NOW, Z).fraction).toBeNull();
  });
  it('splits completed / remaining / overdue exactly once per unit', () => {
    expect(completionSplit(tasks, NOW)).toEqual({ completed: 2, overdue: 1, remaining: 3, total: 6 });
  });
  it('overdue work is listed oldest first and stays visible', () => {
    expect(overdueTasks(tasks, NOW).map((t) => t.dueTimestamp)).toEqual([at('2026-12-18T10:00:00Z')]);
  });
  it('upcoming deadlines exclude overdue and undated work', () => {
    expect(upcomingDeadlines(tasks, NOW).map((t) => t.dueTimestamp)).toEqual([at('2026-12-19T20:00:00Z'), at('2026-12-21T10:00:00Z')]);
  });
  it('the current task is the most overdue one, then the nearest deadline', () => {
    expect(currentTask(tasks)?.dueTimestamp).toBe(at('2026-12-18T10:00:00Z'));
    expect(currentTask(tasks.filter((t) => t.dueTimestamp !== at('2026-12-18T10:00:00Z')))?.dueTimestamp).toBe(at('2026-12-19T20:00:00Z'));
    expect(currentTask([])).toBeNull();
  });
  it("today's priorities: overdue and due-today first, then urgent/high; ignores ordinary undated work", () => {
    const list = [task({ title: 'plain' }), task({ title: 'urgent', priority: 'urgent' }), task({ title: 'late', dueTimestamp: NOW - DAY }), task({ title: 'today', dueTimestamp: NOW + HOUR }), task({ title: 'high', priority: 'high' })];
    expect(todaysPriorities(list, NOW, 6, Z).map((t) => t.title)).toEqual(['late', 'today', 'urgent', 'high']);
  });
  it('openWork orders undated tasks by priority', () => {
    const list = [task({ title: 'low', priority: 'low' }), task({ title: 'urgent', priority: 'urgent' })];
    expect(openWork(list).map((t) => t.title)).toEqual(['urgent', 'low']);
  });
});

describe('journey progress', () => {
  it('is effort-weighted completion of active work, never double counting parents', () => {
    const p = task({ id: 'p', completedAt: NOW });
    const list = [p, task({ parentId: 'p', effortWeight: 3, completedAt: NOW }), task({ parentId: 'p', effortWeight: 1 }), task({ effortWeight: 4 })];
    const j = journeyProgress(list);
    expect(j.progress).toMatchObject({ done: 1, total: 3, doneWeight: 3, totalWeight: 8 });
    expect(j.fraction).toBeCloseTo(3 / 8);
    expect(journeyProgress([]).fraction).toBe(0);
  });
});

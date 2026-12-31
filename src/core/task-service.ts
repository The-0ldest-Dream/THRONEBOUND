import type { DeadlineSource, TrackedDeadline } from './clock';
import { consequenceTrigger, isArmed, wouldCreateCycle } from './task-rules';
import { bySortOrder, descendantIds } from './task-tree';
import type { TaskRepository } from './task-repository';
import { validateTaskFields } from './task-validation';
import type { Result } from './types';
import type {
  CharacterView, ConsequenceEvent, SuppressedReason, Task, TaskEvent, TaskInput, TaskPatch,
} from './task-types';

export interface TaskServiceDeps {
  now: () => number;
  newId: () => string;
  systemZone: () => string;
  /** Read on every resolution so the global switch is always current. */
  consequences: () => { enabled: boolean };
}

/** A deadline passed by more than this before we noticed means the app was closed or asleep. */
const MISSED_TOLERANCE_MS = 5_000;

/**
 * Task rules: deadlines, completion, checkpoints and consequences.
 * No Electron, no UI. Death is a game-world record only: tasks, completions,
 * checkpoints and history are never deleted by a consequence.
 */
export class TaskService {
  private changeListeners = new Set<() => void>();
  private consequenceListeners = new Set<(e: ConsequenceEvent) => void>();

  constructor(
    private readonly repo: TaskRepository,
    private readonly deps: TaskServiceDeps,
  ) {}

  onChanged(fn: () => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }
  /** Fires once per recorded death (not for suppressed outcomes). */
  onConsequence(fn: (e: ConsequenceEvent) => void): () => void {
    this.consequenceListeners.add(fn);
    return () => this.consequenceListeners.delete(fn);
  }
  private changed(): void {
    for (const fn of this.changeListeners) fn();
  }

  list(): Task[] {
    return this.repo.list();
  }

  history(id: string): { events: TaskEvent[]; consequences: ConsequenceEvent[] } {
    return { events: this.repo.listEvents(id, 200), consequences: this.repo.listConsequences(id, 50) };
  }

  character(): CharacterView {
    const deaths = this.repo.countDeaths();
    return {
      location: this.repo.latestValidCheckpoint() ?? null,
      checkpointCount: this.repo.countValidCheckpoints(),
      deathsTotal: deaths.total,
      lastDeathAt: deaths.lastAt,
      pendingEvents: this.repo.pendingConsequences(),
    };
  }

  acknowledge(ids: number[]): void {
    this.repo.acknowledgeConsequences(ids, this.deps.now());
    this.changed();
  }

  // ------------------------------------------------------------ create / edit

  create(input: TaskInput): Result<Task> {
    const now = this.deps.now();
    const v = validateTaskFields(input, { now, systemZone: this.deps.systemZone(), requireFutureDue: true, tasks: this.repo.list() });
    if (!v.ok) return v;
    const t: Task = {
      id: this.deps.newId(), ...v.value, createdAt: now, updatedAt: now, completedAt: null,
      originalDueTimestamp: v.value.dueTimestamp, completedDueTimestamp: null, consequenceResolvedAt: null, archivedAt: null, sortOrder: this.repo.nextSortOrder(),
    };
    this.repo.transaction(() => {
      this.repo.insert(t);
      this.repo.addEvent(t.id, now, 'created', { dueTimestamp: t.dueTimestamp });
    });
    this.changed();
    return { ok: true, value: this.repo.get(t.id)! };
  }

  update(id: string, patch: TaskPatch): Result<Task> {
    const existing = this.repo.get(id);
    if (!existing) return { ok: false, errors: { id: 'That task no longer exists.' } };
    const now = this.deps.now();

    const merged: TaskInput = {
      title: patch.title ?? existing.title,
      description: patch.description ?? existing.description,
      parentId: patch.parentId !== undefined ? patch.parentId : existing.parentId,
      dueDate: patch.dueDate !== undefined ? patch.dueDate : existing.dueDate,
      dueTime: patch.dueTime !== undefined ? patch.dueTime : existing.dueTime,
      dueTimeZone: patch.dueTimeZone !== undefined ? patch.dueTimeZone : existing.dueTimeZone,
      priority: patch.priority ?? existing.priority,
      effortWeight: patch.effortWeight ?? existing.effortWeight,
      consequenceMode: patch.consequenceMode ?? existing.consequenceMode,
      graceMs: patch.graceMs ?? existing.graceMs,
    };
    const wallChanged =
      merged.dueDate !== existing.dueDate || merged.dueTime !== existing.dueTime || (merged.dueDate && merged.dueTimeZone !== existing.dueTimeZone);
    const v = validateTaskFields(merged, { now, systemZone: this.deps.systemZone(), requireFutureDue: Boolean(wallChanged && merged.dueDate), tasks: this.repo.list(), selfId: id });
    if (!v.ok) return v;

    const dueTimestamp = wallChanged ? v.value.dueTimestamp : existing.dueTimestamp;
    const dueChanged = dueTimestamp !== existing.dueTimestamp;
    const consequenceSettingsChanged = dueChanged || v.value.graceMs !== existing.graceMs || v.value.consequenceMode !== existing.consequenceMode;

    const next: Task = {
      ...existing, ...v.value, dueTimestamp,
      dueDate: wallChanged ? v.value.dueDate : existing.dueDate,
      dueTime: wallChanged ? v.value.dueTime : existing.dueTime,
      dueTimeZone: wallChanged ? v.value.dueTimeZone : existing.dueTimeZone,
      updatedAt: now,
      // The very first deadline is remembered for good, whatever it is rescheduled to later.
      originalDueTimestamp: existing.originalDueTimestamp ?? dueTimestamp,
      // A new deadline gets a fresh consequence chance. Earlier outcomes stay in the history.
      consequenceResolvedAt: dueChanged ? null : existing.consequenceResolvedAt,
      // A task moved under another parent goes to the end of its new siblings.
      sortOrder: v.value.parentId !== existing.parentId ? this.repo.nextSortOrder() : existing.sortOrder,
    };

    this.repo.transaction(() => {
      this.repo.update(next);
      if (dueChanged) {
        this.repo.addEvent(id, now, 'deadline-changed', {
          previousDueTimestamp: existing.dueTimestamp,
          dueTimestamp: next.dueTimestamp,
          previousConsequenceResolvedAt: existing.consequenceResolvedAt,
        });
      } else {
        this.repo.addEvent(id, now, 'edited', {});
      }
      if (next.parentId !== existing.parentId) this.repo.addEvent(id, now, 'moved', { fromParentId: existing.parentId, toParentId: next.parentId });
      if (consequenceSettingsChanged) this.suppressIfAlreadyPast(next, now);
    });
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  // ------------------------------------------------------- complete / reopen

  /**
   * Complete a task. Always allowed, with or without a deadline and even long after it passed:
   * a late completion is recorded as late (with the deadline that was in force), never hidden.
   * `withSubtasks` also completes every open subtask beneath it.
   */
  complete(id: string, opts: { withSubtasks?: boolean } = {}): Result<Task> {
    const t = this.repo.get(id);
    if (!t) return { ok: false, errors: { id: 'That task no longer exists.' } };
    if (t.archivedAt !== null) return { ok: false, errors: { id: 'Restore the task before completing it.' } };
    if (t.completedAt !== null && !opts.withSubtasks) return { ok: true, value: t };
    const now = this.deps.now();
    this.repo.transaction(() => {
      if (opts.withSubtasks) {
        const all = this.repo.list().filter((x) => x.archivedAt === null);
        const below = new Set(descendantIds(all, id));
        // Deepest first, so the parent's checkpoint is the latest one.
        for (const c of all.filter((x) => below.has(x.id) && x.completedAt === null).reverse()) this.completeOne(c, now);
      }
      if (t.completedAt === null) this.completeOne(t, now);
    });
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  private completeOne(t: Task, now: number): void {
    this.repo.update({ ...t, completedAt: now, completedDueTimestamp: t.dueTimestamp, updatedAt: now });
    this.repo.addCheckpoint(t.id, t.title, now);
    this.repo.addEvent(t.id, now, 'completed', {
      late: t.dueTimestamp !== null && t.dueTimestamp < now,
      dueTimestamp: t.dueTimestamp,
      lateByMs: t.dueTimestamp !== null && t.dueTimestamp < now ? now - t.dueTimestamp : 0,
    });
  }

  reopen(id: string): Result<Task> {
    const t = this.repo.get(id);
    if (!t) return { ok: false, errors: { id: 'That task no longer exists.' } };
    if (t.completedAt === null) return { ok: true, value: t };
    const now = this.deps.now();
    const next: Task = { ...t, completedAt: null, completedDueTimestamp: null, updatedAt: now };
    this.repo.transaction(() => {
      this.repo.update(next);
      this.repo.invalidateCheckpoints(id); // the checkpoint no longer counts; the record is kept
      this.repo.addEvent(id, now, 'reopened', { previouslyCompletedAt: t.completedAt });
      this.suppressIfAlreadyPast(next, now);
    });
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  /** Archive a task together with everything beneath it. Nothing is deleted. */
  archive(id: string): Result<Task> {
    const t = this.repo.get(id);
    if (!t) return { ok: false, errors: { id: 'That task no longer exists.' } };
    if (t.archivedAt !== null) return { ok: true, value: t };
    const now = this.deps.now();
    this.repo.transaction(() => {
      const all = this.repo.list();
      const below = new Set(descendantIds(all, id));
      for (const x of all.filter((x) => (x.id === id || below.has(x.id)) && x.archivedAt === null)) {
        this.repo.update({ ...x, archivedAt: now, updatedAt: now });
        this.repo.addEvent(x.id, now, 'archived', { withParent: x.id !== id });
      }
    });
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  /** Restore a task and the subtasks that were archived along with it. */
  restore(id: string): Result<Task> {
    const t = this.repo.get(id);
    if (!t) return { ok: false, errors: { id: 'That task no longer exists.' } };
    if (t.archivedAt === null) return { ok: true, value: t };
    const parent = t.parentId ? this.repo.get(t.parentId) : undefined;
    if (parent && parent.archivedAt !== null) return { ok: false, errors: { id: `Restore "${parent.title}" first. This task is part of it.` } };
    const now = this.deps.now();
    this.repo.transaction(() => {
      const all = this.repo.list();
      const below = new Set(descendantIds(all, id));
      for (const x of all.filter((x) => (x.id === id || below.has(x.id)) && x.archivedAt !== null && (x.id === id || x.archivedAt === t.archivedAt))) {
        const next: Task = { ...x, archivedAt: null, updatedAt: now };
        this.repo.update(next);
        this.repo.addEvent(x.id, now, 'restored');
        this.suppressIfAlreadyPast(next, now);
      }
    });
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  /** Permanently delete a task (in any state) and everything beneath it. The only way tasks are ever deleted. */
  remove(id: string): Result<{ deleted: number }> {
    const t = this.repo.get(id);
    if (!t) return { ok: false, errors: { id: 'That task no longer exists.' } };
    const ids = [id, ...descendantIds(this.repo.list(), id)];
    this.repo.deleteMany(ids);
    this.changed();
    return { ok: true, value: { deleted: ids.length } };
  }

  /**
   * Move a task under another parent (or to the top level) and place it before `beforeId`
   * among its new siblings (end of the list when omitted). Used by drag-and-drop.
   */
  move(id: string, parentId: string | null, beforeId: string | null = null): Result<Task> {
    const t = this.repo.get(id);
    if (!t) return { ok: false, errors: { id: 'That task no longer exists.' } };
    if (t.archivedAt !== null) return { ok: false, errors: { id: 'Restore the task before moving it.' } };
    const all = this.repo.list();
    if (parentId !== null) {
      const parent = all.find((x) => x.id === parentId);
      if (!parent || parent.archivedAt !== null) return { ok: false, errors: { parentId: 'That parent task is not available.' } };
      if (wouldCreateCycle(all, id, parentId)) return { ok: false, errors: { parentId: 'A task cannot be moved inside itself.' } };
    }
    const siblings = all.filter((x) => x.archivedAt === null && x.parentId === parentId && x.id !== id).sort(bySortOrder);
    let at = siblings.length;
    if (beforeId !== null) {
      at = siblings.findIndex((x) => x.id === beforeId);
      if (at < 0) return { ok: false, errors: { beforeId: 'That position is not in this list.' } };
    }
    const now = this.deps.now();
    const ordered: Task[] = [...siblings.slice(0, at), { ...t, parentId }, ...siblings.slice(at)];
    this.repo.transaction(() => {
      ordered.forEach((x, i) => {
        const wanted = i + 1;
        if (x.sortOrder !== wanted || x.id === id) this.repo.update({ ...x, sortOrder: wanted, updatedAt: x.id === id ? now : x.updatedAt });
      });
      if (t.parentId !== parentId) this.repo.addEvent(id, now, 'moved', { fromParentId: t.parentId, toParentId: parentId });
    });
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  // ------------------------------------------------------------ consequences

  /**
   * A consequence must be armed *before* its moment passes. If an edit, reopen
   * or restore leaves a task whose deadline + grace is already in the past,
   * the character is not killed retroactively: the outcome is recorded as
   * suppressed (still overdue, never fatal). Must run inside a transaction.
   */
  private suppressIfAlreadyPast(t: Task, now: number): void {
    if (!isArmed(t)) return;
    const trigger = consequenceTrigger(t)!;
    if (trigger > now) return;
    this.recordResolution(t, now, 'suppressed', 'edited-after-deadline', trigger);
  }

  private recordResolution(t: Task, now: number, outcome: 'death' | 'suppressed', reason: SuppressedReason | null, trigger: number): ConsequenceEvent | null {
    const mode = t.consequenceMode === 'none' ? 'visual' : t.consequenceMode;
    const respawn = outcome === 'death' && mode !== 'visual' ? this.repo.latestValidCheckpoint() : undefined;
    const event = this.repo.resolveConsequence({
      taskId: t.id, at: now, deadlineTimestamp: t.dueTimestamp ?? trigger, graceMs: t.graceMs, mode, outcome,
      suppressedReason: reason, respawnCheckpointId: respawn?.id ?? null, missedWhileAway: now - trigger > MISSED_TOLERANCE_MS,
    });
    if (event) this.repo.addEvent(t.id, now, outcome === 'death' ? 'consequence' : 'consequence-suppressed', { eventId: event.id, mode, reason });
    return event;
  }

  /** Adapter that lets DeadlineClock fire consequences. */
  asDeadlineSource(): DeadlineSource {
    return {
      kind: 'task',
      listTracked: (): TrackedDeadline[] =>
        this.repo
          .list()
          .filter(isArmed)
          .map((t) => ({ id: t.id, targetTimestamp: consequenceTrigger(t)!, thresholdsMs: [], firedThresholdsMs: [], reachedAt: t.consequenceResolvedAt }))
          .sort((a, b) => a.targetTimestamp - b.targetTimestamp),
      markReached: (id, at) => {
        const t = this.repo.get(id);
        if (!t || !isArmed(t)) return false;
        const trigger = consequenceTrigger(t)!;
        if (trigger > at) return false; // woke slightly early; the clock will come back
        const enabled = this.deps.consequences().enabled;
        const event = this.repo.transaction(() =>
          enabled ? this.recordResolution(t, at, 'death', null, trigger) : this.recordResolution(t, at, 'suppressed', 'consequences-disabled', trigger),
        );
        if (!event) return false;
        this.changed();
        if (event.outcome === 'death') for (const fn of this.consequenceListeners) fn(event);
        return true;
      },
      markThresholdFired: () => false,
    };
  }
}

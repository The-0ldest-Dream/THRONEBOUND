import type { Checkpoint, ConsequenceEvent, Task, TaskEvent, TaskEventKind } from './task-types';

/** Storage contract for tasks, checkpoints and consequences (SQLite in the main process). */
export interface TaskRepository {
  list(): Task[];
  get(id: string): Task | undefined;
  insert(t: Task): void;
  update(t: Task): void;
  /** Permanently delete tasks; their events, checkpoints and consequence records go with them. */
  deleteMany(ids: string[]): void;
  nextSortOrder(): number;

  addEvent(taskId: string, at: number, kind: TaskEventKind, data?: Record<string, unknown>): void;
  listEvents(taskId: string, limit?: number): TaskEvent[];

  addCheckpoint(taskId: string, title: string, at: number): Checkpoint;
  invalidateCheckpoints(taskId: string): void;
  latestValidCheckpoint(): Checkpoint | undefined;
  countValidCheckpoints(): number;

  /**
   * Idempotent consequence resolution. Returns the recorded event only for the
   * single call that actually resolved it; every later call returns null.
   */
  resolveConsequence(input: Omit<ConsequenceEvent, 'id' | 'acknowledgedAt' | 'respawnCheckpointTitle' | 'taskTitle'>): ConsequenceEvent | null;
  clearConsequenceResolution(taskId: string): void;
  listConsequences(taskId?: string, limit?: number): ConsequenceEvent[];
  pendingConsequences(): ConsequenceEvent[];
  acknowledgeConsequences(ids: number[], at: number): void;
  countDeaths(): { total: number; lastAt: number | null };

  transaction<T>(fn: () => T): T;
}

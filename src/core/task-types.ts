import type { ConsequenceMode } from './settings';

export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export const PRIORITIES: Priority[] = ['low', 'normal', 'high', 'urgent'];

/** 'none' = no character consequence (the default; consequences must be switched on explicitly). */
export type TaskConsequenceMode = 'none' | ConsequenceMode;
export const TASK_CONSEQUENCE_MODES: TaskConsequenceMode[] = ['none', 'visual', 'normal', 'strict'];

export interface Task {
  id: string;
  title: string;
  description: string;
  /** Null for top-level tasks. Hierarchy is stored now; its UI and progress rules come in Stage 4. */
  parentId: string | null;
  createdAt: number;
  updatedAt: number;
  /** Wall-clock deadline as typed; all three are null when the task has no deadline. */
  dueDate: string | null;
  dueTime: string | null;
  dueTimeZone: string | null;
  /** Absolute deadline instant (UTC ms), the source of truth. Null = no deadline. */
  dueTimestamp: number | null;
  /** The first deadline this task ever had. Rescheduling never changes it. */
  originalDueTimestamp: number | null;
  completedAt: number | null;
  /** The deadline that was in force when the task was completed. Null if it had none. */
  completedDueTimestamp: number | null;
  priority: Priority;
  /** Relative size of the task. Used for journey progress in later stages. */
  effortWeight: number;
  consequenceMode: TaskConsequenceMode;
  /** The consequence only triggers when dueTimestamp + graceMs has passed. */
  graceMs: number;
  /** Set exactly once per deadline when the consequence has been handled (death, or deliberately suppressed). */
  consequenceResolvedAt: number | null;
  archivedAt: number | null;
  sortOrder: number;
}

export interface TaskInput {
  title: string;
  description?: string;
  parentId?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  dueTimeZone?: string | null;
  priority?: Priority;
  effortWeight?: number;
  consequenceMode?: TaskConsequenceMode;
  graceMs?: number;
}
export type TaskPatch = Partial<TaskInput>;

export type TaskEventKind =
  | 'created' | 'edited' | 'deadline-changed' | 'completed' | 'reopened' | 'archived' | 'restored' | 'moved'
  | 'consequence' | 'consequence-suppressed';

export interface TaskEvent {
  id: number;
  taskId: string;
  at: number;
  kind: TaskEventKind;
  data: Record<string, unknown>;
}

export interface Checkpoint {
  id: number;
  taskId: string;
  title: string; // task title at the time
  createdAt: number;
  valid: boolean;
}

export type ConsequenceOutcome = 'death' | 'suppressed';
export type SuppressedReason = 'consequences-disabled' | 'edited-after-deadline';

/** One recorded consequence. (taskId, deadlineTimestamp) is unique, which makes resolution idempotent at the database level. */
export interface ConsequenceEvent {
  id: number;
  taskId: string;
  taskTitle: string;
  at: number;
  deadlineTimestamp: number;
  graceMs: number;
  mode: ConsequenceMode;
  outcome: ConsequenceOutcome;
  suppressedReason: SuppressedReason | null;
  /** Checkpoint the character respawned at (normal/strict). Null for visual-only or when no checkpoint exists yet. */
  respawnCheckpointId: number | null;
  respawnCheckpointTitle: string | null;
  /** The app was closed/asleep when the deadline passed. */
  missedWhileAway: boolean;
  acknowledgedAt: number | null;
}

export interface CharacterView {
  /** Where the character stands: the latest valid checkpoint, or null at the start of the journey. */
  location: Checkpoint | null;
  checkpointCount: number;
  deathsTotal: number;
  lastDeathAt: number | null;
  /** Deaths the user has not seen yet (for example ones that happened while the app was closed). */
  pendingEvents: ConsequenceEvent[];
}

export type TaskStatus = 'active' | 'overdue' | 'failed' | 'completed' | 'archived';

/** What the user sees: open, due soon (within 48 hours), overdue, completed, archived. */
export type TaskPhase = 'open' | 'due-soon' | 'overdue' | 'completed' | 'archived';

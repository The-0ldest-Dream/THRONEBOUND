import { resolveWallClock, isValidLocalDate, isValidLocalTime, isValidTimeZone } from './timezone';
import { wouldCreateCycle } from './task-rules';
import { DAY, type FieldErrors, type Result } from './types';
import { PRIORITIES, TASK_CONSEQUENCE_MODES, type Priority, type Task, type TaskConsequenceMode, type TaskInput } from './task-types';

export interface ValidatedTaskFields {
  title: string;
  description: string;
  parentId: string | null;
  dueDate: string | null;
  dueTime: string | null;
  dueTimeZone: string | null;
  dueTimestamp: number | null;
  priority: Priority;
  effortWeight: number;
  consequenceMode: TaskConsequenceMode;
  graceMs: number;
}

export const TASK_LIMITS = { title: 200, description: 4000, maxGraceMs: 7 * DAY, minEffort: 0.1, maxEffort: 100 };

export function validateTaskFields(
  input: TaskInput,
  ctx: { now: number; systemZone: string; requireFutureDue: boolean; tasks: Task[]; selfId?: string },
): Result<ValidatedTaskFields> {
  const errors: FieldErrors = {};

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) errors.title = 'Give the task a title.';
  else if (title.length > TASK_LIMITS.title) errors.title = `Keep the title under ${TASK_LIMITS.title} characters.`;

  const description = typeof input.description === 'string' ? input.description.trim() : '';
  if (description.length > TASK_LIMITS.description) errors.description = 'The description is too long.';

  const priority = input.priority ?? 'normal';
  if (!PRIORITIES.includes(priority)) errors.priority = 'Choose a priority from the list.';

  const effortWeight = input.effortWeight ?? 1;
  if (typeof effortWeight !== 'number' || !Number.isFinite(effortWeight) || effortWeight < TASK_LIMITS.minEffort || effortWeight > TASK_LIMITS.maxEffort) {
    errors.effortWeight = `Effort must be between ${TASK_LIMITS.minEffort} and ${TASK_LIMITS.maxEffort}.`;
  }

  const consequenceMode = input.consequenceMode ?? 'none';
  if (!TASK_CONSEQUENCE_MODES.includes(consequenceMode)) errors.consequenceMode = 'Choose a consequence mode from the list.';

  const graceMs = input.graceMs ?? 0;
  if (!Number.isInteger(graceMs) || graceMs < 0 || graceMs > TASK_LIMITS.maxGraceMs) errors.graceMs = 'Grace period must be between 0 and 7 days.';

  let parentId: string | null = input.parentId ?? null;
  if (parentId !== null) {
    const parent = ctx.tasks.find((t) => t.id === parentId);
    if (!parent) errors.parentId = 'That parent task does not exist.';
    else if (ctx.selfId && wouldCreateCycle(ctx.tasks, ctx.selfId, parentId)) errors.parentId = 'A task cannot be inside itself.';
  }
  if (parentId === '') parentId = null;

  const hasDate = Boolean(input.dueDate);
  const hasTime = Boolean(input.dueTime);
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  let dueTimeZone: string | null = null;
  let dueTimestamp: number | null = null;
  if (hasDate || hasTime) {
    if (!hasDate) errors.dueDate = 'Add the deadline date, or clear the time.';
    else if (!isValidLocalDate(input.dueDate!)) errors.dueDate = 'Enter a real date.';
    if (!hasTime) errors.dueTime = 'Add the deadline time, or clear the date.';
    else if (!isValidLocalTime(input.dueTime!)) errors.dueTime = 'Enter a time between 00:00 and 23:59.';
    const zone = input.dueTimeZone || ctx.systemZone;
    if (!isValidTimeZone(zone)) errors.dueTimeZone = 'That time zone is not recognised.';
    if (!errors.dueDate && !errors.dueTime && !errors.dueTimeZone) {
      dueDate = input.dueDate!;
      dueTime = input.dueTime!;
      dueTimeZone = zone;
      dueTimestamp = resolveWallClock(dueDate, dueTime, zone).timestamp;
      if (ctx.requireFutureDue && dueTimestamp <= ctx.now) errors.dueDate = 'Pick a deadline in the future.';
    }
  }

  if (consequenceMode !== 'none' && !hasDate && !hasTime) errors.consequenceMode = 'A consequence needs a deadline. Add one, or switch consequences off.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { title, description, parentId, dueDate, dueTime, dueTimeZone, dueTimestamp, priority, effortWeight, consequenceMode, graceMs },
  };
}

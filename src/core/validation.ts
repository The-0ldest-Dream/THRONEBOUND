import { resolveWallClock, isValidLocalDate, isValidLocalTime, isValidTimeZone } from './timezone';
import { DAY, type Countdown, type CountdownInput, type CountdownPatch, type FieldErrors, type Result } from './types';

export interface ValidatedFields {
  title: string;
  description: string;
  localDate: string;
  localTime: string;
  timeZone: string;
  followSystemZone: boolean;
  targetTimestamp: number;
  notifyBeforeMs: number[];
}

export const LIMITS = { title: 120, description: 2000, maxThresholds: 12, maxThresholdMs: 3650 * DAY };

/**
 * Validate a full set of countdown fields. `requireFuture` is false when an
 * edit leaves the target untouched (e.g. renaming a countdown that has passed).
 */
export function validateCountdownFields(
  input: CountdownInput,
  ctx: { now: number; systemZone: string; requireFuture: boolean },
): Result<ValidatedFields> {
  const errors: FieldErrors = {};
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) errors.title = 'Give the countdown a title.';
  else if (title.length > LIMITS.title) errors.title = `Keep the title under ${LIMITS.title} characters.`;

  const description = typeof input.description === 'string' ? input.description.trim() : '';
  if (description.length > LIMITS.description) errors.description = `Keep the description under ${LIMITS.description} characters.`;

  if (typeof input.localDate !== 'string' || !isValidLocalDate(input.localDate)) errors.localDate = 'Enter a real date.';
  if (typeof input.localTime !== 'string' || !isValidLocalTime(input.localTime)) errors.localTime = 'Enter a time between 00:00 and 23:59.';

  const timeZone = input.timeZone || ctx.systemZone;
  if (!isValidTimeZone(timeZone)) errors.timeZone = 'That time zone is not recognised.';

  const notify = input.notifyBeforeMs ?? [];
  if (!Array.isArray(notify) || notify.some((n) => typeof n !== 'number' || !Number.isFinite(n) || n < 1000 || n > LIMITS.maxThresholdMs)) {
    errors.notifyBeforeMs = 'Notification times must be between 1 second and 10 years.';
  } else if (notify.length > LIMITS.maxThresholds) {
    errors.notifyBeforeMs = `Use at most ${LIMITS.maxThresholds} notification times.`;
  }

  let targetTimestamp = 0;
  if (!errors.localDate && !errors.localTime && !errors.timeZone) {
    targetTimestamp = resolveWallClock(input.localDate, input.localTime, timeZone).timestamp;
    if (ctx.requireFuture && targetTimestamp <= ctx.now) errors.localDate = 'Pick a date and time in the future.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title,
      description,
      localDate: input.localDate,
      localTime: input.localTime,
      timeZone,
      followSystemZone: input.followSystemZone === true,
      targetTimestamp,
      notifyBeforeMs: [...new Set(notify)].sort((a, b) => b - a),
    },
  };
}

/** Merge a patch into an existing countdown's editable fields. */
export function mergePatch(existing: Countdown, patch: CountdownPatch): CountdownInput {
  return {
    title: patch.title ?? existing.title,
    description: patch.description ?? existing.description,
    localDate: patch.localDate ?? existing.localDate,
    localTime: patch.localTime ?? existing.localTime,
    timeZone: patch.timeZone ?? existing.timeZone,
    followSystemZone: patch.followSystemZone ?? existing.followSystemZone,
    notifyBeforeMs: patch.notifyBeforeMs ?? existing.notifyBeforeMs,
  };
}

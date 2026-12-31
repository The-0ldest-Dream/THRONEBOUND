import { formatCompact, formatOverdue } from '../../core/format';
import { completedLate, taskPhase, taskTiming } from '../../core/task-rules';
import type { Task } from '../../core/task-types';
import type { IconName } from '../ui';
import { fmtDate, fmtDateTime } from '../ui/formats';

export const MODE_LABEL = { visual: 'Visual only', normal: 'Normal', strict: 'Strict' } as const;

export type Tone = 'neutral' | 'accent' | 'warning' | 'danger' | 'success';

export { fmtDate, fmtDateTime };

/** The one badge that says where a task stands: due soon, overdue, completed (late), or nothing for plain open tasks. */
export function phaseBadge(t: Task, now: number): { tone: Tone; text: string; icon: IconName } | null {
  const phase = taskPhase(t, now);
  if (phase === 'completed') {
    return completedLate(t)
      ? { tone: 'warning', icon: 'clock', text: `Completed late (${formatOverdue(t.completedAt! - t.completedDueTimestamp!)}) · ${fmtDateTime(t.completedAt!)}` }
      : { tone: 'success', icon: 'check', text: `Completed ${fmtDateTime(t.completedAt!)}` };
  }
  if (phase === 'archived') return { tone: 'neutral', icon: 'archive', text: 'Archived' };
  if (t.dueTimestamp === null) return null;
  const timing = taskTiming(t, now);
  if (phase === 'overdue') {
    if (timing.inGracePeriod) return { tone: 'warning', icon: 'clock', text: `Overdue · grace ends in ${formatCompact(timing.untilConsequence!, true)}` };
    return { tone: 'danger', icon: 'alert', text: `Overdue by ${formatOverdue(timing.remaining!.overdueMs)}` };
  }
  if (phase === 'due-soon') return { tone: 'warning', icon: 'clock', text: `Due in ${formatCompact(timing.remaining!, true)}` };
  return { tone: 'accent', icon: 'calendar', text: `Due in ${formatCompact(timing.remaining!, true)}` };
}

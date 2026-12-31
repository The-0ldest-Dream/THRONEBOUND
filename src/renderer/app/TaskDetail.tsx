import { useEffect, useState } from 'react';
import { formatInline, formatOverdue } from '../../core/format';
import { completedLate, taskPhase, taskTiming } from '../../core/task-rules';
import type { ConsequenceEvent, Task, TaskEvent } from '../../core/task-types';
import { Banner, Button } from '../ui';
import { MODE_LABEL, fmtDateTime } from './taskLabels';

const when = (ts: unknown): string => (typeof ts === 'number' ? fmtDateTime(ts) : 'none');

function eventText(e: TaskEvent): string {
  switch (e.kind) {
    case 'created': return 'Created';
    case 'edited': return 'Edited';
    case 'deadline-changed': return `Deadline changed from ${when(e.data.previousDueTimestamp)} to ${when(e.data.dueTimestamp)}`;
    case 'completed': return e.data.late ? `Completed late, ${formatOverdue(Number(e.data.lateByMs))} after its deadline. Checkpoint created` : 'Completed. Checkpoint created';
    case 'reopened': return 'Reopened. Its checkpoint no longer counts';
    case 'archived': return e.data.withParent ? 'Archived with its parent' : 'Archived';
    case 'restored': return 'Restored';
    case 'moved': return 'Moved to a different place in the list';
    case 'consequence': return 'Character fell';
    case 'consequence-suppressed': return 'Deadline passed with no fall (consequences were off or armed too late)';
    default: return e.kind;
  }
}
function consequenceText(c: ConsequenceEvent): string {
  if (c.outcome === 'suppressed') return `No fall: ${c.suppressedReason === 'consequences-disabled' ? 'consequences were switched off' : 'the consequence was armed after the deadline'}`;
  return c.mode === 'visual' ? 'Missed deadline (visual only)' : `Fell (${c.mode}). Respawned ${c.respawnCheckpointTitle ? `at "${c.respawnCheckpointTitle}"` : 'at the start'}`;
}

interface Props {
  task: Task;
  now: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onEdit: (retry?: boolean) => void;
  onMove: (dir: 'up' | 'down' | 'top') => void;
  onDelete: () => void;
}

/** Everything about one task: its deadlines, how late it was, what the consequence did, and its full history. */
export function TaskDetail({ task: t, now, canMoveUp, canMoveDown, onEdit, onMove, onDelete }: Props): React.ReactElement {
  const [history, setHistory] = useState<{ events: TaskEvent[]; consequences: ConsequenceEvent[] } | null>(null);
  useEffect(() => void window.thronebound.tasks.history(t.id).then(setHistory), [t.id, t.updatedAt, t.consequenceResolvedAt, t.completedAt, t.archivedAt]);
  const timing = taskTiming(t, now);
  const phase = taskPhase(t, now);
  const rescheduled = t.originalDueTimestamp !== null && t.originalDueTimestamp !== t.dueTimestamp;
  const late = completedLate(t);
  return (
    <div className="tdetail" data-consequence={t.consequenceMode}>
      {t.description && <p className="tdesc">{t.description}</p>}
      <dl className="facts">
        <div><dt>{t.completedAt ? 'Deadline at completion' : 'Deadline'}</dt><dd>{t.completedAt ? (t.completedDueTimestamp ? fmtDateTime(t.completedDueTimestamp) : 'None') : t.dueTimestamp ? `${fmtDateTime(t.dueTimestamp)} (${t.dueTimeZone})` : 'None'}</dd></div>
        {rescheduled && <div><dt>Original deadline</dt><dd>{fmtDateTime(t.originalDueTimestamp!)}</dd></div>}
        {t.completedAt !== null && <div><dt>Completed</dt><dd>{fmtDateTime(t.completedAt)}{late ? ` · late by ${formatOverdue(t.completedAt - t.completedDueTimestamp!)}` : t.completedDueTimestamp ? ' · on time' : ''}</dd></div>}
        {phase === 'overdue' && <div><dt>How late</dt><dd>{formatOverdue(timing.remaining!.overdueMs)}</dd></div>}
        {timing.remaining && !timing.remaining.reached && t.completedAt === null && <div className="wide"><dt>Time remaining</dt><dd className="digits">{formatInline(timing.remaining)}</dd></div>}
        {t.consequenceMode !== 'none' && <div className="game-only"><dt>Consequence</dt><dd>{MODE_LABEL[t.consequenceMode]}{t.graceMs > 0 ? `, ${Math.round(t.graceMs / 60000)} min grace` : ''}</dd></div>}
        {timing.untilConsequence && !timing.untilConsequence.reached && <div className="wide game-only"><dt>Your character falls in</dt><dd className="digits">{formatInline(timing.untilConsequence)}</dd></div>}
        <div><dt>Effort</dt><dd>{t.effortWeight}</dd></div>
        <div><dt>Created</dt><dd>{fmtDateTime(t.createdAt)}</dd></div>
      </dl>
      {phase === 'overdue' && (
        <Banner tone={t.consequenceResolvedAt !== null ? 'danger' : 'info'} icon={t.consequenceResolvedAt !== null ? 'skull' : 'alert'}>
          {t.consequenceResolvedAt !== null ? 'The deadline passed and your character fell. ' : 'This task is overdue. '}
          It is still open: complete it, reschedule it, or retry it. Nothing has been deleted.
        </Banner>
      )}
      <div className="actions start wrap">
        {t.archivedAt === null && <Button size="sm" icon="edit" onClick={() => onEdit()}>Edit</Button>}
        {phase === 'overdue' && <Button size="sm" icon="refresh" onClick={() => onEdit(true)}>Reschedule / retry</Button>}
        {t.archivedAt === null && <Button size="sm" variant="ghost" disabled={!canMoveUp} onClick={() => onMove('up')}>Move up</Button>}
        {t.archivedAt === null && <Button size="sm" variant="ghost" disabled={!canMoveDown} onClick={() => onMove('down')}>Move down</Button>}
        {t.archivedAt === null && t.parentId !== null && <Button size="sm" variant="ghost" onClick={() => onMove('top')}>Move to top level</Button>}
        <Button size="sm" variant="danger" icon="trash" onClick={onDelete}>Delete permanently</Button>
      </div>
      {history && (
        <details className="taskhistory">
          <summary>History ({history.events.length + history.consequences.length})</summary>
          <ul className="history">
            {[...history.events.map((e) => ({ at: e.at, text: eventText(e), key: `e${e.id}` })), ...history.consequences.map((c) => ({ at: c.at, text: consequenceText(c), key: `c${c.id}` }))]
              .sort((a, b) => b.at - a.at)
              .map((h) => <li key={h.key}><time>{fmtDateTime(h.at)}</time><span>{h.text}</span></li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

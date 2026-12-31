import { memo, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { Progress, TreeNode } from '../../core/task-tree';
import { taskPhase } from '../../core/task-rules';
import type { Task } from '../../core/task-types';
import { Badge, Icon, IconButton } from '../ui';
import { MODE_LABEL, phaseBadge } from './taskLabels';

export type DropZone = 'before' | 'after' | 'into';

export interface RowHandlers {
  onToggleComplete: (t: Task) => void;
  onToggleCollapse: (id: string) => void;
  onToggleDetail: (id: string) => void;
  onAddSubtask: (id: string) => void;
  onEdit: (t: Task, retry?: boolean) => void;
  onArchive: (t: Task) => void;
  onDragStart: (id: string) => void;
  onDragOver: (e: DragEvent<HTMLElement>, id: string) => void;
  onDrop: (e: DragEvent<HTMLElement>, id: string) => void;
  onDragEnd: () => void;
}

interface Props {
  node: TreeNode;
  /** The current time, or 0 for tasks without a deadline so they are not re-rendered every second. */
  now: number;
  progress: Progress | null;
  collapsed: boolean;
  detailOpen: boolean;
  /** Shown only as the parent of a match, so it is drawn quieter. */
  context: boolean;
  dragEnabled: boolean;
  dropZone: DropZone | null;
  dragging: boolean;
  handlers: RowHandlers;
  children?: React.ReactNode;
}

/** One checklist row. Memoised: only rows whose own data changed are redrawn. */
export const TaskRow = memo(function TaskRow({ node, now, progress, collapsed, detailOpen, context, dragEnabled, dropZone, dragging, handlers: h, children }: Props): React.ReactElement {
  const t = node.task;
  const hasKids = node.children.length > 0;
  const phase = taskPhase(t, now || Date.now());
  const badge = now ? phaseBadge(t, now) : phaseBadge(t, Date.now());
  const done = t.completedAt !== null;
  const partial = hasKids && !done && progress !== null && progress.done > 0 && progress.done < progress.total;
  const allKidsDone = hasKids && progress !== null && progress.total > 0 && progress.done === progress.total;
  const pct = progress && progress.total > 0 ? (progress.done / progress.total) * 100 : 0;

  return (
    <li className={`task-li${dropZone ? ` drop-${dropZone}` : ''}${dragging ? ' is-dragging' : ''}`}>
      <div
        className={`trow phase-${phase}${detailOpen ? ' is-open' : ''}${context ? ' is-context' : ''}`}
        style={{ ['--depth' as string]: node.depth }}
        draggable={dragEnabled}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', t.id);
          e.dataTransfer.effectAllowed = 'move';
          h.onDragStart(t.id);
        }}
        onDragOver={(e) => h.onDragOver(e, t.id)}
        onDrop={(e) => h.onDrop(e, t.id)}
        onDragEnd={h.onDragEnd}
        data-task-id={t.id}
      >
        <span className={`grip${dragEnabled ? '' : ' is-off'}`} title={dragEnabled ? 'Drag to reorder or nest' : 'Switch the sort to "Manual order" to drag'} aria-hidden="true">
          <Icon name="grip" size={14} />
        </span>
        {hasKids ? (
          <button type="button" className={`twisty${collapsed ? '' : ' is-open'}`} aria-label={collapsed ? `Expand ${t.title}` : `Collapse ${t.title}`} aria-expanded={!collapsed} onClick={() => h.onToggleCollapse(t.id)}>
            <Icon name="chevron" size={15} />
          </button>
        ) : (
          <span className="twisty-gap" />
        )}
        <button
          type="button"
          role="checkbox"
          aria-checked={done ? true : partial ? 'mixed' : false}
          aria-label={done ? `Reopen ${t.title}` : `Complete ${t.title}`}
          title={done ? 'Completed. Click to undo.' : 'Mark as completed'}
          className={`cbx${done ? ' is-done' : ''}${partial ? ' is-partial' : ''}${phase === 'overdue' && !done ? ' is-overdue' : ''}`}
          disabled={t.archivedAt !== null}
          onClick={() => h.onToggleComplete(t)}
        >
          {done ? <Icon name="check" size={15} /> : partial ? <span className="dash" /> : null}
        </button>
        <button type="button" className="tbody" onClick={() => h.onToggleDetail(t.id)} aria-expanded={detailOpen}>
          <span className="ttitle">{t.title}</span>
          <span className="tmeta">
            {t.priority !== 'normal' && <Badge tone={t.priority === 'urgent' ? 'danger' : t.priority === 'high' ? 'warning' : 'neutral'}>{t.priority}</Badge>}
            {badge && <Badge tone={badge.tone} icon={badge.icon}>{badge.text}</Badge>}
            {t.consequenceMode !== 'none' && !done && t.consequenceResolvedAt === null && <Badge tone="accent" icon="skull" className="game-only">{MODE_LABEL[t.consequenceMode]}</Badge>}
            {t.consequenceMode !== 'none' && !done && t.consequenceResolvedAt !== null && <Badge tone="danger" icon="skull" className="game-only">Fell</Badge>}
          </span>
        </button>
        {progress && (
          <span className={`gprog${allKidsDone ? ' is-full' : ''}`} title="Completed subtasks">
            <span className="gprog-text">{progress.done} / {progress.total} completed</span>
            <span className="gprog-bar"><span style={{ width: `${pct}%` }} /></span>
          </span>
        )}
        <span className="tactions">
          {t.archivedAt === null && <IconButton icon="plus" label={`Add a subtask to ${t.title}`} onClick={() => h.onAddSubtask(t.id)} />}
          {t.archivedAt === null && <IconButton icon="edit" label={`Edit ${t.title}`} onClick={() => h.onEdit(t)} />}
          <IconButton icon={t.archivedAt === null ? 'archive' : 'restore'} label={t.archivedAt === null ? `Archive ${t.title}` : `Restore ${t.title}`} onClick={() => h.onArchive(t)} />
        </span>
      </div>
      {children}
    </li>
  );
});

/** A one-line field shown under a task for adding subtasks. Enter adds and keeps the field open for the next one. */
export function InlineAdd({ depth, placeholder, onAdd, onClose }: { depth: number; placeholder: string; onAdd: (title: string) => Promise<boolean>; onClose: () => void }): React.ReactElement {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const submit = async (): Promise<void> => {
    const title = value.trim();
    if (!title || busy) return;
    setBusy(true);
    const ok = await onAdd(title);
    setBusy(false);
    if (ok) {
      setValue('');
      ref.current?.focus();
    }
  };
  return (
    <div className="inline-add" style={{ ['--depth' as string]: depth }}>
      <input ref={ref} value={value} placeholder={placeholder} aria-label={placeholder} maxLength={200}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit();
          if (e.key === 'Escape') onClose();
        }} />
      <button type="button" className="btn btn-primary btn-sm" onClick={() => void submit()} disabled={!value.trim() || busy}>Add</button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Done</button>
    </div>
  );
}

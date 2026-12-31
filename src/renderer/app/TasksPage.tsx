import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { AppState } from '../../core/api';
import { compareByDeadline, taskPhase } from '../../core/task-rules';
import { bySortOrder, buildTree, descendantIds, flatten, groupProgressMap, isTickedInOpenGroup, type TreeNode } from '../../core/task-tree';
import type { Priority, Task, TaskPhase } from '../../core/task-types';
import { getSystemTimeZone } from '../../core/timezone';
import { useNow } from '../shared/hooks';
import { Banner, Button, Card, Checkbox, EmptyState, Icon, PageHeader, Segmented, useChoice, useConfirm } from '../ui';
import { InlineAdd, TaskRow, type DropZone, type RowHandlers } from './TaskRow';
import { TodayChecklist } from './RoutinesPage';
import { TaskDetail } from './TaskDetail';
import { TaskForm, type TaskFormValues } from './TaskForm';

export type TasksIntent = { kind: 'new' } | { kind: 'filter'; filter: Filter } | { kind: 'focus'; taskId: string | null };

export type Filter = 'all' | 'open' | 'due-soon' | 'overdue' | 'completed' | 'archived';
type SortKey = 'manual' | 'deadline' | 'priority' | 'created';

const FILTERS: Record<Filter, (p: TaskPhase) => boolean> = {
  all: (p) => p !== 'archived',
  open: (p) => p === 'open' || p === 'due-soon' || p === 'overdue', // everything unfinished, overdue included
  'due-soon': (p) => p === 'due-soon',
  overdue: (p) => p === 'overdue',
  completed: (p) => p === 'completed',
  archived: (p) => p === 'archived',
};
const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const COMPARATORS: Record<SortKey, (a: Task, b: Task) => number> = {
  manual: bySortOrder,
  deadline: (a, b) => compareByDeadline(a, b),
  priority: (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || compareByDeadline(a, b),
  created: (a, b) => b.createdAt - a.createdAt,
};

type FormState = { key: number; task?: Task; retry?: boolean; parentId?: string | null } | null;

export function TasksPage({ state, intent, onIntentDone }: { state: AppState; intent: TasksIntent | null; onIntentDone: () => void }): React.ReactElement {
  const now = useNow();
  const api = window.thronebound;
  const confirm = useConfirm();
  const choose = useChoice();

  const [filter, setFilter] = useState<Filter>('open'); // unfinished work, overdue included, is what you see first
  const [sortKey, setSortKey] = useState<SortKey>('manual');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<Priority | 'any'>('any');
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem('tb.collapsed') ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  const [keepTicked, setKeepTicked] = useState(() => {
    try {
      return localStorage.getItem('tb.keepTicked') !== '0';
    } catch {
      return true;
    }
  });
  const [routinesOpen, setRoutinesOpen] = useState(true);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [addUnder, setAddUnder] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [quick, setQuick] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; undo?: () => void } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; zone: DropZone } | null>(null);
  const quickRef = useRef<HTMLInputElement>(null);
  const formCounter = useRef(0);

  const tasks = state.tasks;
  const searching = search.trim() !== '' || priorityFilter !== 'any';
  const dragEnabled = sortKey === 'manual' && filter !== 'archived' && !searching;

  useEffect(() => {
    try {
      localStorage.setItem('tb.collapsed', JSON.stringify([...collapsed]));
    } catch {
      /* storage can be unavailable; collapse state then lasts for the session */
    }
  }, [collapsed]);

  useEffect(() => {
    try {
      localStorage.setItem('tb.keepTicked', keepTicked ? '1' : '0');
    } catch {
      /* the choice then lasts for the session only */
    }
  }, [keepTicked]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 9000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Requests from other pages (Home): open the new-task form, show a filter, or open one task.
  useEffect(() => {
    if (!intent) return;
    if (intent.kind === 'new') setForm({ key: ++formCounter.current });
    if (intent.kind === 'filter') {
      setFilter(intent.filter);
      setSearch('');
      setPriorityFilter('any');
    }
    if (intent.kind === 'focus' && intent.taskId) {
      setFilter('open');
      setSearch('');
      setPriorityFilter('any');
      setDetailId(intent.taskId);
    }
    onIntentDone();
  }, [intent, onIntentDone]);

  const minute = Math.floor(now / 60_000);
  const phases = useMemo(() => new Map(tasks.map((t) => [t.id, taskPhase(t, now)])), [tasks, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => {
    const c = {} as Record<Filter, number>;
    for (const f of Object.keys(FILTERS) as Filter[]) c[f] = tasks.filter((t) => FILTERS[f](phases.get(t.id)!)).length;
    return c;
  }, [tasks, phases]);
  const progress = useMemo(() => groupProgressMap(tasks), [tasks]);

  const tree = useMemo(() => {
    const q = search.trim().toLowerCase();
    const include = (t: Task): boolean =>
      (FILTERS[filter](phases.get(t.id)!) || (filter === 'open' && keepTicked && isTickedInOpenGroup(tasks, t))) && (priorityFilter === 'any' || t.priority === priorityFilter) && (!q || t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q));
    return buildTree(tasks, include, COMPARATORS[sortKey]);
  }, [tasks, phases, filter, search, priorityFilter, sortKey, keepTicked]);
  const rows = useMemo(() => flatten(tree, (id) => !searching && collapsed.has(id)), [tree, collapsed, searching]);

  const run = useCallback(async (p: Promise<{ ok: boolean; errors?: Record<string, string> }>): Promise<boolean> => {
    const r = await p;
    setError(r.ok ? null : Object.values(r.errors ?? {})[0] ?? 'Something went wrong.');
    return r.ok;
  }, []);

  // --- actions ---------------------------------------------------------------------------------

  const toggleComplete = useCallback(
    async (t: Task): Promise<void> => {
      if (t.completedAt !== null) {
        await run(api.tasks.reopen(t.id));
        setNotice({ text: `Reopened “${t.title}”.` });
        return;
      }
      const openBelow = descendantIds(tasks.filter((x) => x.archivedAt === null), t.id).filter((id) => tasks.find((x) => x.id === id)!.completedAt === null).length;
      let withSubtasks = false;
      if (openBelow > 0) {
        const choice = await choose({
          title: `Complete “${t.title}”?`,
          message: `${openBelow} of its subtasks ${openBelow === 1 ? 'is' : 'are'} still open.`,
          options: [{ id: 'cancel', label: 'Cancel', variant: 'ghost' }, { id: 'one', label: 'Just this task' }, { id: 'all', label: `Complete all ${openBelow + 1}`, variant: 'primary' }],
        });
        if (!choice || choice === 'cancel') return;
        withSubtasks = choice === 'all';
      }
      if (await run(api.tasks.complete(t.id, { withSubtasks }))) {
        setNotice({ text: `Completed “${t.title}”.`, undo: () => void run(api.tasks.reopen(t.id)).then(() => setNotice(null)) });
      }
    },
    [api, choose, run, tasks],
  );

  const archiveOrRestore = useCallback(
    async (t: Task): Promise<void> => {
      if (t.archivedAt !== null) {
        await run(api.tasks.restore(t.id));
        return;
      }
      const below = descendantIds(tasks, t.id).filter((id) => tasks.find((x) => x.id === id)!.archivedAt === null).length;
      if (below > 0 && !(await confirm({ title: `Archive “${t.title}”?`, message: `Its ${below} subtask${below === 1 ? '' : 's'} will be archived with it. Nothing is deleted, and you can restore them from the Archived list.`, confirmLabel: 'Archive' }))) return;
      if (await run(api.tasks.archive(t.id))) setNotice({ text: `Archived “${t.title}”.`, undo: () => void run(api.tasks.restore(t.id)).then(() => setNotice(null)) });
    },
    [api, confirm, run, tasks],
  );

  const deleteForever = useCallback(
    async (t: Task): Promise<void> => {
      const n = 1 + descendantIds(tasks, t.id).length;
      if (!(await confirm({ title: `Delete “${t.title}” permanently?`, message: `${n} task${n === 1 ? '' : 's'} and ${n === 1 ? 'its' : 'their'} history will be removed for good. Checkpoints earned by ${n === 1 ? 'it' : 'them'} are removed and it leaves your statistics. This cannot be undone. Archiving keeps everything.`, confirmLabel: 'Delete permanently', tone: 'danger' }))) return;
      await run(api.tasks.remove(t.id));
    },
    [api, confirm, run, tasks],
  );

  const siblingsOf = useCallback(
    (t: Task): Task[] => tasks.filter((x) => x.archivedAt === null && x.parentId === t.parentId).sort(bySortOrder),
    [tasks],
  );
  const moveTask = useCallback(
    async (t: Task, dir: 'up' | 'down' | 'top'): Promise<void> => {
      if (dir === 'top') return void (await run(api.tasks.move(t.id, null, null)));
      const sibs = siblingsOf(t);
      const i = sibs.findIndex((x) => x.id === t.id);
      if (dir === 'up' && i > 0) await run(api.tasks.move(t.id, t.parentId, sibs[i - 1].id));
      if (dir === 'down' && i < sibs.length - 1) await run(api.tasks.move(t.id, t.parentId, sibs[i + 2]?.id ?? null));
    },
    [api, run, siblingsOf],
  );

  const quickAdd = useCallback(
    async (title: string, parentId: string | null = null): Promise<boolean> => {
      const r = await api.tasks.create({ title, parentId });
      if (!r.ok) {
        setError(Object.values(r.errors)[0] ?? 'Could not add the task.');
        return false;
      }
      setError(null);
      setNotice({ text: `Added “${r.value.title}”.` });
      if (parentId) setCollapsed((c) => (c.has(parentId) ? new Set([...c].filter((x) => x !== parentId)) : c));
      return true;
    },
    [api],
  );

  // --- drag and drop ---------------------------------------------------------------------------

  const blocked = useMemo(() => (dragId ? new Set([dragId, ...descendantIds(tasks, dragId)]) : new Set<string>()), [dragId, tasks]);
  const endDrag = useCallback(() => {
    setDragId(null);
    setOver(null);
  }, []);

  const handlers: RowHandlers = useMemo(
    () => ({
      onToggleComplete: (t) => void toggleComplete(t),
      onToggleCollapse: (id) => setCollapsed((c) => (c.has(id) ? new Set([...c].filter((x) => x !== id)) : new Set([...c, id]))),
      onToggleDetail: (id) => setDetailId((cur) => (cur === id ? null : id)),
      onAddSubtask: (id) => {
        setAddUnder(id);
        setCollapsed((c) => new Set([...c].filter((x) => x !== id)));
      },
      onEdit: (t, retry) => setForm({ key: ++formCounter.current, task: t, retry }),
      onArchive: (t) => void archiveOrRestore(t),
      onDragStart: (id) => setDragId(id),
      onDragOver: (e: DragEvent<HTMLElement>, id: string) => {
        if (!dragId || !dragEnabled || blocked.has(id)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const r = e.currentTarget.getBoundingClientRect();
        const y = (e.clientY - r.top) / r.height;
        const zone: DropZone = y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'into';
        setOver((cur) => (cur && cur.id === id && cur.zone === zone ? cur : { id, zone }));
      },
      onDrop: (e: DragEvent<HTMLElement>, id: string) => {
        if (!dragId || !dragEnabled || blocked.has(id)) return;
        e.preventDefault();
        const zone = over?.id === id ? over.zone : 'into';
        const target = tasks.find((x) => x.id === id);
        const moving = dragId;
        endDrag();
        if (!target) return;
        if (zone === 'into') {
          setCollapsed((c) => new Set([...c].filter((x) => x !== id)));
          void run(api.tasks.move(moving, id, null));
          return;
        }
        const sibs = tasks.filter((x) => x.archivedAt === null && x.parentId === target.parentId && x.id !== moving).sort(bySortOrder);
        const at = sibs.findIndex((x) => x.id === id);
        const before = zone === 'before' ? sibs[at]?.id ?? null : sibs[at + 1]?.id ?? null;
        void run(api.tasks.move(moving, target.parentId, before));
      },
      onDragEnd: endDrag,
    }),
    [api, archiveOrRestore, blocked, dragEnabled, dragId, endDrag, over, run, tasks, toggleComplete],
  );

  // --- the form --------------------------------------------------------------------------------

  if (form) {
    return (
      <div className="stack">
        <TaskForm
          key={form.key}
          existing={form.task}
          retry={form.retry}
          defaultParentId={form.parentId}
          state={state}
          systemZone={getSystemTimeZone()}
          onCancel={() => setForm(null)}
          onSubmit={async (v: TaskFormValues, addAnother: boolean) => {
            const r = form.task ? await api.tasks.update(form.task.id, v) : await api.tasks.create(v);
            if (!r.ok) return r;
            if (form.task) {
              setForm(null);
              setNotice({ text: `Saved “${r.value.title}”.` });
            } else if (addAnother) {
              setNotice({ text: `Added “${r.value.title}”. Add the next one.` });
              setForm({ key: ++formCounter.current, parentId: v.parentId });
            } else {
              setForm(null);
              setFilter('open');
              setNotice({ text: `Added “${r.value.title}”.` });
            }
            return r;
          }}
        />
      </div>
    );
  }

  const nothingYet = tasks.length === 0;
  const dropRoot = dragEnabled && dragId !== null;

  return (
    <div className={`stack wide${state.settings.app.gameMode ? '' : ' no-game'}`}>
      <PageHeader
        title="Tasks"
        subtitle="A checklist for everything you have to do. Deadlines are optional, and a task that runs late stays right here until you finish it."
        actions={<Button variant="primary" icon="plus" onClick={() => setForm({ key: ++formCounter.current })}>New task</Button>}
      />

      <Card className="quickadd">
        <Icon name="plus" size={18} />
        <input
          ref={quickRef}
          value={quick}
          placeholder="Quick add: type a task and press Enter"
          aria-label="Quick add a task"
          maxLength={200}
          onChange={(e) => setQuick(e.target.value)}
          onKeyDown={async (e) => {
            if (e.key === 'Enter' && quick.trim() && (await quickAdd(quick.trim()))) {
              setQuick('');
              setFilter((f) => (FILTERS[f]('open') ? f : 'open'));
            }
          }}
        />
        <Button size="sm" variant="primary" disabled={!quick.trim()} onClick={async () => { if (await quickAdd(quick.trim())) { setQuick(''); quickRef.current?.focus(); } }}>Add</Button>
        <Button size="sm" variant="ghost" onClick={() => setForm({ key: ++formCounter.current })}>More options…</Button>
      </Card>

      {state.routines.some((r) => r.today && !r.paused) && (
        <details className="taskroutines" open={routinesOpen} onToggle={(e) => setRoutinesOpen(e.currentTarget.open)}>
          <summary>
            <Icon name="refresh" size={16} /> Today&apos;s routines
            <span className="muted">Recurring. Kept apart from your tasks and not counted in task statistics.</span>
          </summary>
          <div className="taskroutines-body">{state.routines.filter((r) => r.today && !r.paused).map((r) => <TodayChecklist key={r.id} routine={r} />)}</div>
        </details>
      )}

      {error && <Banner tone="danger" onDismiss={() => setError(null)}>{error}</Banner>}
      {notice && (
        <Banner tone="success" onDismiss={() => setNotice(null)}>
          {notice.text}{' '}
          {notice.undo && <button type="button" className="linkbtn" onClick={notice.undo}>Undo</button>}
        </Banner>
      )}
      <div className="toolbar">
        <Segmented
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: 'Open', count: counts.open }, { value: 'due-soon', label: 'Due soon', count: counts['due-soon'] },
            { value: 'overdue', label: 'Overdue', count: counts.overdue }, { value: 'completed', label: 'Completed', count: counts.completed },
            { value: 'all', label: 'All', count: counts.all }, { value: 'archived', label: 'Archived', count: counts.archived },
          ]}
        />
        <div className="toolbar-row">
          <label className="searchbox">
            <Icon name="search" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" />
          </label>
          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as Priority | 'any')} aria-label="Filter by priority">
            <option value="any">Any priority</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>
          <select value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} aria-label="Sort tasks">
            <option value="manual">Manual order</option>
            <option value="deadline">Nearest deadline</option>
            <option value="priority">Priority</option>
            <option value="created">Newest first</option>
          </select>
          <Button size="sm" variant="ghost" onClick={() => setCollapsed(new Set(tasks.filter((t) => progress.has(t.id)).map((t) => t.id)))}>Collapse all</Button>
          <Button size="sm" variant="ghost" onClick={() => setCollapsed(new Set())}>Expand all</Button>
          {filter === 'open' && <Checkbox checked={keepTicked} onChange={setKeepTicked} label="Keep ticked subtasks in their list" />}
        </div>
        {sortKey !== 'manual' && <p className="muted small">Drag-and-drop ordering is available with “Manual order”.</p>}
      </div>

      {rows.length === 0 ? (
        nothingYet ? (
          <EmptyState icon="tasks" title="Your checklist is empty" action={<Button variant="primary" icon="plus" onClick={() => quickRef.current?.focus()}>Add your first task</Button>}>
            Type a task above and press Enter. Add subtasks with the plus button on any row, and give any task a deadline when it needs one.
          </EmptyState>
        ) : (
          <EmptyState icon={filter === 'completed' ? 'check' : filter === 'archived' ? 'archive' : searching ? 'search' : 'tasks'} title={searching ? 'Nothing matches' : { all: 'No tasks', open: 'Nothing waiting', 'due-soon': 'Nothing due soon', overdue: 'Nothing is overdue', completed: 'No completed tasks yet', archived: 'Nothing archived' }[filter]}
            action={filter !== 'open' || searching ? <Button onClick={() => { setFilter('open'); setSearch(''); setPriorityFilter('any'); }}>Show open tasks</Button> : undefined}>
            {searching ? 'Try a different search or priority.' : { all: '', open: 'Everything is finished. Add something new above.', 'due-soon': 'No open task has a deadline in the next 48 hours.', overdue: 'Tasks past their deadline show up here, still open.', completed: 'Finishing a task records when you did it and creates a checkpoint.', archived: 'Archived tasks keep their full history and can be restored.' }[filter]}
          </EmptyState>
        )
      ) : (
        <ul className="tlist" onDragOver={(e) => dragEnabled && dragId && e.preventDefault()}>
          {rows.map((node: TreeNode) => {
            const t = node.task;
            const hasDeadline = t.dueTimestamp !== null || t.completedAt !== null;
            return (
              <TaskRow
                key={t.id}
                node={node}
                now={hasDeadline ? now : 0}
                progress={progress.get(t.id) ?? null}
                collapsed={!searching && collapsed.has(t.id)}
                detailOpen={detailId === t.id}
                context={!node.matched}
                dragEnabled={dragEnabled}
                dropZone={over?.id === t.id ? over.zone : null}
                dragging={dragId === t.id}
                handlers={handlers}
              >
                {detailId === t.id && (
                  <TaskDetail
                    task={t}
                    now={now}
                    canMoveUp={siblingsOf(t)[0]?.id !== t.id}
                    canMoveDown={siblingsOf(t).slice(-1)[0]?.id !== t.id}
                    onEdit={(retry) => setForm({ key: ++formCounter.current, task: t, retry })}
                    onMove={(dir) => void moveTask(t, dir)}
                    onDelete={() => void deleteForever(t)}
                  />
                )}
                {addUnder === t.id && (
                  <InlineAdd depth={node.depth + 1} placeholder={`Add a subtask to “${t.title}”`} onAdd={(title) => quickAdd(title, t.id)} onClose={() => setAddUnder(null)} />
                )}
              </TaskRow>
            );
          })}
          {dropRoot && (
            <li className="drop-root" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const id = dragId!; endDrag(); void run(api.tasks.move(id, null, null)); }}>
              Drop here to move to the top level
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * Pure helpers for the task checklist: nesting, ordering and progress.
 * Parents and their subtasks are never double counted: progress is always
 * measured on "units of work", which are the tasks that have no children.
 */
import type { Task } from './task-types';

export interface TreeNode {
  task: Task;
  children: TreeNode[];
  depth: number;
  /** True when this task matched the filter itself (false: shown only as the parent of a match). */
  matched: boolean;
}

export const bySortOrder = (a: Task, b: Task): number => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

export function childrenByParent(tasks: Task[]): Map<string | null, Task[]> {
  const map = new Map<string | null, Task[]>();
  const ids = new Set(tasks.map((t) => t.id));
  for (const t of tasks) {
    // A task whose parent is not in the list is shown at the top level.
    const key = t.parentId !== null && ids.has(t.parentId) ? t.parentId : null;
    const list = map.get(key) ?? [];
    list.push(t);
    map.set(key, list);
  }
  return map;
}

export function descendantIds(tasks: Task[], id: string): string[] {
  const kids = childrenByParent(tasks);
  const out: string[] = [];
  const walk = (parent: string): void => {
    for (const c of kids.get(parent) ?? []) {
      out.push(c.id);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

export function ancestorsOf(tasks: Task[], id: string): Task[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out: Task[] = [];
  let cur = byId.get(id)?.parentId ?? null;
  const seen = new Set<string>();
  while (cur !== null && !seen.has(cur)) {
    seen.add(cur);
    const t = byId.get(cur);
    if (!t) break;
    out.push(t);
    cur = t.parentId;
  }
  return out;
}

export function depthOf(tasks: Task[], id: string): number {
  return ancestorsOf(tasks, id).length;
}

/**
 * Build the nested list. A task is kept when it matches `include`, or when any of its descendants
 * does (so a matching subtask is never shown without its parents). Siblings are ordered by `compare`.
 */
export function buildTree(tasks: Task[], include: (t: Task) => boolean = () => true, compare: (a: Task, b: Task) => number = bySortOrder): TreeNode[] {
  const kids = childrenByParent(tasks);
  const build = (parent: string | null, depth: number): TreeNode[] => {
    const nodes: TreeNode[] = [];
    for (const t of [...(kids.get(parent) ?? [])].sort(compare)) {
      const children = build(t.id, depth + 1);
      const matched = include(t);
      if (matched || children.length > 0) nodes.push({ task: t, children, depth, matched });
    }
    return nodes;
  };
  return build(null, 0);
}

export function flatten(nodes: TreeNode[], isCollapsed: (id: string) => boolean = () => false): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (list: TreeNode[]): void => {
    for (const n of list) {
      out.push(n);
      if (!isCollapsed(n.task.id)) walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

export interface Progress {
  done: number;
  total: number;
  doneWeight: number;
  totalWeight: number;
}

const EMPTY: Progress = { done: 0, total: 0, doneWeight: 0, totalWeight: 0 };

/** Tasks with no children in the given list: the real units of work. */
export function units(tasks: Task[]): Task[] {
  const parents = new Set(tasks.map((t) => t.parentId).filter((p): p is string => p !== null));
  return tasks.filter((t) => !parents.has(t.id));
}

function tally(list: Task[]): Progress {
  return list.reduce(
    (p, t) => ({
      done: p.done + (t.completedAt !== null ? 1 : 0),
      total: p.total + 1,
      doneWeight: p.doneWeight + (t.completedAt !== null ? t.effortWeight : 0),
      totalWeight: p.totalWeight + t.effortWeight,
    }),
    EMPTY,
  );
}

/** "4 / 6 completed" for a group: the completed units beneath it. Null for a task without subtasks. */
export function groupProgress(tasks: Task[], id: string): Progress | null {
  const active = tasks.filter((t) => t.archivedAt === null);
  const below = new Set(descendantIds(active, id));
  if (below.size === 0) return null;
  return tally(units(active.filter((t) => below.has(t.id))));
}

/** Progress across every non-archived task, counting each unit of work once. */
export function overallProgress(tasks: Task[]): Progress {
  return tally(units(tasks.filter((t) => t.archivedAt === null)));
}

/** Progress for every group at once (a task with non-archived subtasks), computed in one pass. */
export function groupProgressMap(tasks: Task[]): Map<string, Progress> {
  const active = tasks.filter((t) => t.archivedAt === null);
  const kids = childrenByParent(active);
  const out = new Map<string, Progress>();
  const visit = (t: Task): Progress => {
    const children = kids.get(t.id) ?? [];
    if (children.length === 0) return tally([t]);
    let sum = EMPTY;
    for (const c of children) {
      const p = visit(c);
      sum = { done: sum.done + p.done, total: sum.total + p.total, doneWeight: sum.doneWeight + p.doneWeight, totalWeight: sum.totalWeight + p.totalWeight };
    }
    out.set(t.id, sum);
    return sum;
  };
  for (const t of kids.get(null) ?? []) visit(t);
  return out;
}

/**
 * A completed subtask whose group is still in progress. A checklist keeps these in place, ticked,
 * until the group above them is finished.
 */
export function isTickedInOpenGroup(tasks: Task[], task: Task): boolean {
  return task.completedAt !== null && task.archivedAt === null && ancestorsOf(tasks, task.id).some((a) => a.completedAt === null && a.archivedAt === null);
}
